import { type Context, Hono } from "hono";
import type { HonoBindings } from "./context";

/**
 * Lazy route mounts (issue #138: Workers free-plan CPU budget).
 *
 * Low-traffic route trees (public SSR pages, MCP, capture/voice ASR, admin,
 * connect/device pairing, insights, and Memos Connect-Web) used to be
 * statically imported by the worker entry: every isolate paid their module
 * parse cost on every request even when these routes were never hit. This
 * module registers small proxy handlers that import the real route tree on
 * first hit and cache it for the isolate's lifetime. Hot-path trees (auth,
 * memos CRUD) stay static — laziness there would only move the cost around.
 *
 * Host request variables (`planLimits`, `resolveUserPlanLimits`) are propagated
 * into lazily mounted sub-apps via a per-request WeakMap so external
 * composition shells (e.g. SaaS per-user plans) keep identical behavior to
 * static `app.route()` mounts without re-resolving plan limits.
 */

type AnyHono = Hono<HonoBindings>;
type LazyContext = Context<HonoBindings>;
type ForwardedVars = Partial<HonoBindings["Variables"]>;

const loaded = new Map<string, Promise<AnyHono>>();
const forwardedVars = new WeakMap<Request, ForwardedVars>();

function wrapWithForwardedVars(sub: AnyHono): AnyHono {
  const wrapper = new Hono<HonoBindings>();
  // Preserve sub-app rethrow semantics (see lazy-routes.test.ts): if the
  // sub-app's own onError intentionally rethrows, let it bubble to the host.
  wrapper.onError((error) => {
    throw error;
  });
  wrapper.use("*", async (c, next) => {
    const vars = forwardedVars.get(c.req.raw);
    if (vars) {
      if (vars.planLimits !== undefined) c.set("planLimits", vars.planLimits);
      if (vars.resolveUserPlanLimits !== undefined) {
        c.set("resolveUserPlanLimits", vars.resolveUserPlanLimits);
      }
      if (vars.originalPath !== undefined) {
        c.set("originalPath", vars.originalPath);
      }
    }
    await next();
  });
  wrapper.route("/", sub);
  return wrapper;
}

function onceSubApp(
  key: string,
  load: () => Promise<AnyHono>,
): Promise<AnyHono> {
  let cached = loaded.get(key);
  if (!cached) {
    cached = load()
      .then(wrapWithForwardedVars)
      .catch((error) => {
        // A failed import must not poison the cache: the next request retries.
        loaded.delete(key);
        throw error;
      });
    loaded.set(key, cached);
  }
  return cached;
}

function executionCtxOf(c: LazyContext): unknown {
  // Test harnesses call app.fetch without an ExecutionContext; c.executionCtx
  // throws when absent, so pass undefined through in that case — the same
  // contract the direct handler-call tests already rely on.
  try {
    return c.executionCtx;
  } catch {
    return undefined;
  }
}

function attachForwardedVars(req: Request, c: LazyContext): Request {
  const planLimits = c.get("planLimits");
  const resolveUserPlanLimits = c.get("resolveUserPlanLimits");
  const originalPath = c.get("originalPath") ?? c.req.path;
  forwardedVars.set(req, { planLimits, resolveUserPlanLimits, originalPath });
  return req;
}

/** Forward a request through the lazily built inner Hono app, path re-based. */
async function forward(
  inner: Promise<AnyHono>,
  c: LazyContext,
  path: string,
): Promise<Response> {
  const app = await inner;
  // The sub-app registers routes relative to its mount prefix (the contract
  // `app.route(path, subApp)` provides), so strip the prefix before handing
  // the request over; a request for exactly `path` becomes "/".
  const url = new URL(c.req.url);
  url.pathname = url.pathname.slice(path.length) || "/";
  const req = attachForwardedVars(new Request(url, c.req.raw), c);
  return app.fetch(req, c.env, executionCtxOf(c) as never);
}

/** Forward a request through a lazily built inner Hono app with path intact. */
export async function forwardLazyRaw(
  key: string,
  loadSubApp: () => Promise<AnyHono>,
  c: LazyContext,
): Promise<Response> {
  const app = await onceSubApp(key, loadSubApp);
  const req = attachForwardedVars(c.req.raw, c);
  return app.fetch(req, c.env, executionCtxOf(c) as never);
}

/**
 * Mount every method of a lazily imported Hono sub-app under `path`. The
 * outer proxy passes the request through untouched; the sub-app decides 404.
 * All HTTP verbs are proxied (`app.all`) so an unregistered method surfaces
 * the same 404/405 the static mount produced.
 */
export function mountLazyRoute(
  app: Hono<HonoBindings>,
  path: string,
  loadSubApp: () => Promise<AnyHono>,
): void {
  app.all(`${path}/*`, (c) => forward(onceSubApp(path, loadSubApp), c, path));
  app.all(path, (c) => forward(onceSubApp(path, loadSubApp), c, path));
}

async function loadSsrPagesApp(): Promise<AnyHono> {
  const [{ registerArticlePage }, { registerSharePage }] = await Promise.all([
    import("./routes/article-page"),
    import("./routes/share-page"),
  ]);
  const inner = new Hono<HonoBindings>();
  registerSharePage(inner);
  registerArticlePage(inner);
  return inner;
}

/**
 * Register the SSR public pages lazily. The pages modules expose
 * `registerXxx(app)` functions instead of Hono instances, so the loader
 * builds a private Hono, runs the register functions against it, and the
 * outer GET proxies forward the five public page paths with the original
 * absolute path preserved (the pages register absolute routes). `app.all`
 * (not `app.get`) keeps HEAD/OPTIONS behaving exactly like the static mount.
 */
export function mountLazySsrPages(app: Hono<HonoBindings>): void {
  // Loaded on the first page request, not when the app is assembled. Eager
  // invocation still parsed marked/sitemap/feed into every isolate that only
  // ever served the API, which is exactly the startup cost the lazy split was
  // meant to avoid.
  let pages: Promise<AnyHono> | undefined;
  const getPages = () =>
    (pages ??= loadSsrPagesApp().catch((error) => {
      pages = undefined;
      throw error;
    }));
  for (const path of [
    "/sitemap.xml",
    "/sitemap-articles.xml",
    "/feed.xml",
    "/share/:token",
    "/article/:slug",
  ]) {
    // Forward the untouched raw request: the inner app registers the same
    // absolute paths, so no re-basing applies here.
    app.all(path, (c) =>
      getPages().then((p) =>
        p.fetch(c.req.raw, c.env, executionCtxOf(c) as never),
      ),
    );
  }
}
