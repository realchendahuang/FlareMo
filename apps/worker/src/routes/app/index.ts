import { Hono } from "hono";
import type { HonoBindings } from "../../context";
import { forwardLazyRaw } from "../../lazy-routes";
import { registerInstanceRoutes } from "./instance";
import { registerMeRoutes } from "./me";
import { registerMemoCrudRoutes, registerMemoListRoutes } from "./memos";
import { registerSyncRoutes } from "./sync";

export const appApi = new Hono<HonoBindings>();

async function loadTimelineSubApp() {
  const { registerTimelineRoutes } = await import("./timeline");
  const sub = new Hono<HonoBindings>();
  registerTimelineRoutes(sub);
  return sub;
}

async function loadPushSubApp() {
  const { registerPushRoutes } = await import("./push");
  const sub = new Hono<HonoBindings>();
  registerPushRoutes(sub);
  return sub;
}

async function loadUsageSubApp() {
  const { registerUsageRoutes } = await import("./usage");
  const sub = new Hono<HonoBindings>();
  registerUsageRoutes(sub);
  return sub;
}

async function loadReviewSubApp() {
  const { registerReviewRoutes } = await import("./review");
  const sub = new Hono<HonoBindings>();
  registerReviewRoutes(sub);
  return sub;
}

// Registration order is the routing contract (Hono matches in registration
// order), so the calls below follow the historical single-file order exactly:
// me/health, memo list+stats, timeline, push, usage, review, memo CRUD+tags.
// Low-traffic sub-groups (timeline/calendar/semantic, push, usage/cf-analytics,
// review/deck) are lazily imported so hitting /api/app/memos or /me never
// parses those heavy domain/analytics/embedding graphs.
registerMeRoutes(appApi);
registerMemoListRoutes(appApi);
appApi.all("/stats/hourly", (c) =>
  forwardLazyRaw("app:timeline", loadTimelineSubApp, c),
);
appApi.all("/calendar", (c) =>
  forwardLazyRaw("app:timeline", loadTimelineSubApp, c),
);
appApi.all("/search/semantic", (c) =>
  forwardLazyRaw("app:timeline", loadTimelineSubApp, c),
);
appApi.all("/push/*", (c) => forwardLazyRaw("app:push", loadPushSubApp, c));
appApi.all("/usage/*", (c) => forwardLazyRaw("app:usage", loadUsageSubApp, c));
appApi.all("/review/*", (c) =>
  forwardLazyRaw("app:review", loadReviewSubApp, c),
);
appApi.all("/memos/:id/related", (c) =>
  forwardLazyRaw("app:review", loadReviewSubApp, c),
);
registerMemoCrudRoutes(appApi);
registerInstanceRoutes(appApi);
registerSyncRoutes(appApi);
