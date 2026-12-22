import { Link } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  FootprintsIcon,
  PlusIcon,
  RotateCcwIcon,
  ShuffleIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getRandomWalkMemo, getWalkNextMemo } from "@/api";
import { MemoSnapshotCard } from "@/components/memo-snapshot-card";
import { QueryErrorState } from "@/components/query-error-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Kbd } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ReviewTabs } from "@/components/workspace/review-tabs";
import { WorkspaceLayout } from "@/components/workspace/workspace-layout";
import { WorkspacePageHeader } from "@/components/workspace/workspace-page-header";
import { type TranslationKey, useI18n } from "@/i18n";
import { formatMemoTime } from "@/lib/memo";
import { cn } from "@/lib/utils";
import {
  type Season,
  seasonOf,
  summarizeWalk,
  type WalkStep,
  yearOf,
} from "@/lib/walk";

const SEASON_KEYS: Record<Season, TranslationKey> = {
  spring: "review.season.spring",
  summer: "review.season.summer",
  autumn: "review.season.autumn",
  winter: "review.season.winter",
};

export function RandomWalkPage() {
  const { locale, t } = useI18n();
  const [steps, setSteps] = useState<WalkStep[]>([]);
  const [cursor, setCursor] = useState(0);
  const [exhausted, setExhausted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [pending, setPending] = useState(true);
  const [restarting, setRestarting] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const startedRef = useRef(false);
  const requestIdRef = useRef(0);

  const start = useCallback(async (isRestart = false) => {
    const requestId = ++requestIdRef.current;
    setPending(true);
    setRestarting(isRestart);
    setLoadError(false);
    try {
      const { memo } = await getRandomWalkMemo();
      if (requestId !== requestIdRef.current) return;
      setSteps(memo ? [{ memo, via: null }] : []);
      setCursor(0);
      setExhausted(false);
      setFinished(false);
    } catch {
      if (requestId !== requestIdRef.current) return;
      setLoadError(true);
    } finally {
      if (requestId === requestIdRef.current) {
        setPending(false);
        setRestarting(false);
      }
    }
  }, []);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void start(false);
  }, [start]);

  const walk = async () => {
    const last = steps.at(-1);
    if (!last || pending || exhausted) return;
    const requestId = ++requestIdRef.current;
    setPending(true);
    setLoadError(false);
    try {
      const { memo, via } = await getWalkNextMemo(
        last.memo.name,
        steps.map((step) => step.memo.name),
      );
      if (requestId !== requestIdRef.current) return;
      if (!memo) {
        setExhausted(true);
      } else {
        setSteps((current) => [...current, { memo, via }]);
        setCursor(steps.length);
        setExhausted(false);
      }
    } catch {
      if (requestId !== requestIdRef.current) return;
      setLoadError(true);
    } finally {
      if (requestId === requestIdRef.current) setPending(false);
    }
  };

  const restart = () => {
    void start(true);
  };

  // Keyboard walking, so a long wander needs no pointer: → or J continues,
  // ← or K steps back through the trail. Typing in a field is left alone.
  const keyActionsRef = useRef<{
    walk: () => void;
    back: () => void;
    exitFinished: () => void;
  }>({
    walk: () => {},
    back: () => {},
    exitFinished: () => {},
  });
  keyActionsRef.current = {
    walk: () => {
      if (finished) return;
      if (cursor < steps.length - 1) setCursor(cursor + 1);
      else if (!exhausted) void walk();
    },
    back: () => {
      if (finished) {
        setFinished(false);
        return;
      }
      setCursor((current) => Math.max(0, current - 1));
    },
    exitFinished: () => {
      if (finished) setFinished(false);
    },
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.isComposing ||
        event.keyCode === 229 ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        target?.closest(
          "input, textarea, select, [contenteditable=true], [role=dialog], [role=alertdialog], [role=menu]",
        )
      ) {
        return;
      }
      if (event.key === "Escape") {
        keyActionsRef.current.exitFinished();
        return;
      }
      if (event.key === "ArrowRight" || event.key === "j") {
        event.preventDefault();
        keyActionsRef.current.walk();
      } else if (event.key === "ArrowLeft" || event.key === "k") {
        event.preventDefault();
        keyActionsRef.current.back();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const step = steps[cursor];

  return (
    <WorkspaceLayout
      renderHeader={({
        sidebarCollapsed,
        toggleSidebarCollapsed,
        mobileSheetOpen,
        setMobileSheetOpen,
        explorer,
        isMainScrolled,
      }) => (
        <WorkspacePageHeader
          explorer={explorer}
          icon={<FootprintsIcon />}
          isScrolled={isMainScrolled}
          mobileSheetOpen={mobileSheetOpen}
          setMobileSheetOpen={setMobileSheetOpen}
          sidebarCollapsed={sidebarCollapsed}
          title={t("nav.review")}
          actions={<ReviewTabs />}
          toggleSidebarCollapsed={toggleSidebarCollapsed}
        />
      )}
    >
      <div className="flex flex-col gap-4 py-2">
        {finished ? (
          <WalkPostcard
            onResume={() => setFinished(false)}
            onRestart={restart}
            pending={restarting}
            steps={steps}
          />
        ) : (
          <>
            {pending && steps.length === 0 && (
              <Skeleton className="h-64 w-full" />
            )}
            {loadError && steps.length === 0 && (
              <QueryErrorState
                className="min-h-72 border border-tone-border text-tone-ink-muted"
                isRetrying={pending}
                onRetry={() => void start(false)}
              />
            )}
            {!pending && !loadError && steps.length === 0 && (
              <Empty className="min-h-72 bg-tone-card motion-safe:animate-rise">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FootprintsIcon className="size-5" />
                  </EmptyMedia>
                  <EmptyTitle>{t("review.walkEmptyTitle")}</EmptyTitle>
                  <EmptyDescription>
                    {t("review.walkEmptyDescription")}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    render={
                      <Link
                        search={{
                          compose: true,
                          q: undefined,
                          tag: undefined,
                          view: undefined,
                          space: undefined,
                          untagged: undefined,
                        }}
                        to="/"
                      />
                    }
                    size="sm"
                    variant="outline"
                  >
                    <PlusIcon className="size-4" data-icon="inline-start" />
                    {t("review.writeFirstMemo")}
                  </Button>
                </EmptyContent>
              </Empty>
            )}
            {step && (
              <>
                <div className="relative" key={step.memo.name}>
                  <MemoSnapshotCard
                    badge={viaLabel(step, t)}
                    locale={locale}
                    memo={step.memo}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    disabled={cursor === 0}
                    variant="ghost"
                    onClick={() => keyActionsRef.current.back()}
                  >
                    <ArrowLeftIcon
                      className="rtl:rotate-180"
                      data-icon="inline-start"
                    />
                    {t("review.walkBack")}
                  </Button>
                  <span
                    aria-hidden="true"
                    className="hidden items-center gap-1 md:inline-flex"
                  >
                    <Kbd>←</Kbd>
                    <Kbd>→</Kbd>
                  </span>
                  <Button
                    className="ms-auto"
                    disabled={pending}
                    variant="ghost"
                    onClick={() => setFinished(true)}
                  >
                    {t("review.walkFinish")}
                  </Button>
                  <Button
                    disabled={
                      pending || (exhausted && cursor >= steps.length - 1)
                    }
                    onClick={() =>
                      cursor < steps.length - 1
                        ? setCursor(cursor + 1)
                        : void walk()
                    }
                  >
                    {pending && !restarting ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <FootprintsIcon data-icon="inline-start" />
                    )}
                    {t("review.walkContinue")}
                    <ArrowRightIcon
                      className="rtl:rotate-180"
                      data-icon="inline-end"
                    />
                  </Button>
                </div>
                {loadError && (
                  <Alert
                    className="flex flex-wrap items-center justify-between gap-2"
                    variant="destructive"
                  >
                    <span>{t("list.errorDescription")}</span>
                    <Button
                      loading={pending}
                      size="sm"
                      variant="outline"
                      onClick={() => void walk()}
                    >
                      {t("common.retry")}
                    </Button>
                  </Alert>
                )}
                {exhausted && (
                  <div className="rounded-[var(--tone-radius-lg)] border border-dashed border-tone-border bg-tone-subtle px-4 py-3 text-sm text-tone-ink-muted motion-safe:animate-rise">
                    <p className="font-medium text-tone-ink">
                      {t("review.walkExhausted")}
                    </p>
                    <p className="mt-1">{t("review.walkExhaustedHint")}</p>
                    <Button
                      className="mt-3"
                      disabled={restarting}
                      loading={restarting}
                      size="sm"
                      variant="outline"
                      onClick={restart}
                    >
                      <ShuffleIcon data-icon="inline-start" />
                      {t("review.walkAgain")}
                    </Button>
                  </div>
                )}
                {steps.length > 1 && (
                  <nav
                    aria-label={t("review.walkHistory", {
                      count: steps.length,
                    })}
                    className="flex flex-col gap-2"
                  >
                    <p className="tone-tabular px-1 text-sm text-tone-ink-muted">
                      {t("review.walkHistory", { count: steps.length })}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {steps.map((item, index) => (
                        <Button
                          aria-current={index === cursor ? "step" : undefined}
                          className={cn(
                            "tone-tabular text-xs",
                            index === cursor
                              ? "border-tone-border-strong bg-tone-selected font-semibold text-tone-ink hover:bg-tone-selected"
                              : "border-tone-border text-tone-ink-muted hover:text-tone-ink",
                          )}
                          key={item.memo.name}
                          size="icon"
                          title={formatMemoTime(item.memo.create_time, locale)}
                          type="button"
                          variant="outline"
                          onClick={() => setCursor(index)}
                        >
                          {index + 1}
                        </Button>
                      ))}
                    </div>
                  </nav>
                )}
              </>
            )}
          </>
        )}
      </div>
    </WorkspaceLayout>
  );
}

function WalkPostcard({
  onResume,
  onRestart,
  pending,
  steps,
}: {
  onResume: () => void;
  onRestart: () => void;
  pending: boolean;
  steps: WalkStep[];
}) {
  const { t } = useI18n();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const summary = summarizeWalk(steps);
  const start = summary.earliest ? spanPoint(summary.earliest, t) : null;
  const end = summary.latest ? spanPoint(summary.latest, t) : null;
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <Card className="motion-safe:animate-rise">
      <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
        <EmptyMedia className="mb-0 border-0 shadow-none" variant="icon">
          <FootprintsIcon />
        </EmptyMedia>
        <h2
          className="tone-focus rounded-[var(--tone-radius-sm)] text-sm font-medium text-tone-ink-muted"
          ref={headingRef}
          tabIndex={-1}
        >
          {t("review.postcardTitle")}
        </h2>
        <p className="tone-tabular font-heading text-2xl font-semibold text-tone-ink">
          {t("review.postcardStats", {
            count: summary.count,
            characters: summary.characters,
          })}
        </p>
        {start && end && (
          <p className="text-sm text-tone-ink-muted">
            {start === end ? start : t("review.timeSpan", { start, end })}
          </p>
        )}
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {steps.length > 0 && (
            <Button size="sm" variant="outline" onClick={onResume}>
              <RotateCcwIcon data-icon="inline-start" />
              {t("review.readAgain")}
            </Button>
          )}
          <Button
            disabled={pending}
            loading={pending}
            size="sm"
            onClick={onRestart}
          >
            <ShuffleIcon data-icon="inline-start" />
            {t("review.walkAgain")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function viaLabel(
  step: WalkStep,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
) {
  if (!step.via) return null;
  if (step.via.type === "tag") {
    return t("review.viaTag", { tag: step.via.tag });
  }
  return step.via.type === "relation"
    ? t("review.viaRelation")
    : t("review.viaJump");
}

function spanPoint(
  value: string,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
) {
  const season = seasonOf(value);
  const year = yearOf(value);
  if (!season || year === null) return "";
  return t("review.spanPoint", { year, season: t(SEASON_KEYS[season]) });
}
