import {
  memosPatScopesAllowPath,
  memosPatScopesFromPermissions,
} from "@flaremo/contracts/pat";
import { createDb } from "@flaremo/db";
import {
  getFlaremoUserByAuthSessionToken,
  getFlaremoUserByAuthUserId,
} from "@flaremo/domain/auth";
import { ForbiddenError, UnauthorizedError } from "@flaremo/domain/errors";
import {
  type PlanLimits,
  parseUserPlanLimits,
  SELF_HOST_UNLIMITED,
  type UserPlanLimits,
} from "@flaremo/domain/limits";
import { isActiveTeamMember } from "@flaremo/domain/team-permissions";
import type { Context } from "hono";
import {
  type FlareMoAuth,
  getPublicUrl,
  getRequiredBetterAuthSecret,
  getTrustedOrigins,
  MEMOS_PAT_CONFIG_ID,
} from "./auth-env";
import type { FlareMoEnv } from "./env";
import { memoFilterScanLimit } from "./filter-scan-limit";

export type HonoBindings = {
  Bindings: FlareMoEnv;
  Variables: {
    /**
     * Resolved once per request by createFlareMoApp's limits middleware.
     * Self-hosted deployments always carry SELF_HOST_UNLIMITED; external
     * composition shells swap in a subscription-backed resolver via factory
     * options.
     */
    planLimits: PlanLimits;
    /**
     * Stashed by the same middleware so authenticated context builders can
     * resolve per-user limits after the user is known. Defaults to the
     * user-agnostic FLAREMO_USER_LIMITS_JSON payload.
     */
    resolveUserPlanLimits: (
      env: FlareMoEnv,
      userId: string,
    ) => Promise<UserPlanLimits | null> | UserPlanLimits | null;
    /**
     * Full pre-rebased request pathname propagated across `mountLazyRoute`
     * proxies so path-based security checks (like PAT scopes) evaluate the
     * external mount path (`/api/app/admin/...`) rather than the stripped
     * sub-app path (`/plugins/...`).
     */
    originalPath?: string;
  };
};

/**
 * Per-user quota limits for the authenticated user. `null` = not configured;
 * only deployment-level limits (or none) apply.
 */
async function resolveUserLimits(
  c: Context<HonoBindings>,
  userId: string,
): Promise<UserPlanLimits | null> {
  const resolve = c.get("resolveUserPlanLimits");
  if (!resolve) return parseUserPlanLimits(c.env.FLAREMO_USER_LIMITS_JSON);
  return resolve(c.env, userId);
}

// The D1 handle is cheap — `createDb` only wraps the binding — and most request
// paths need nothing else, so it stays synchronous and eager. Keeping `db`
// separate from the auth instance is what allows the auth side to be lazy
// without forcing every `db`-only caller to await anything.
const dbCache = new WeakMap<FlareMoEnv, ReturnType<typeof createDb>>();

export function getFlareMoDb(env: FlareMoEnv) {
  let db = dbCache.get(env);
  if (!db) {
    db = createDb(env.DB);
    dbCache.set(env, db);
  }
  return db;
}

/**
 * Better Auth's factory module, imported on first use and memoized.
 *
 * `auth.ts` is the heaviest module in the worker's startup graph: the auth
 * runtime plus its plugins, kysely, jose and the noble crypto curves come to
 * roughly 1.8 MiB of source. A single static value import of it anywhere on the
 * request path — including a file that only wanted an origin list — pins all of
 * that in every isolate's startup parse (issue #138).
 *
 * `import()` is a cached module load, so only the first caller pays; the
 * resolved module is shared by everyone after that.
 */
let authFactory: Promise<typeof import("./auth")> | undefined;

export function loadAuthFactory() {
  authFactory ??= import("./auth");
  return authFactory;
}

// Better Auth assembles a complete instance per construction (config
// resolution, table maps, drizzle adapter). Its inputs — the env bindings and
// the D1 wrapper built from them — are stable for the life of an isolate, so
// one instance is kept per env object. The *promise* is cached rather than the
// resolved value so concurrent requests share a single construction instead of
// racing to build several. Callers needing non-default options (bootstrap
// sign-up, social providers) still build their own instance.
const authCache = new WeakMap<FlareMoEnv, Promise<FlareMoAuth>>();

export function hasCachedFlareMoAuth(env: FlareMoEnv): boolean {
  return authCache.has(env);
}

export function getFlareMoAuth(env: FlareMoEnv): Promise<FlareMoAuth> {
  let pending = authCache.get(env);
  if (!pending) {
    pending = loadAuthFactory().then(({ createFlareMoAuth }) =>
      createFlareMoAuth(env, getFlareMoDb(env)),
    );
    authCache.set(env, pending);
  }
  return pending;
}

/**
 * Auth identity fields the /me surface needs. Sourced from the Better Auth
 * session (no extra query) on browser paths; undefined otherwise.
 */
type AuthUserSummary = {
  email: string;
  username: string | null;
  image?: string | null;
};

/**
 * Better Auth's typed api surface only promises `user.id`, but the transport
 * payload (and the session cookie used for browser cookie caching) always
 * carries email/username. Normalize defensively so a missing field degrades
 * to no auth-user summary instead of a wrong value.
 */
function browserAuthUserSummary(user: unknown): AuthUserSummary | undefined {
  const record = user as {
    email?: unknown;
    username?: unknown;
    image?: unknown;
  } | null;
  if (typeof record?.email !== "string") return undefined;
  return {
    email: record.email,
    username: typeof record.username === "string" ? record.username : null,
    image: typeof record.image === "string" ? record.image : null,
  };
}

// The auth handler route rebuilds the Better Auth instance when the owner
// changes social-provider settings (or an env-provided provider appears in a
// fresh isolate). Cache the built instance per env; keying by the resolved
// integration revision/ids keeps unconfigured deployments on the shared
// default runtime auth.
const oauthAuthCache = new WeakMap<
  FlareMoEnv,
  { key: string; auth: FlareMoAuth }
>();

/** Clear the cached OAuth-enabled Better Auth instance for this env. */
export function invalidateOauthAuthCache(env: FlareMoEnv): void {
  oauthAuthCache.delete(env);
}

/**
 * Auth instance for /api/auth/* with social providers wired in when the
 * instance has them configured (env first, then the owner's encrypted D1
 * settings). Provider config is checked against a short TTL cache; the
 * rebuild itself only happens when the resolved config or registration policy
 * actually changes.
 */
export async function getFlareMoAuthHandler(env: FlareMoEnv) {
  const db = getFlareMoDb(env);
  const { resolveOauthIntegrationCached } =
    await import("./integrations/config");
  const oauth = await resolveOauthIntegrationCached(env, db);
  if (!oauth.google && !oauth.github) {
    return getFlareMoAuth(env);
  }
  let registrationOpen = false;
  let registrationReadOk = true;
  try {
    const { getUserRegistrationAllowed } =
      await import("@flaremo/domain/registration");
    registrationOpen = await getUserRegistrationAllowed(db);
  } catch (error) {
    registrationReadOk = false;
    // Fail closed: registration is closed by default, so a transient D1 read
    // failure must never silently open implicit OAuth sign-up or cache that
    // degraded state for the isolate's lifetime.
    console.error(
      "[auth] registration toggle read failed, failing closed",
      error,
    );
  }
  const baseKey =
    oauth.revision ??
    `env:${oauth.google?.clientId ?? ""}:${oauth.github?.clientId ?? ""}`;
  const key = `${baseKey}:reg=${registrationOpen ? "1" : "0"}`;
  if (registrationReadOk) {
    const cached = oauthAuthCache.get(env);
    if (cached && cached.key === key) return cached.auth;
  }
  const { createFlareMoAuth } = await loadAuthFactory();
  const auth = createFlareMoAuth(env, db, {
    socialProviders: {
      google: oauth.google ?? undefined,
      github: oauth.github ?? undefined,
    },
    disableSocialImplicitSignUp: !registrationOpen,
  });
  if (registrationReadOk) {
    oauthAuthCache.set(env, { key, auth });
  }
  return auth;
}

export async function getRequestContext(c: Context<HonoBindings>) {
  const db = getFlareMoDb(c.env);
  const token = getBearerToken(c.req.raw.headers);

  if (token) {
    assertTrustedBearerOrigin(c);
    if (!token.startsWith("memos_pat_")) {
      const { authenticateMemosAccessToken } =
        await import("./memos-native-auth");
      const nativeAccess = await authenticateMemosAccessToken({
        db,
        env: c.env,
        token,
      });
      if (nativeAccess) {
        assertActiveMember(nativeAccess.user);
        return {
          db,
          user: nativeAccess.user,
          authUserId: nativeAccess.authUserId,
          credential: "session" as const,
          bearerSession: false,
          nativeAccessToken: true,
          session: null,
          authUser: undefined,
          memoFilterScanLimit: memoFilterScanLimit(c.env),
          limits: c.get("planLimits") ?? SELF_HOST_UNLIMITED,
          userLimits: await resolveUserLimits(c, nativeAccess.user.id),
        };
      }

      const session = await getFlaremoUserByAuthSessionToken(db, token);
      if (!session) throw new UnauthorizedError();
      assertActiveMember(session.user);

      return {
        db,
        user: session.user,
        authUserId: session.authUserId,
        credential: "session" as const,
        bearerSession: true,
        nativeAccessToken: false,
        session: session.session,
        authUser: undefined,
        memoFilterScanLimit: memoFilterScanLimit(c.env),
        limits: c.get("planLimits") ?? SELF_HOST_UNLIMITED,
        userLimits: await resolveUserLimits(c, session.user.id),
      };
    }
    // Only `memos_pat_` credentials reach Better Auth, so the auth instance is
    // resolved here rather than at the top of the function: a browser session
    // or a native access token never needs it, and loading it eagerly would
    // defeat the lazy factory for the majority of requests.
    const auth = await getFlareMoAuth(c.env);
    const verification = await auth.api.verifyApiKey({
      body: {
        configId: MEMOS_PAT_CONFIG_ID,
        key: token,
      },
    });
    if (!verification.valid || !verification.key) {
      throw new UnauthorizedError();
    }

    const user = await getFlaremoUserByAuthUserId(
      db,
      verification.key.referenceId,
    );
    if (!user) throw new UnauthorizedError();
    assertActiveMember(user);

    // A PAT only reaches the surfaces its scopes cover. Migration 0050 narrows
    // legacy rows to notes; null remains unrestricted for an un-migrated row.
    // Check `originalPath` first so lazily mounted sub-apps (which re-base
    // `c.req.path` relative to their mount prefix) enforce the exact same
    // external prefix rules as static mounts.
    const patScopes = memosPatScopesFromPermissions(
      verification.key.permissions,
    );
    const effectivePath = c.get("originalPath") ?? c.req.path;
    if (!memosPatScopesAllowPath(patScopes, effectivePath)) {
      throw new ForbiddenError(
        "This personal access token is not allowed to use this endpoint.",
      );
    }

    return {
      db,
      user,
      authUserId: verification.key.referenceId,
      credential: "pat" as const,
      bearerSession: false,
      nativeAccessToken: false,
      session: null,
      authUser: undefined,
      memoFilterScanLimit: memoFilterScanLimit(c.env),
      limits: c.get("planLimits") ?? SELF_HOST_UNLIMITED,
      userLimits: await resolveUserLimits(c, user.id),
    };
  }

  return getBrowserRequestContext(c);
}

/**
 * Read-only Memos endpoints may serve an anonymous public view. Do not use
 * the single-user owner as a fallback: that would make a missing credential
 * equivalent to the owner's private session. Any explicit bearer credential
 * remains fail-closed and is never downgraded to anonymous access.
 */
export async function getOptionalRequestContext(c: Context<HonoBindings>) {
  try {
    return await getRequestContext(c);
  } catch (error) {
    if (
      error instanceof UnauthorizedError &&
      !c.req.raw.headers.has("authorization") &&
      !c.req.raw.headers.has("cookie")
    ) {
      return {
        db: getFlareMoDb(c.env),
        user: null,
        authUserId: null,
        credential: "anonymous" as const,
        bearerSession: false,
        nativeAccessToken: false,
        session: null,
        authUser: undefined,
        memoFilterScanLimit: memoFilterScanLimit(c.env),
        limits: c.get("planLimits") ?? SELF_HOST_UNLIMITED,
        userLimits: null,
      };
    }
    throw error;
  }
}

/**
 * Better Auth's session cookie names (the `advanced.cookiePrefix` is
 * `flaremo` and HTTPS deployments add the `__Secure-` prefix). Parsing the
 * exact cookie header lets the worker reject unauthenticated or mismatched
 * cookie attempts without touching D1 or importing Better Auth.
 */
const SESSION_COOKIE_NAME = "flaremo.session_token";
const SECURE_SESSION_COOKIE_NAME = "__Secure-flaremo.session_token";
const SESSION_COOKIE_NAMES = [SESSION_COOKIE_NAME, SECURE_SESSION_COOKIE_NAME];

// Better Auth's default sliding-window session config (`expiresIn = 7d`,
// `updateAge = 1d`, both left at defaults in `apps/worker/src/auth.ts`).
// Better Auth refreshes a session only when
// `expiresAt - expiresIn + updateAge <= now` (i.e. `expiresAt - 6d <= now`).
const SESSION_EXPIRES_IN_MS = 7 * 86_400_000;
const SESSION_UPDATE_AGE_MS = 86_400_000;
const SESSION_REFRESH_WINDOW_MS = SESSION_EXPIRES_IN_MS - SESSION_UPDATE_AGE_MS;

const HMAC_SHA256_ALGORITHM = { name: "HMAC", hash: "SHA-256" } as const;
const BASE64_HMAC_SHA256_RE = /^[A-Za-z0-9+/]{43}=$/;
const MAX_CACHED_HMAC_KEYS = 8;
const textEncoder = new TextEncoder();
const hmacVerifyKeyCache = new Map<string, Promise<CryptoKey>>();

function getHmacVerifyKey(secret: string): Promise<CryptoKey> {
  let pending = hmacVerifyKeyCache.get(secret);
  if (!pending) {
    if (hmacVerifyKeyCache.size >= MAX_CACHED_HMAC_KEYS) {
      hmacVerifyKeyCache.clear();
    }
    pending = crypto.subtle
      .importKey(
        "raw",
        textEncoder.encode(secret),
        HMAC_SHA256_ALGORITHM,
        false,
        ["verify"],
      )
      .catch((error) => {
        hmacVerifyKeyCache.delete(secret);
        throw error;
      });
    hmacVerifyKeyCache.set(secret, pending);
  }
  return pending;
}

function tryDecodeCookieValue(value: string): string {
  if (!value.includes("%")) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Parse an HTTP `Cookie` header into a Map matching `better-call`'s cookie
 * parser (first value wins, trims whitespace, unwraps quoted values, and
 * percent-decodes).
 */
function parseCookieHeader(header: string): Map<string, string> {
  const cookies = new Map<string, string>();
  let index = 0;
  while (index < header.length) {
    const eqIdx = header.indexOf("=", index);
    if (eqIdx === -1) break;
    let endIdx = header.indexOf(";", index);
    if (endIdx === -1) {
      endIdx = header.length;
    } else if (endIdx < eqIdx) {
      index = header.lastIndexOf(";", eqIdx - 1) + 1;
      continue;
    }
    const key = header.slice(index, eqIdx).trim();
    if (key && !cookies.has(key)) {
      let val = header.slice(eqIdx + 1, endIdx).trim();
      if (
        val.length >= 2 &&
        val.codePointAt(0) === 34 &&
        val.codePointAt(val.length - 1) === 34
      ) {
        val = val.slice(1, -1);
      }
      cookies.set(key, tryDecodeCookieValue(val));
    }
    index = endIdx + 1;
  }
  return cookies;
}

export function getBrowserSessionCookieName(env: FlareMoEnv): string {
  return new URL(getPublicUrl(env)).protocol === "https:"
    ? SECURE_SESSION_COOKIE_NAME
    : SESSION_COOKIE_NAME;
}

function getBrowserSessionCookieValue(
  headers: Headers,
  env: FlareMoEnv,
): string | null {
  const cookie = headers.get("cookie");
  if (!cookie) return null;
  if (!SESSION_COOKIE_NAMES.some((name) => cookie.includes(`${name}=`))) {
    return null;
  }
  const value = parseCookieHeader(cookie).get(getBrowserSessionCookieName(env));
  return value || null;
}

export function hasBrowserSessionCookie(
  headers: Headers,
  env?: FlareMoEnv,
): boolean {
  if (env) {
    return getBrowserSessionCookieValue(headers, env) !== null;
  }
  const cookie = headers.get("cookie");
  if (!cookie) return false;
  if (!SESSION_COOKIE_NAMES.some((name) => cookie.includes(`${name}=`))) {
    return false;
  }
  const parsed = parseCookieHeader(cookie);
  return SESSION_COOKIE_NAMES.some((name) => Boolean(parsed.get(name)));
}

/**
 * Verify a Better Auth (`better-call`) HMAC-SHA256 signed session cookie value
 * (`<token>.<base64(HMAC-SHA256(token, secret))>`) directly with Web Crypto.
 * Returns the verified session token, or `null` when malformed or invalid.
 */
export async function verifySignedBrowserSessionCookie(
  value: string,
  secret: string,
): Promise<string | null> {
  const signatureStartPos = value.lastIndexOf(".");
  if (signatureStartPos < 1) return null;
  const token = value.substring(0, signatureStartPos);
  const signature = value.substring(signatureStartPos + 1);
  if (!BASE64_HMAC_SHA256_RE.test(signature)) return null;

  try {
    const binary = atob(signature);
    if (binary.length !== 32) return null;
    const signatureBytes = new Uint8Array(32);
    for (let i = 0; i < 32; i += 1) {
      signatureBytes[i] = binary.charCodeAt(i);
    }
    const key = await getHmacVerifyKey(secret);
    const valid = await crypto.subtle.verify(
      HMAC_SHA256_ALGORITHM,
      key,
      signatureBytes,
      textEncoder.encode(token),
    );
    return valid ? token : null;
  } catch {
    return null;
  }
}

export function shouldRefreshBrowserSession(
  expiresAt: Date,
  nowMs = Date.now(),
): boolean {
  return expiresAt.valueOf() - SESSION_REFRESH_WINDOW_MS <= nowMs;
}

/**
 * Context for endpoints that are safe for a `notes`-scoped machine credential:
 * the reader settings that describe what the client may use (voice, email,
 * OAuth availability), the capture status probe, and the insight queue that the
 * DSH executor drives.
 *
 * The browser path is unchanged. A bearer credential takes the same route as
 * every other data endpoint (`getRequestContext`: PAT or device token, exact
 * Origin when one is supplied), so the scope check already applied there
 * remains the only authority. Nothing here widens what a `notes` token can do:
 * account, token management and connected-app revocation stay on
 * {@link getBrowserRequestContext}, which still refuses every bearer.
 */
export async function getClientRequestContext(c: Context<HonoBindings>) {
  if (!c.req.raw.headers.has("authorization")) {
    return getBrowserRequestContext(c);
  }
  return getRequestContext(c);
}

export async function getBrowserRequestContext(c: Context<HonoBindings>) {
  if (c.req.raw.headers.has("authorization")) {
    throw new UnauthorizedError();
  }

  const db = getFlareMoDb(c.env);
  // Requests with no session cookie are unauthenticated, full stop: answer 401
  // before the origin contract so the "no credentials → 401" behavior stays
  // stable on every route. Only an actual cookie attempt pays for the origin
  // check, and an unsafe cookie request from the wrong origin is rejected
  // before signature verification or session lookup runs.
  const rawCookieValue = getBrowserSessionCookieValue(c.req.raw.headers, c.env);
  if (!rawCookieValue) {
    throw new UnauthorizedError();
  }
  assertTrustedCookieMutation(c);

  // Fast path (issue #163): verify Better Auth's HMAC-SHA256 signed session
  // cookie with Web Crypto and query D1 `auth_sessions` directly without
  // dynamically importing `better-auth` (~1.8 MiB, which breaches the Workers
  // Free 10ms CPU budget on cold isolates). Always queries D1 live so sign-out
  // and password reset invalidate immediately; only falls back to Better Auth
  // once per 24h when the sliding-window refresh window is reached.
  const token = await verifySignedBrowserSessionCookie(
    rawCookieValue,
    getRequiredBetterAuthSecret(c.env),
  );
  if (!token) {
    throw new UnauthorizedError();
  }

  const resolved = await getFlaremoUserByAuthSessionToken(db, token);
  if (!resolved) {
    throw new UnauthorizedError();
  }
  assertActiveMember(resolved.user);

  if (shouldRefreshBrowserSession(resolved.session.expiresAt)) {
    const auth = await getFlareMoAuth(c.env);
    const refreshed = await auth.api.getSession({
      headers: c.req.raw.headers,
    });
    if (!refreshed || refreshed.user.id !== resolved.authUserId) {
      throw new UnauthorizedError();
    }

    return {
      db,
      user: resolved.user,
      authUserId: refreshed.user.id,
      credential: "session" as const,
      bearerSession: false,
      nativeAccessToken: false,
      session: null,
      memoFilterScanLimit: memoFilterScanLimit(c.env),
      authUser: browserAuthUserSummary(refreshed.user) ?? resolved.authUser,
      limits: c.get("planLimits") ?? SELF_HOST_UNLIMITED,
      userLimits: await resolveUserLimits(c, resolved.user.id),
    };
  }

  return {
    db,
    user: resolved.user,
    authUserId: resolved.authUserId,
    credential: "session" as const,
    bearerSession: false,
    nativeAccessToken: false,
    session: null,
    memoFilterScanLimit: memoFilterScanLimit(c.env),
    authUser: resolved.authUser,
    limits: c.get("planLimits") ?? SELF_HOST_UNLIMITED,
    userLimits: await resolveUserLimits(c, resolved.user.id),
  };
}

export function assertTrustedCookieMutation(c: Context<HonoBindings>) {
  if (!isUnsafeMethod(c.req.method)) return;

  const origin = c.req.header("origin");
  if (!origin || !getTrustedOrigins(c.env).includes(origin)) {
    throw new ForbiddenError("This browser request must use FlareMo's origin.");
  }
}

/**
 * Validate the transport-level credential boundary before a public Connect
 * method can short-circuit authentication. Public reads may omit credentials,
 * but a supplied bearer or cookie must still obey the same exact-origin rule
 * as authenticated private routes.
 */
export function assertRequestCredentialBoundary(c: Context<HonoBindings>) {
  const token = getBearerToken(c.req.raw.headers);
  if (token) {
    assertTrustedBearerOrigin(c);
    return;
  }
  if (c.req.raw.headers.has("cookie")) {
    assertTrustedCookieMutation(c);
  }
}

function assertTrustedBearerOrigin(c: Context<HonoBindings>) {
  // Desktop scripts and MCP clients do not normally send Origin. If a browser
  // does send one, it must be the deployment itself or an explicit trusted
  // integration origin, matching the modern Memos MCP security model.
  const origin = c.req.header("origin");
  if (origin && !getTrustedOrigins(c.env).includes(origin)) {
    throw new ForbiddenError("This bearer request uses an untrusted origin.");
  }
}

function isUnsafeMethod(method: string) {
  return !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
}

function getBearerToken(headers: Headers): string | null {
  const value = headers.get("authorization");
  if (!value) return null;
  const [scheme, token, extra] = value.trim().split(/\s+/);
  if (!scheme || !token || extra || scheme.toLowerCase() !== "bearer") {
    throw new UnauthorizedError();
  }
  return token;
}

function assertActiveMember(user: Parameters<typeof isActiveTeamMember>[0]) {
  if (!isActiveTeamMember(user)) throw new UnauthorizedError();
}

export type ReturnTypeOfRequestContext = Awaited<
  ReturnType<typeof getRequestContext>
>;
