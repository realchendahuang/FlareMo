/**
 * FlareMoTimeHorizon — 四维纯粹高级时间视界
 *
 * 核心设计哲学 (双态彻底分工)：
 * 1. 热力图态 (Heatmap Mode) ——【纯粹的克制，只展示热力与力度】：
 *    - 画布中间彻底去除所有文字说明、数字标牌与文字描述。
 *    - 纯靠方块的点阵与色彩深浅传达节奏与能量状态，极致高级、沉静。
 *    - 尺度层层递进：年 365天微点 / 月 30天饱满热力毯 / 周 168小时横条矩阵 / 日 24小时全景时间能量流。
 * 2. 日历图态 (Calendar Mode) ——【展示信息本身】：
 *    - 相同网格与结构，显示月份、日期、星期、整点时间与条数信息。
 * 3. 严格零 Emoji，外轴极简，信息仅在悬停时于最底线静默提示。
 */
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { lazy, memo, Suspense, useMemo, useState } from "react";
import { getHourlyActivity, getMemoStats, listMemos } from "@/api";
import { LazyErrorBoundary } from "@/components/lazy-error-boundary";
import {
  SEGMENT_ACTIVE_CLASS,
  SEGMENT_CLASS,
  SEGMENT_TRACK_CLASS,
} from "@/components/nav-item-styles";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import {
  addMonths,
  buildWeekGrid,
  dayFilterQuery,
  formatMonthTitle,
  monthOf,
  nextDay,
  prevDay,
  todayKey,
  type WeekStart,
} from "@/lib/calendar-date";
import { queryKeys } from "@/lib/query-keys";
import {
  ACTIVITY_WINDOW_DAYS,
  buildActivityCountMap,
  monthRangeOf,
  parseDayKey,
  shiftDayKey,
  sumActivityCountsForDays,
  weekRangeOf,
  yearOf,
} from "@/lib/time-horizon";
import { cn } from "@/lib/utils";
import { MonthHorizonPureView } from "./time-horizon/month-horizon-view";
import type {
  DisplayMode,
  FlareMoTimeHorizonProps,
  TimeHorizonTab,
} from "./time-horizon/shared";

// Default tab is "month"; defer Year/Week/Day views until the user switches
// tabs so 24-hour energy stream and 365-day cluster code stay off `/` first load.
const YearHorizonPureView = lazy(() =>
  import("./time-horizon/year-horizon-view").then((module) => ({
    default: module.YearHorizonPureView,
  })),
);
const WeekHorizonPureView = lazy(() =>
  import("./time-horizon/week-horizon-view").then((module) => ({
    default: module.WeekHorizonPureView,
  })),
);
const DayHorizonPureView = lazy(() =>
  import("./time-horizon/day-horizon-view").then((module) => ({
    default: module.DayHorizonPureView,
  })),
);

export type {
  DisplayMode,
  FlareMoTimeHorizonProps,
  TimeHorizonTab,
} from "./time-horizon/shared";

function ScopedActivityFallback({
  count,
  period,
}: {
  count: number;
  period: string;
}) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-[190px] flex-col items-center justify-center gap-2 px-4 py-5 text-center">
      <p className="max-w-[15rem] text-sm leading-relaxed text-tone-ink-muted">
        {t("explorer.hourlyScopeFallback", { count, period })}
      </p>
    </div>
  );
}

function HorizonQueryError({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-[190px] flex-col items-center justify-center gap-2 px-4 py-5 text-center">
      <p className="text-sm text-tone-ink-muted">
        {t("list.errorDescription")}
      </p>
      <Button onClick={onRetry} size="sm" type="button" variant="outline">
        {t("common.retry")}
      </Button>
    </div>
  );
}

// ============================================================================
// Root Component
// ============================================================================
export const FlareMoTimeHorizon = memo(function FlareMoTimeHorizon({
  stats,
  streak: _streak,
  timeZone,
  space,
  onDaySelect,
  onNavigate,
  hoveredDate,
  onHoverDate,
  className,
}: FlareMoTimeHorizonProps) {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const today = useMemo(() => todayKey(), []);

  const [tab, setTab] = useState<TimeHorizonTab>("month");
  const displayMode: DisplayMode = "calendar";
  const [selectedDay, setSelectedDay] = useState<string>(today);
  const [currentMonthKey, setCurrentMonthKey] = useState<string>(
    monthOf(today),
  );
  const [currentWeekBase, setCurrentWeekBase] = useState<string>(today);
  const [currentYear, setCurrentYear] = useState<number>(yearOf(today));
  const [hoveredTip, setHoveredTip] = useState<string | null>(null);
  const normalizedSpace = space ?? "all";
  // The hourly endpoint and its counters are author-scoped. The month grid
  // already falls back to the scoped daily stats when a space partition is
  // active; day/week must do the same, or they would silently show another
  // corpus.
  const hourlyAvailable = normalizedSpace === "all";

  const weekStart: WeekStart = locale.startsWith("en") ? "sunday" : "monday";
  const tz = useMemo(() => new Date().getTimezoneOffset(), []);

  // Map daily counts
  const notesCountMap = useMemo(
    () => buildActivityCountMap(stats.activity),
    [stats.activity],
  );

  // The shared stats query is anchored to today, so a historical year would
  // inherit a trailing-366-days slice that covers at most its tail and render
  // the rest as zeroes (issue #144). The year view asks for the navigated
  // year's own window (until Dec 31); the counter read behind it scales with
  // active hours in the range, not memo count, so 2019 costs no more than
  // today.
  // While loading, only the current year may borrow the shared trailing array:
  // for a historical year that array is anchored to today and would show the
  // tail ~3 months with real data and the rest as zeroes — a misleading
  // partial picture. Historical years render uniform "no records" colour
  // instead, which is at least honest while the request resolves.
  const yearStatsQuery = useQuery({
    queryKey: queryKeys.memoStatsYear.forYear(space, timeZone, currentYear),
    queryFn: ({ signal }) =>
      getMemoStats(
        timeZone,
        space,
        ACTIVITY_WINDOW_DAYS,
        `${currentYear}-12-31`,
        signal,
      ),
    enabled: tab === "year",
    staleTime: 60_000,
    retry: false,
  });
  const yearActivity =
    tab === "year"
      ? (yearStatsQuery.data?.activity ??
        (currentYear === yearOf(today) ? stats.activity : []))
      : stats.activity;

  // Hourly query for Day view (24 hours)
  const dayHourlyQuery = useQuery({
    queryKey: queryKeys.statsHourly.day(selectedDay, tz, normalizedSpace),
    queryFn: ({ signal }) =>
      getHourlyActivity({ date: selectedDay }, tz, signal),
    staleTime: 60_000,
    enabled: tab === "day" && hourlyAvailable,
  });

  // Memo query for Day view 15-minute fine-grained resolution (24 hours x 4 slots = 96 micro-slits)
  const dayMemosQuery = useQuery({
    queryKey: queryKeys.memosDaySlots.forDay(selectedDay, normalizedSpace),
    queryFn: ({ signal }) =>
      listMemos(
        {
          q: dayFilterQuery(selectedDay),
          page_size: 100,
          space: normalizedSpace,
        },
        signal,
      ),
    staleTime: 30_000,
    enabled: tab === "day" && hourlyAvailable,
  });

  // Month range calculations for hourly query (1st to last of current month)
  const { from: monthFrom, to: monthTo } = monthRangeOf(currentMonthKey);

  const monthHourlyQuery = useQuery({
    queryKey: queryKeys.statsHourly.month(
      monthFrom,
      monthTo,
      tz,
      normalizedSpace,
    ),
    queryFn: ({ signal }) =>
      getHourlyActivity({ from: monthFrom, to: monthTo }, tz, signal),
    staleTime: 60_000,
    enabled: tab === "month" && hourlyAvailable,
  });

  // Week range calculations (7 days x 24 hours)
  const weekDays = useMemo(
    () => buildWeekGrid(currentWeekBase, weekStart),
    [currentWeekBase, weekStart],
  );
  const { from: weekFrom, to: weekTo } = weekRangeOf(weekDays, today);
  const scopedRangeCount = useMemo(() => {
    if (tab === "week") {
      return sumActivityCountsForDays(
        notesCountMap,
        weekDays.map((day) => day.key),
      );
    }
    if (tab === "day") {
      return sumActivityCountsForDays(notesCountMap, [selectedDay]);
    }
    return 0;
  }, [tab, notesCountMap, weekDays, selectedDay]);

  const weekHourlyQuery = useQuery({
    queryKey: queryKeys.statsHourly.week(weekFrom, weekTo, tz, normalizedSpace),
    queryFn: ({ signal }) =>
      getHourlyActivity({ from: weekFrom, to: weekTo }, tz, signal),
    staleTime: 60_000,
    enabled: tab === "week" && hourlyAvailable,
  });

  const handleSelectDay = (day: string) => {
    setSelectedDay(day);
    onDaySelect?.(day);
  };

  /** Drill-down: Year -> Month */
  const drillToMonth = (monthKey: string) => {
    setCurrentMonthKey(monthKey);
    setTab("month");
  };

  /** Drill-down: Month -> Week */
  const drillToWeek = (day: string) => {
    handleSelectDay(day);
    setCurrentWeekBase(day);
    setTab("week");
  };

  /** Drill-down: Week -> Day */
  const drillToDay = (day: string) => {
    handleSelectDay(day);
    setTab("day");
  };

  /** Jump to Timeline search for this day */
  const jumpToTimeline = (day: string) => {
    handleSelectDay(day);
    void navigate({
      to: "/",
      search: (current) => ({
        compose: current.compose,
        q: dayFilterQuery(day),
        space: current.space,
        tag: undefined,
        untagged: undefined,
        view: "all",
      }),
    });
    onNavigate?.();
  };

  // ── Range Title ────────────────────────────────────────────────────────────
  const rangeTitle = useMemo(() => {
    if (tab === "year") return t("explorer.yearTitle", { year: currentYear });
    if (tab === "month") return formatMonthTitle(currentMonthKey, locale);
    if (tab === "week") {
      const first = weekDays[0];
      const last = weekDays[6];
      if (!first || !last) return "";
      const fmt = new Intl.DateTimeFormat(locale, {
        month: "numeric",
        day: "numeric",
      });
      return `${fmt.format(parseDayKey(first.key))} – ${fmt.format(parseDayKey(last.key))}`;
    }
    // day
    const d = parseDayKey(selectedDay);
    const fmt = new Intl.DateTimeFormat(locale, {
      month: "numeric",
      day: "numeric",
      weekday: "short",
    });
    return fmt.format(d);
  }, [tab, currentYear, currentMonthKey, weekDays, selectedDay, locale, t]);

  // ── Navigation ─────────────────────────────────────────────────────────────
  const handlePrev = () => {
    if (tab === "year") setCurrentYear((y) => y - 1);
    else if (tab === "month") setCurrentMonthKey((m) => addMonths(-1, m));
    else if (tab === "week") setCurrentWeekBase((b) => shiftDayKey(b, -7));
    else setSelectedDay((d) => prevDay(d));
  };

  const handleNext = () => {
    if (tab === "year") setCurrentYear((y) => y + 1);
    else if (tab === "month") setCurrentMonthKey((m) => addMonths(1, m));
    else if (tab === "week") setCurrentWeekBase((b) => shiftDayKey(b, 7));
    else setSelectedDay((d) => nextDay(d));
  };

  const isAwayFromToday = useMemo(() => {
    if (tab === "day") return selectedDay !== today;
    if (tab === "month") return currentMonthKey !== monthOf(today);
    if (tab === "week") return !weekDays.some((d) => d.key === today);
    if (tab === "year") return currentYear !== yearOf(today);
    return false;
  }, [tab, selectedDay, today, currentMonthKey, weekDays, currentYear]);

  const handleJumpToday = () => {
    setSelectedDay(today);
    setCurrentMonthKey(monthOf(today));
    setCurrentWeekBase(today);
    setCurrentYear(yearOf(today));
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {/* ── Top Bar: 4 Tabs + Quick Today Jump ────────────────────────────── */}
      <div className="flex items-center justify-between px-0.5">
        {/* Toggle buttons, not a tablist: the four options own no `tabpanel` —
            they swap which calendar body renders — so `role="tab"` promised a
            panel association that did not exist. `aria-pressed` says the same
            thing on a real button without inventing the relationship. */}
        <div className={SEGMENT_TRACK_CLASS}>
          {(
            [
              ["year", t("explorer.tab.year")],
              ["month", t("explorer.tab.month")],
              ["week", t("explorer.tab.week")],
              ["day", t("explorer.tab.day")],
            ] as const
          ).map(([id, label]) => (
            <button
              aria-label={`${t("explorer.timeViewLabel")}: ${label}`}
              aria-pressed={tab === id}
              className={cn(
                SEGMENT_CLASS,
                "min-w-[34px] justify-center",
                tab === id && SEGMENT_ACTIVE_CLASS,
              )}
              key={id}
              type="button"
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Quick Return to Today when navigated away */}
        {isAwayFromToday ? (
          <Button
            aria-label={t("explorer.backToToday")}
            className="relative [@media(any-pointer:coarse)]:after:absolute [@media(any-pointer:coarse)]:after:-inset-2.5"
            onClick={handleJumpToday}
            size="xs"
            type="button"
            variant="outline"
          >
            {t("explorer.today")}
          </Button>
        ) : null}
      </div>

      {/* ── Range Navigator ────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-1">
        <Button
          aria-label={t("explorer.previousPeriod")}
          className="relative text-tone-ink-muted rtl:rotate-180 [@media(any-pointer:coarse)]:after:absolute [@media(any-pointer:coarse)]:after:-inset-2.5"
          onClick={handlePrev}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          <ChevronLeftIcon />
        </Button>
        {/* Hovering a day or month replaces the title with its detail, so the
            card needs no reserved tip row underneath. */}
        <span
          className={cn(
            "tone-tabular min-w-0 truncate px-1 text-center text-xs",
            hoveredTip
              ? "font-normal text-tone-ink-muted"
              : "font-semibold text-tone-ink",
          )}
        >
          {hoveredTip ?? rangeTitle}
        </span>
        <Button
          aria-label={t("explorer.nextPeriod")}
          className="relative text-tone-ink-muted rtl:rotate-180 [@media(any-pointer:coarse)]:after:absolute [@media(any-pointer:coarse)]:after:-inset-2.5"
          onClick={handleNext}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          <ChevronRightIcon />
        </Button>
      </div>

      {/* ── Unified Canvas Container ──────────────────────────────────────── */}
      <div
        className="tone-surface relative flex min-h-[210px] flex-col overflow-hidden rounded-[var(--tone-radius-lg)] border border-tone-border bg-tone-card p-2 shadow-[var(--tone-shadow-xs)]"
        data-testid="activity-heatmap"
      >
        <div className="w-full">
          {/* YEAR VIEW: 365 Days across 12 Month Dot Clusters */}
          {tab === "year" &&
            (yearStatsQuery.isError ? (
              <HorizonQueryError
                onRetry={() => void yearStatsQuery.refetch()}
              />
            ) : (
              <LazyErrorBoundary
                key={tab}
                renderFallback={(retry) => (
                  <HorizonQueryError onRetry={retry} />
                )}
              >
                <Suspense fallback={<div className="min-h-[190px]" />}>
                  <YearHorizonPureView
                    activity={yearActivity}
                    displayMode={displayMode}
                    today={today}
                    weekStart={weekStart}
                    year={currentYear}
                    onDrillToMonth={drillToMonth}
                    onHoverTip={setHoveredTip}
                  />
                </Suspense>
              </LazyErrorBoundary>
            ))}

          {/* MONTH VIEW: 7 Columns x 5~6 Rows of Solid Cohesive Heatmap Tiles */}
          {tab === "month" &&
            (hourlyAvailable && monthHourlyQuery.isError ? (
              <HorizonQueryError
                onRetry={() => void monthHourlyQuery.refetch()}
              />
            ) : (
              <MonthHorizonPureView
                displayMode={displayMode}
                hourlyData={
                  hourlyAvailable ? (monthHourlyQuery.data?.hours ?? []) : []
                }
                hoveredDate={hoveredDate}
                isLoading={hourlyAvailable && monthHourlyQuery.isLoading}
                locale={locale}
                monthKey={currentMonthKey}
                notesCountMap={notesCountMap}
                preferHourlyHeat={hourlyAvailable}
                selectedDay={selectedDay}
                today={today}
                weekStart={weekStart}
                onDrillToWeek={drillToWeek}
                onHoverDate={onHoverDate}
                onHoverTip={setHoveredTip}
              />
            ))}

          {/* Scoped spaces have no hourly endpoint partition: show the
              scoped daily total rather than the author-scoped hourly grid. */}
          {(tab === "week" || tab === "day") && !hourlyAvailable && (
            <ScopedActivityFallback
              count={scopedRangeCount}
              period={t(
                tab === "week" ? "explorer.tab.week" : "explorer.tab.day",
              )}
            />
          )}

          {/* WEEK VIEW: 7 Days x 24 Hours Micro-Stream (168 Squares) */}
          {tab === "week" &&
            hourlyAvailable &&
            (weekHourlyQuery.isError ? (
              <HorizonQueryError
                onRetry={() => void weekHourlyQuery.refetch()}
              />
            ) : (
              <LazyErrorBoundary
                key={tab}
                renderFallback={(retry) => (
                  <HorizonQueryError onRetry={retry} />
                )}
              >
                <Suspense fallback={<div className="min-h-[190px]" />}>
                  <WeekHorizonPureView
                    days={weekDays}
                    displayMode={displayMode}
                    hourlyData={weekHourlyQuery.data?.hours ?? []}
                    isLoading={weekHourlyQuery.isLoading}
                    selectedDay={selectedDay}
                    today={today}
                    onDrillToDay={drillToDay}
                    onHoverTip={setHoveredTip}
                  />
                </Suspense>
              </LazyErrorBoundary>
            ))}

          {/* DAY VIEW: 24-Hour Panoramic Energy Spectrum (Time Stream) */}
          {tab === "day" &&
            hourlyAvailable &&
            (dayHourlyQuery.isError || dayMemosQuery.isError ? (
              <HorizonQueryError
                onRetry={() => {
                  if (dayHourlyQuery.isError) void dayHourlyQuery.refetch();
                  if (dayMemosQuery.isError) void dayMemosQuery.refetch();
                }}
              />
            ) : (
              <LazyErrorBoundary
                key={tab}
                renderFallback={(retry) => (
                  <HorizonQueryError onRetry={retry} />
                )}
              >
                <Suspense fallback={<div className="min-h-[190px]" />}>
                  <DayHorizonPureView
                    displayMode={displayMode}
                    hourlyData={dayHourlyQuery.data?.hours ?? []}
                    isLoading={
                      dayHourlyQuery.isLoading || dayMemosQuery.isLoading
                    }
                    memos={dayMemosQuery.data?.memos ?? []}
                    selectedDay={selectedDay}
                    today={today}
                    onHoverTip={setHoveredTip}
                    onJumpToTimeline={jumpToTimeline}
                  />
                </Suspense>
              </LazyErrorBoundary>
            ))}
        </div>
      </div>
    </div>
  );
});
