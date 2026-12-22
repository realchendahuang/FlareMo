import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  Link,
  Outlet,
  useRouter,
} from "@tanstack/react-router";
import { CircleAlertIcon, CompassIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useI18n } from "@/i18n";
import { TIMELINE_SEARCH } from "@/lib/timeline-search";

// TanStack Router's ErrorComponentProps carries `error: unknown`; narrow it
// defensively instead of assuming an Error instance.
function RouteErrorPage({ error }: { error: unknown }) {
  const { t } = useI18n();
  const router = useRouter();
  const message = error instanceof Error ? error.message : String(error);
  // A lazy route chunk can fail to load after a new deployment: the open tab
  // still runs the old index.html, so its hashed chunk ids no longer exist.
  // A plain retry re-runs the same stale import; the real fix is to drop the
  // service worker's cached shell (which pins the old document) and reload so
  // the browser fetches the freshly deployed index.html and chunk graph.
  const isChunkLoadFailure =
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
      message,
    );
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      if (isChunkLoadFailure) {
        try {
          const keys = await caches.keys();
          await Promise.all(keys.map((key) => caches.delete(key)));
        } catch {
          // Cache clearing is best-effort; the reload below still retries.
        }
        window.location.reload();
        return;
      }
      await router.invalidate();
    } finally {
      setRetrying(false);
    }
  };
  // Built from the same component family as the inline QueryErrorState rather
  // than hand-rolled markup: both render `list.errorTitle`, and two hand-rolled
  // versions had already drifted apart (18px/600 here vs 14px/500 inline), so
  // the shared parts are the fix — the surfaces cannot disagree again.
  return (
    <Empty className="min-h-svh bg-tone-bg text-tone-ink-muted">
      <EmptyHeader>
        <EmptyMedia
          className="bg-tone-subtle text-[var(--tone-danger-ink)]"
          variant="icon"
        >
          <CircleAlertIcon />
        </EmptyMedia>
        {isChunkLoadFailure ? (
          <EmptyTitle>{t("pwa.updateAvailable")}</EmptyTitle>
        ) : (
          <EmptyTitle>{t("list.errorTitle")}</EmptyTitle>
        )}
        <EmptyDescription className="break-words">
          {isChunkLoadFailure ? t("pwa.updateDescription") : message}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          loading={retrying}
          variant="outline"
          onClick={() => void retry()}
        >
          {isChunkLoadFailure ? t("pwa.updateNow") : t("common.retry")}
        </Button>
      </EmptyContent>
    </Empty>
  );
}

// Typed context makes every route loader's `context.queryClient` known; the
// real QueryClient is injected through RouterProvider's context prop.
/**
 * Unknown paths used to render the string "Not Found" against a blank page —
 * the worker returns the app shell with a 404 status, and nothing in the
 * router claimed the route, so the shell mounted with no content at all. This
 * keeps the app's own empty-state vocabulary and gives the visitor a way back.
 */
function RouteNotFoundPage() {
  const { t } = useI18n();
  return (
    <Empty className="min-h-svh bg-tone-bg text-tone-ink-muted">
      <EmptyHeader>
        <EmptyMedia
          className="bg-tone-subtle text-tone-ink-muted"
          variant="icon"
        >
          <CompassIcon />
        </EmptyMedia>
        <EmptyTitle>{t("notFound.title")}</EmptyTitle>
        <EmptyDescription>{t("notFound.description")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          render={<Link search={TIMELINE_SEARCH} to="/" />}
          variant="outline"
        >
          {t("notFound.home")}
        </Button>
      </EmptyContent>
    </Empty>
  );
}

export const rootRoute = createRootRouteWithContext<{
  queryClient: QueryClient;
}>()({
  component: () => <Outlet />,
  errorComponent: RouteErrorPage,
  notFoundComponent: RouteNotFoundPage,
});
