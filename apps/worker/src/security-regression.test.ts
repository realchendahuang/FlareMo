import { authVerifications, createDb } from "@flaremo/db";
import {
  createMemo,
  createMemoShare,
  getBranding,
  listTagHierarchy,
  renameTag,
  setUserRegistrationAllowed,
  upsertBrandingMark,
} from "@flaremo/domain";
import { eq } from "drizzle-orm";
import type { Miniflare } from "miniflare";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFlareMoAuth } from "./auth";
import { getFlareMoAuthHandler, getFlareMoDb } from "./context";
import type { FlareMoEnv } from "./env";
import { createFlareMoApp } from "./index";
import { getBrandingCached, invalidateBrandingCache } from "./settings-cache";
import { createAppTestHarness } from "./test-support/app";
import { createTestRuntime } from "./test-support/runtime";

describe("Backend Phase 2 security & correctness regressions", () => {
  let runtime: Miniflare;
  let env: FlareMoEnv;
  let sessionCookie: string;

  const { bootstrapAndSignIn } = createAppTestHarness(() => ({
    env,
    sessionCookie,
  }));

  beforeEach(async () => {
    ({ runtime, env } = await createTestRuntime());
    sessionCookie = await bootstrapAndSignIn();
  });

  afterEach(async () => {
    await runtime.dispose();
  });

  it("rejects expired and replayed email verification & email change tokens", async () => {
    const db = createDb(env.DB);
    const auth = createFlareMoAuth(env, db);
    const authUser = await auth.findAuthUserByEmail("owner@example.com");
    expect(authUser).not.toBeNull();
    const authUserId = authUser!.id;

    // 1. Expired verification token must be rejected (never accepted).
    const expiredVerifyToken =
      await auth.createEmailVerificationToken(authUserId);
    await db
      .update(authVerifications)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(
        eq(authVerifications.identifier, `email-verify:${expiredVerifyToken}`),
      );
    expect(
      await auth.consumeEmailVerificationToken(expiredVerifyToken),
    ).toBeNull();

    // 2. Valid verification token succeeds once and fails on replay.
    const validVerifyToken =
      await auth.createEmailVerificationToken(authUserId);
    expect(await auth.consumeEmailVerificationToken(validVerifyToken)).toBe(
      authUserId,
    );
    expect(
      await auth.consumeEmailVerificationToken(validVerifyToken),
    ).toBeNull();

    // 3. Expired email-change token must be rejected.
    const expiredChangeToken = await auth.createEmailChangeToken(
      authUserId,
      "new-owner@example.com",
    );
    await db
      .update(authVerifications)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(
        eq(authVerifications.identifier, `email-change:${expiredChangeToken}`),
      );
    expect(await auth.consumeEmailChangeToken(expiredChangeToken)).toBeNull();

    // 4. Valid email-change token succeeds once and fails on replay.
    const validChangeToken = await auth.createEmailChangeToken(
      authUserId,
      "new-owner@example.com",
    );
    expect(await auth.consumeEmailChangeToken(validChangeToken)).toEqual({
      authUserId,
      currentEmail: "owner@example.com",
      newEmail: "new-owner@example.com",
    });
    expect(await auth.consumeEmailChangeToken(validChangeToken)).toBeNull();
  });

  it("reflects registration_open toggle immediately in OAuth auth cache and fails closed on D1 error", async () => {
    const oauthEnv: FlareMoEnv = {
      ...env,
      FLAREMO_OAUTH_GOOGLE_CLIENT_ID: "google-client-id",
      FLAREMO_OAUTH_GOOGLE_CLIENT_SECRET: "google-client-secret",
    };
    const db = getFlareMoDb(oauthEnv);

    // Closed by default -> disableImplicitSignUp must be true.
    const closedAuth = await getFlareMoAuthHandler(oauthEnv);
    expect(
      closedAuth.options.socialProviders?.google?.disableImplicitSignUp,
    ).toBe(true);

    // Opening registration must immediately produce an auth instance with
    // disableImplicitSignUp === false (not stale cached true).
    await setUserRegistrationAllowed(db, true);
    const openAuth = await getFlareMoAuthHandler(oauthEnv);
    expect(
      openAuth.options.socialProviders?.google?.disableImplicitSignUp,
    ).toBe(false);

    // Closing registration via admin API must immediately flip back to true.
    const app = createFlareMoApp();
    const res = await app.fetch(
      new Request("http://flaremo.test/api/app/admin/settings", {
        method: "PATCH",
        headers: {
          cookie: sessionCookie,
          origin: "http://flaremo.test",
          "content-type": "application/json",
        },
        body: JSON.stringify({ registration_open: false }),
      }),
      oauthEnv,
    );
    expect(res.status).toBe(200);
    const reclosedAuth = await getFlareMoAuthHandler(oauthEnv);
    expect(
      reclosedAuth.options.socialProviders?.google?.disableImplicitSignUp,
    ).toBe(true);

    // Transient D1 read failure must fail closed (disableImplicitSignUp === true).
    const brokenDbEnv: FlareMoEnv = {
      ...oauthEnv,
      DB: {
        prepare() {
          throw new Error("D1 unavailable");
        },
      } as unknown as D1Database,
    };
    const failedClosedAuth = await getFlareMoAuthHandler(brokenDbEnv);
    expect(
      failedClosedAuth.options.socialProviders?.google?.disableImplicitSignUp,
    ).toBe(true);
  });

  it("escapes LIKE wildcards in renameTag so underscores never match unrelated tags", async () => {
    const db = createDb(env.DB);
    const owner = await db.query.users.findFirst();
    expect(owner).toBeDefined();

    await createMemo(db, owner!, {
      content: "Infra note #dev_ops/deploy",
      visibility: "private",
      source: "web",
    });
    await createMemo(db, owner!, {
      content: "Unrelated note #devxops/prod",
      visibility: "private",
      source: "web",
    });

    const result = await renameTag(db, owner!, {
      from: "dev_ops",
      to: "infra/ops",
    });
    expect(result.renamed).toBe(1);

    const tree = await listTagHierarchy(db, owner!);
    const topNames = tree.map((node) => node.name).toSorted();
    expect(topNames).toEqual(["devxops", "infra"]);
  });

  it("answers 304 with ETag before touching R2 on branding mark revalidation", async () => {
    const db = getFlareMoDb(env);
    await upsertBrandingMark(db, "light", "image/png");
    const branding = await getBranding(db);
    expect(branding.marks.light).not.toBeNull();

    let r2Reads = 0;
    const countingEnv: FlareMoEnv = {
      ...env,
      ATTACHMENTS: {
        get: async () => {
          r2Reads += 1;
          return {
            body: new Uint8Array([1, 2, 3]),
            httpEtag: '"r2-etag"',
            size: 3,
          };
        },
      } as unknown as R2Bucket,
    };
    const app = createFlareMoApp();
    const res = await app.fetch(
      new Request("http://flaremo.test/api/app/branding/marks/light", {
        headers: {
          "if-none-match": `"${branding.marks.light!.updated_at}"`,
        },
      }),
      countingEnv,
    );
    expect(res.status).toBe(304);
    expect(res.headers.get("etag")).toBe(
      `"${branding.marks.light!.updated_at}"`,
    );
    expect(r2Reads).toBe(0);

    // Versioned mark URL returns immutable cache control.
    const versionedRes = await app.fetch(
      new Request(
        `http://flaremo.test/api/app/branding/marks/light?v=${encodeURIComponent(branding.marks.light!.updated_at)}`,
        {
          headers: {
            "if-none-match": `"${branding.marks.light!.updated_at}"`,
          },
        },
      ),
      countingEnv,
    );
    expect(versionedRes.status).toBe(304);
    expect(versionedRes.headers.get("cache-control")).toContain("immutable");
  });

  it("deduplicates concurrent cold settings-cache reads and supports ETag 304 on branding & public share JSON", async () => {
    const db = getFlareMoDb(env);
    invalidateBrandingCache(db);

    let prepares = 0;
    const rawDb = env.DB;
    const countingD1: D1Database = {
      ...rawDb,
      prepare(query: string) {
        prepares += 1;
        return rawDb.prepare(query);
      },
      batch: rawDb.batch.bind(rawDb),
      exec: rawDb.exec.bind(rawDb),
      dump: rawDb.dump.bind(rawDb),
    };
    const countingDb = createDb(countingD1);

    const results = await Promise.all(
      Array.from({ length: 10 }, () => getBrandingCached(countingDb)),
    );
    expect(results).toHaveLength(10);
    // 10 parallel cold callers share one underlying load (2 D1 queries), not 20.
    expect(prepares).toBeLessThanOrEqual(3);

    const app = createFlareMoApp();
    const firstBranding = await app.fetch(
      new Request("http://flaremo.test/api/app/branding"),
      env,
    );
    expect(firstBranding.status).toBe(200);
    const brandingEtag = firstBranding.headers.get("etag");
    expect(brandingEtag).toBeTruthy();
    const secondBranding = await app.fetch(
      new Request("http://flaremo.test/api/app/branding", {
        headers: { "if-none-match": brandingEtag ?? "" },
      }),
      env,
    );
    expect(secondBranding.status).toBe(304);

    const owner = await db.query.users.findFirst();
    expect(owner).toBeDefined();
    const memo = await createMemo(db, owner!, {
      content: "public share etag memo",
      visibility: "private",
      source: "web",
    });
    const share = await createMemoShare(db, owner!, memo.id, {});
    const firstShare = await app.fetch(
      new Request(`http://flaremo.test/api/public/shares/${share.token}`),
      env,
    );
    expect(firstShare.status).toBe(200);
    const shareEtag = firstShare.headers.get("etag");
    expect(shareEtag).toBeTruthy();
    const secondShare = await app.fetch(
      new Request(`http://flaremo.test/api/public/shares/${share.token}`, {
        headers: { "if-none-match": shareEtag ?? "" },
      }),
      env,
    );
    expect(secondShare.status).toBe(304);
  });

  it("propagates PAT scope rules and /api/app/me membership across lazy mounts", async () => {
    const app = createFlareMoApp();
    const meRes = await app.fetch(
      new Request("http://flaremo.test/api/app/me", {
        headers: { cookie: sessionCookie },
      }),
      env,
    );
    expect(meRes.status).toBe(200);
    const me = await meRes.json<{
      id: string;
      team: { id: string; name: string; member_count: number } | null;
    }>();
    expect(me.id).toBe("users/owner");
    expect(me.team?.member_count).toBe(1);

    const tokenRes = await app.fetch(
      new Request(
        "http://flaremo.test/api/app/account/personal-access-tokens",
        {
          method: "POST",
          headers: {
            cookie: sessionCookie,
            origin: "http://flaremo.test",
            "content-type": "application/json",
          },
          body: JSON.stringify({ name: "notes-pat", scopes: ["notes"] }),
        },
      ),
      env,
    );
    expect(tokenRes.status).toBe(201);
    const created = await tokenRes.json<{ token: string }>();

    const v1Memos = await app.fetch(
      new Request("http://flaremo.test/api/v1/memos", {
        headers: { authorization: `Bearer ${created.token}` },
      }),
      env,
    );
    expect(v1Memos.status).toBe(200);

    const deniedAdmin = await app.fetch(
      new Request("http://flaremo.test/api/app/admin/users", {
        headers: { authorization: `Bearer ${created.token}` },
      }),
      env,
    );
    expect(deniedAdmin.status).toBe(403);
  });
});
