import type { Miniflare } from "miniflare";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getBrowserSessionCookieName,
  hasBrowserSessionCookie,
  hasCachedFlareMoAuth,
  shouldRefreshBrowserSession,
  verifySignedBrowserSessionCookie,
} from "./context";
import type { FlareMoEnv } from "./env";
import app from "./index";
import {
  createTestRuntime,
  TEST_BOOTSTRAP_SECRET,
} from "./test-support/runtime";

let runtime: Miniflare;
let env: Env;
let db: D1Database;

const TEST_RECOVERY_SECRET =
  "test-recovery-secret-that-is-never-used-in-production";
const INITIAL_PASSWORD = "test-password-not-for-production-123";
const UPDATED_PASSWORD = "updated-password-not-for-production-456";
const ALT_AUTH_SECRET = "different-better-auth-secret-that-must-reject-cookies";

describe("browser session fast path (issue #163)", () => {
  beforeEach(async () => {
    ({ runtime, env, db } = await createTestRuntime({
      name: "flaremo-browser-fast-path",
      databaseName: "flaremo-browser-fast-path-test",
      attachmentsName: "flaremo-browser-fast-path-attachments-test",
      env: {
        FLAREMO_DEPLOY_REPOSITORY: "",
        FLAREMO_RECOVERY_SECRET: TEST_RECOVERY_SECRET,
      },
    }));
  });

  afterEach(async () => {
    vi.doUnmock("./auth");
    await runtime.dispose();
  });

  it("authenticates real Better Auth cookies on /api/app/me and /api/app/notifications without loading Better Auth", async () => {
    await bootstrapOwner();
    const signedIn = await signIn("owner", INITIAL_PASSWORD);
    expect(signedIn.response.status).toBe(200);
    expect(signedIn.cookie).toMatch(/^flaremo\.session_token=/);

    // Clone env so authCache has no cached Better Auth instance for this isolate.
    const freshEnv = cloneEnv(env);
    expect(hasCachedFlareMoAuth(freshEnv as FlareMoEnv)).toBe(false);

    // Include surrounding cookies and extra whitespace to verify Cookie parsing.
    const cookieHeader = `theme=dark;   ${signedIn.cookie} ; trailing=1`;

    const meResponse = await fetchWithEnv(freshEnv, "/api/app/me", {
      headers: { cookie: cookieHeader },
    });
    expect(meResponse.status).toBe(200);
    expect(await json(meResponse)).toMatchObject({
      id: "users/owner",
      email: "owner@example.com",
      username: "owner",
      name: "Owner",
      is_instance_owner: true,
    });

    const notificationsResponse = await fetchWithEnv(
      freshEnv,
      "/api/app/notifications",
      {
        headers: { cookie: cookieHeader },
      },
    );
    expect(notificationsResponse.status).toBe(200);
    expect(await json(notificationsResponse)).toEqual({ notifications: [] });

    const memosResponse = await fetchWithEnv(freshEnv, "/api/app/memos", {
      headers: { cookie: cookieHeader },
    });
    expect(memosResponse.status).toBe(200);

    // None of those fresh-session requests should have instantiated Better Auth.
    expect(hasCachedFlareMoAuth(freshEnv as FlareMoEnv)).toBe(false);
  });

  it("never dynamically imports ./auth in a cold isolate when authenticating a fresh signed cookie", async () => {
    await bootstrapOwner();
    const signedIn = await signIn("owner", INITIAL_PASSWORD);
    expect(signedIn.response.status).toBe(200);

    vi.resetModules();
    vi.doMock("./auth", () => {
      throw new Error("better-auth must not be imported on the fast path");
    });

    try {
      const { default: coldApp } = await import("./index");
      const freshEnv = cloneEnv(env);

      const meResponse = await coldApp.fetch(
        new Request("http://flaremo.test/api/app/me", {
          headers: { cookie: signedIn.cookie },
        }),
        freshEnv,
      );
      expect(meResponse.status).toBe(200);
      expect(await json(meResponse)).toMatchObject({
        id: "users/owner",
        email: "owner@example.com",
        username: "owner",
      });

      const notificationsResponse = await coldApp.fetch(
        new Request("http://flaremo.test/api/app/notifications", {
          headers: { cookie: signedIn.cookie },
        }),
        freshEnv,
      );
      expect(notificationsResponse.status).toBe(200);
    } finally {
      vi.doUnmock("./auth");
      vi.resetModules();
    }
  });

  it("fails closed with 401 on tampered, wrong-secret, malformed, expired, signed-out, and password-reset sessions without loading Better Auth", async () => {
    await bootstrapOwner();
    const firstSignIn = await signIn("owner", INITIAL_PASSWORD);
    const secondSignIn = await signIn("owner", INITIAL_PASSWORD);
    expect(firstSignIn.response.status).toBe(200);
    expect(secondSignIn.response.status).toBe(200);

    const freshEnv = cloneEnv(env);
    const [, rawCookieValue = ""] = firstSignIn.cookie.split("=", 2);
    const decodedValue = decodeURIComponent(rawCookieValue);
    const dotIndex = decodedValue.lastIndexOf(".");
    expect(dotIndex).toBeGreaterThan(0);
    const token = decodedValue.slice(0, dotIndex);
    const signature = decodedValue.slice(dotIndex + 1);
    const flippedFirstChar = signature[0] === "A" ? "B" : "A";
    const tamperedSig = `${flippedFirstChar}${signature.slice(1)}`;

    // 1. Tampered signature and tampered token
    for (const badCookie of [
      `flaremo.session_token=${encodeURIComponent(`${token}.${tamperedSig}`)}`,
      `flaremo.session_token=${encodeURIComponent(`${token}x.${signature}`)}`,
    ]) {
      const res = await fetchWithEnv(freshEnv, "/api/app/notifications", {
        headers: { cookie: badCookie },
      });
      expect(res.status).toBe(401);
    }

    // 2. Wrong secret
    const wrongSecretEnv = cloneEnv(env, {
      BETTER_AUTH_SECRET: ALT_AUTH_SECRET,
    });
    const wrongSecretRes = await fetchWithEnv(
      wrongSecretEnv,
      "/api/app/notifications",
      {
        headers: { cookie: firstSignIn.cookie },
      },
    );
    expect(wrongSecretRes.status).toBe(401);
    expect(hasCachedFlareMoAuth(wrongSecretEnv as FlareMoEnv)).toBe(false);

    // 3. Malformed cookies
    for (const malformedCookie of [
      "",
      "unrelated=1",
      "other_flaremo.session_token=foo.bar",
      "flaremo.session_token=",
      "flaremo.session_token=nodothere",
      `flaremo.session_token=.${signature}`,
      `flaremo.session_token=${token}.short=`,
      `flaremo.session_token=${token}.${"A".repeat(44)}`,
      `flaremo.session_token=${token}.%ZZinvalid%encoding`,
    ]) {
      const res = await fetchWithEnv(freshEnv, "/api/app/notifications", {
        headers: malformedCookie ? { cookie: malformedCookie } : undefined,
      });
      expect(res.status).toBe(401);
    }

    // 4. Expired session in D1
    await db
      .prepare("UPDATE auth_sessions SET expires_at = ? WHERE token = ?")
      .bind(Date.now() - 1_000, token)
      .run();
    const expiredRes = await fetchWithEnv(freshEnv, "/api/app/me", {
      headers: { cookie: firstSignIn.cookie },
    });
    expect(expiredRes.status).toBe(401);

    // 5. Signed-out session invalidates immediately
    const thirdSignIn = await signIn("owner", INITIAL_PASSWORD);
    expect(thirdSignIn.response.status).toBe(200);
    const signOutRes = await fetchWithEnv(env, "/api/auth/sign-out", {
      method: "POST",
      headers: {
        cookie: thirdSignIn.cookie,
        origin: "http://flaremo.test",
      },
    });
    expect(signOutRes.status).toBe(200);
    const afterSignOutRes = await fetchWithEnv(freshEnv, "/api/app/me", {
      headers: { cookie: thirdSignIn.cookie },
    });
    expect(afterSignOutRes.status).toBe(401);

    // 6. Password-reset-revoked session invalidates immediately
    const beforeResetRes = await fetchWithEnv(freshEnv, "/api/app/me", {
      headers: { cookie: secondSignIn.cookie },
    });
    expect(beforeResetRes.status).toBe(200);

    const recoveryRes = await fetchWithEnv(env, "/api/auth/flaremo/recover", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-flaremo-recovery-secret": TEST_RECOVERY_SECRET,
        origin: "http://flaremo.test",
      },
      body: JSON.stringify({ new_password: UPDATED_PASSWORD }),
    });
    expect(recoveryRes.status).toBe(200);

    const afterResetRes = await fetchWithEnv(freshEnv, "/api/app/me", {
      headers: { cookie: secondSignIn.cookie },
    });
    expect(afterResetRes.status).toBe(401);

    // None of the fast-path rejections or fresh-session lookups loaded Better Auth.
    expect(hasCachedFlareMoAuth(freshEnv as FlareMoEnv)).toBe(false);
  });

  it("falls back to Better Auth only when session expiresAt crosses the 24h updateAge threshold", async () => {
    await bootstrapOwner();
    const signedIn = await signIn("owner", INITIAL_PASSWORD);
    expect(signedIn.response.status).toBe(200);

    const rowBefore = await db
      .prepare(
        "SELECT token, expires_at FROM auth_sessions ORDER BY created_at DESC LIMIT 1",
      )
      .first<{ token: string; expires_at: number }>();
    expect(rowBefore?.token).toBeTruthy();

    // Still within the first 24h (expires in 6.5 days) -> stays on fast path.
    const freshThresholdMs = Date.now() + 6.5 * 86_400_000;
    await db
      .prepare("UPDATE auth_sessions SET expires_at = ? WHERE token = ?")
      .bind(freshThresholdMs, rowBefore!.token)
      .run();

    const beforeRefreshEnv = cloneEnv(env);
    const freshRes = await fetchWithEnv(beforeRefreshEnv, "/api/app/me", {
      headers: { cookie: signedIn.cookie },
    });
    expect(freshRes.status).toBe(200);
    expect(hasCachedFlareMoAuth(beforeRefreshEnv as FlareMoEnv)).toBe(false);

    const rowUnchanged = await db
      .prepare("SELECT expires_at FROM auth_sessions WHERE token = ?")
      .bind(rowBefore!.token)
      .first<{ expires_at: number }>();
    expect(rowUnchanged?.expires_at).toBe(freshThresholdMs);

    // Past the 24h updateAge threshold (expires in 5.5 days) -> falls back to Better Auth and refreshes expires_at.
    const staleThresholdMs = Date.now() + 5.5 * 86_400_000;
    await db
      .prepare("UPDATE auth_sessions SET expires_at = ? WHERE token = ?")
      .bind(staleThresholdMs, rowBefore!.token)
      .run();

    const refreshEnv = cloneEnv(env);
    const refreshRes = await fetchWithEnv(refreshEnv, "/api/app/me", {
      headers: { cookie: signedIn.cookie },
    });
    expect(refreshRes.status).toBe(200);
    expect(await json(refreshRes)).toMatchObject({
      id: "users/owner",
      email: "owner@example.com",
      username: "owner",
    });
    expect(hasCachedFlareMoAuth(refreshEnv as FlareMoEnv)).toBe(true);

    const rowRefreshed = await db
      .prepare("SELECT expires_at FROM auth_sessions WHERE token = ?")
      .bind(rowBefore!.token)
      .first<{ expires_at: number }>();
    expect(rowRefreshed?.expires_at).toBeGreaterThan(
      Date.now() + 6.5 * 86_400_000,
    );

    // Immediately after refresh, the next request returns to the fast path.
    const postRefreshEnv = cloneEnv(env);
    const postRefreshRes = await fetchWithEnv(
      postRefreshEnv,
      "/api/app/notifications",
      {
        headers: { cookie: signedIn.cookie },
      },
    );
    expect(postRefreshRes.status).toBe(200);
    expect(hasCachedFlareMoAuth(postRefreshEnv as FlareMoEnv)).toBe(false);
  });

  it("enforces exact http:// vs https:// session cookie names and rejects mismatched names", async () => {
    await bootstrapOwner();

    // HTTP deployment (`http://flaremo.test`) -> `flaremo.session_token`
    const httpSignIn = await signIn("owner", INITIAL_PASSWORD);
    expect(httpSignIn.response.status).toBe(200);
    expect(httpSignIn.cookie).toMatch(/^flaremo\.session_token=/);
    const httpCookieValue = httpSignIn.cookie.slice(
      "flaremo.session_token=".length,
    );

    const httpEnv = cloneEnv(env);
    expect(getBrowserSessionCookieName(httpEnv as FlareMoEnv)).toBe(
      "flaremo.session_token",
    );

    const httpMatched = await fetchWithEnv(httpEnv, "/api/app/me", {
      headers: { cookie: `flaremo.session_token=${httpCookieValue}` },
    });
    expect(httpMatched.status).toBe(200);

    const httpMismatched = await fetchWithEnv(httpEnv, "/api/app/me", {
      headers: {
        cookie: `__Secure-flaremo.session_token=${httpCookieValue}`,
      },
    });
    expect(httpMismatched.status).toBe(401);
    expect(hasCachedFlareMoAuth(httpEnv as FlareMoEnv)).toBe(false);

    // HTTPS deployment (`https://flaremo.example`) -> `__Secure-flaremo.session_token`
    const httpsEnv = cloneEnv(env, {
      FLAREMO_PUBLIC_URL: "https://flaremo.example",
    });
    expect(getBrowserSessionCookieName(httpsEnv as FlareMoEnv)).toBe(
      "__Secure-flaremo.session_token",
    );

    const httpsSignInResponse = await app.fetch(
      new Request("https://flaremo.example/api/auth/sign-in/username", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://flaremo.example",
        },
        body: JSON.stringify({
          username: "owner",
          password: INITIAL_PASSWORD,
        }),
      }),
      httpsEnv,
    );
    expect(httpsSignInResponse.status).toBe(200);
    const httpsExtracted = extractCookieHeader(httpsSignInResponse);
    expect(httpsExtracted.cookie).toMatch(/^__Secure-flaremo\.session_token=/);
    const httpsCookieValue = httpsExtracted.cookie.slice(
      "__Secure-flaremo.session_token=".length,
    );

    const freshHttpsEnv = cloneEnv(httpsEnv);
    const httpsMatched = await app.fetch(
      new Request("https://flaremo.example/api/app/me", {
        headers: {
          cookie: `__Secure-flaremo.session_token=${httpsCookieValue}`,
        },
      }),
      freshHttpsEnv,
    );
    expect(httpsMatched.status).toBe(200);
    expect(await json(httpsMatched)).toMatchObject({
      id: "users/owner",
      email: "owner@example.com",
      username: "owner",
    });

    const httpsMismatched = await app.fetch(
      new Request("https://flaremo.example/api/app/me", {
        headers: {
          cookie: `flaremo.session_token=${httpsCookieValue}`,
        },
      }),
      freshHttpsEnv,
    );
    expect(httpsMismatched.status).toBe(401);
    expect(hasCachedFlareMoAuth(freshHttpsEnv as FlareMoEnv)).toBe(false);
  });

  it("handles cookie detection, verification, and refresh threshold helpers accurately", async () => {
    const httpEnv = cloneEnv(env) as FlareMoEnv;
    const httpsEnv = cloneEnv(env, {
      FLAREMO_PUBLIC_URL: "https://flaremo.example",
    }) as FlareMoEnv;

    expect(
      hasBrowserSessionCookie(
        new Headers({ cookie: "other_flaremo.session_token=abc.def" }),
        httpEnv,
      ),
    ).toBe(false);
    expect(
      hasBrowserSessionCookie(
        new Headers({ cookie: "flaremo.session_token=" }),
        httpEnv,
      ),
    ).toBe(false);
    expect(
      hasBrowserSessionCookie(
        new Headers({ cookie: "flaremo.session_token=abc.def" }),
        httpEnv,
      ),
    ).toBe(true);
    expect(
      hasBrowserSessionCookie(
        new Headers({ cookie: "flaremo.session_token=abc.def" }),
        httpsEnv,
      ),
    ).toBe(false);
    expect(
      hasBrowserSessionCookie(
        new Headers({ cookie: "__Secure-flaremo.session_token=abc.def" }),
        httpsEnv,
      ),
    ).toBe(true);

    expect(
      await verifySignedBrowserSessionCookie("no-dot", ALT_AUTH_SECRET),
    ).toBeNull();
    expect(
      await verifySignedBrowserSessionCookie(
        "tok.invalid-base64!",
        ALT_AUTH_SECRET,
      ),
    ).toBeNull();

    const now = Date.UTC(2026, 0, 10, 0, 0, 0);
    expect(
      shouldRefreshBrowserSession(new Date(now + 6 * 86_400_000 + 1), now),
    ).toBe(false);
    expect(
      shouldRefreshBrowserSession(new Date(now + 6 * 86_400_000), now),
    ).toBe(true);
  });
});

function cloneEnv(baseEnv: Env, overrides: Partial<FlareMoEnv> = {}): Env {
  return {
    ...baseEnv,
    ...overrides,
  };
}

async function bootstrapOwner() {
  const response = await fetchWithEnv(env, "/api/auth/flaremo/bootstrap", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-flaremo-bootstrap-secret": TEST_BOOTSTRAP_SECRET,
      origin: "http://flaremo.test",
    },
    body: JSON.stringify({
      username: "owner",
      name: "Owner",
      email: "owner@example.com",
      password: INITIAL_PASSWORD,
    }),
  });
  expect(response.status).toBe(201);
}

async function signIn(username: string, password: string) {
  const response = await fetchWithEnv(env, "/api/auth/sign-in/username", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://flaremo.test",
    },
    body: JSON.stringify({ username, password }),
  });
  return {
    response,
    ...extractCookieHeader(response),
  };
}

function fetchWithEnv(targetEnv: Env, path: string, init?: RequestInit) {
  return app.fetch(new Request(`http://flaremo.test${path}`, init), targetEnv);
}

function extractCookieHeader(response: Response) {
  const headers = response.headers as Headers & {
    getSetCookie?: () => string[];
  };
  const setCookies = headers.getSetCookie?.() ?? [
    response.headers.get("set-cookie"),
  ];
  const values = setCookies.filter((value): value is string => Boolean(value));
  const cookies = values
    .map((value) => value.split(";", 1)[0] ?? "")
    .filter(Boolean);
  return {
    cookie: cookies.join("; "),
    setCookie: values.join(", "),
  };
}

async function json<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}
