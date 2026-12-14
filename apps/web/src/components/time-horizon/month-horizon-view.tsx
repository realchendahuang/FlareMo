// ============================================================================
// 2. Month Horizon View (Seamless Full-Tile Calendar Heatmap Carpet)
// ============================================================================
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import {
  buildMonthGrid,
  type WeekStart,
  weekdayHeaders,
} from "@/lib/calendar-date";
import { buildDayQuadrants } from "@/lib/time-horizon";
import { cn } from "@/lib/utils";
import type { DisplayMode } from "./shared";

export type HourlyActivityRow = {
  date: string;
  hour: number;
  count: number;
};

/**
 * Sum month-scoped hourly rows into per-local-day totals.
 *
 * `getHourlyActivity` returns every hour of every day in the requested range
 * (zero hours included), so summing by `date` yields the day total the heat
 * grid needs without a second request. Exported so the aggregation can be
 * unit-tested without rendering the view.
 */
export function aggregateHourlyDailyTotals(
  hours: readonly HourlyActivityRow[] | undefined,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of hours ?? []) {
    totals.set(row.date, (totals.get(row.date) ?? 0) + row.count);
  }
  return totals;
}

export function MonthHorizonPureView({
  monthKey,
  today,
  selectedDay,
  locale,
  weekStart,
  notesCountMap,
  preferHourlyHeat,
  hourlyData,
  isLoading: _isLoading,
  displayMode,
  hoveredDate,
  onDrillToWeek,
  onDrillToDay,
  onHoverDate,
  onHoverTip,
}: {
  monthKey: string;
  today: string;
  selectedDay: string;
  locale: string;
  weekStart: WeekStart;
  notesCountMap: Map<string, number>;
  /**
   * Whether the hourly aggregation may drive the heat colors. False while a
   * space partition is active, because the hourly endpoint is author-scoped
   * and has no team partition to mirror the space-filtered stats.
   */
  preferHourlyHeat: boolean;
  hourlyData?: Array<{ date: string; hour: number; count: number }>;
  isLoading?: boolean;
  displayMode: DisplayMode;
  hoveredDate?: string | null;
  onDrillToWeek?: (day: string) => void;
  onDrillToDay?: (day: string) => void;
  onHoverDate?: (day: string | null) => void;
  onHoverTip: (tip: string | null) => void;
}) {
  const { t } = useI18n();
  const grid = useMemo(
    () => buildMonthGrid(monthKey, weekStart, true),
    [monthKey, weekStart],
  );
  const headers = weekdayHeaders(weekStart, locale, "narrow");

  // Map daily quadrants (night, morning, afternoon, evening) for the hover stacked-stripes preview
  const dayQuadrants = useMemo(
    () => buildDayQuadrants(hourlyData ?? []),
    [hourlyData],
  );

  // Aggregate daily totals from the month-scoped hourly query. This is the
  // primary source because it's anchored to the exact month from/to via
  // monthHourlyQuery, so historical months outside the shared stats' trailing
  // 366-day window (which is anchored to "today" for streak/tags) still render
  // correct heat colors. Fall back to notesCountMap only while the month
  // query is still in flight.
  const hourlyDailyTotals = useMemo(
    () => aggregateHourlyDailyTotals(hourlyData),
    [hourlyData],
  );

  return (
    <div className="flex flex-col gap-1.5">
      {/* 7 Weekday Headers: Clear orientation for the 7 columns */}
      <div className="grid grid-cols-7 gap-1">
        {["col-0", "col-1", "col-2", "col-3", "col-4", "col-5", "col-6"].map(
          (colId, i) => (
            <div
              className={cn(
                "pb-0.5 text-center text-xs font-medium text-tone-ink-muted",
              )}
              key={colId}
            >
              {headers[i]}
            </div>
          ),
        )}
      </div>

      {/* Grid of Days: 7 Columns x 5~6 Rows of Solid, Cohesive Tiles */}
      <div className="grid grid-cols-7 gap-1">
        {grid.map((cell) => {
          if (!cell.inMonth) {
            return (
              <div
                aria-hidden="true"
                className="pointer-events-none mx-auto aspect-square w-full max-w-8"
                key={cell.key}
              />
            );
          }

          const totalCount = preferHourlyHeat
            ? (hourlyDailyTotals.get(cell.key) ??
              notesCountMap.get(cell.key) ??
              0)
            : (notesCountMap.get(cell.key) ?? 0);
          const isToday = cell.key === today;
          const isSelected = cell.key === selectedDay;
          const dayNum = Number(cell.key.slice(8));
          const [q0, q1, q2, q3] = dayQuadrants.get(cell.key) ?? [0, 0, 0, 0];

          // ── 100% 对齐年视图：统一采用相同的质感与深浅阶梯 ──
          // Ember 3 heat: the tint carries the activity, the figure stays
          // ink (red numerals on every busy day read as alarms). Only the
          // busiest step is solid, with its own foreground.
          const activityStyle =
            totalCount <= 0
              ? "text-tone-ink-secondary hover:bg-tone-hover"
              : totalCount === 1
                ? "bg-tone-accent/10 text-tone-ink hover:bg-tone-accent/16 dark:bg-tone-accent/14"
                : totalCount === 2
                  ? "bg-tone-accent/20 text-tone-ink hover:bg-tone-accent/26 dark:bg-tone-accent/24"
                  : totalCount <= 4
                    ? "bg-tone-accent/36 text-tone-ink hover:bg-tone-accent/42 dark:bg-tone-accent/40"
                    : "bg-tone-accent font-medium text-[var(--tone-ink-on-accent)] hover:bg-tone-accent-hover";
          return (
            <Button
              variant="ghost"
              className={cn(
                "group relative mx-auto aspect-square h-auto w-full max-w-8 rounded-[var(--tone-radius-sm)] border-0 p-0 select-none",
                activityStyle,
                // Selection is an ink ring (works over every heat level);
                // today is marked by weight + the dot below, not a box.
                isSelected && "z-10 ring-[1.5px] ring-tone-ink/75",
                isToday && "font-semibold",
                hoveredDate === cell.key &&
                  !isSelected &&
                  "ring-1 ring-tone-ink/25",
              )}
              key={cell.key}
              type="button"
              onClick={() => (onDrillToWeek ?? onDrillToDay)?.(cell.key)}
              onMouseEnter={() => {
                onHoverDate?.(cell.key);
                if (totalCount > 0) {
                  onHoverTip(
                    `${cell.key} · ${t("explorer.dayBreakdown", {
                      count: totalCount,
                      q0,
                      q1,
                      q2,
                      q3,
                    })}`,
                  );
                } else {
                  onHoverTip(`${cell.key} · ${t("explorer.noRecords")}`);
                }
              }}
              onMouseLeave={() => {
                onHoverDate?.(null);
                onHoverTip(null);
              }}
            >
              {/* Calendar Mode: 日期数字始终 100% 绝对水平垂直居中，不放任何跳动数字 */}
              {displayMode === "calendar" ? (
                <span
                  className={cn(
                    "tone-tabular text-xs leading-none transition-opacity group-hover:opacity-0",
                    totalCount > 0 ? "font-semibold" : "font-normal",
                    // Room for the today dot underneath, even in a 24px cell.
                    isToday && "-translate-y-[2px]",
                  )}
                >
                  {dayNum}
                </span>
              ) : null}

              {/* 今日专属指示微点（Today Micro-Dot, 绝不形成下划线错觉） */}
              {isToday && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute bottom-[2px] left-1/2 size-[3px] -translate-x-1/2 rounded-full transition-colors",
                    totalCount >= 5
                      ? "bg-[var(--tone-ink-on-accent)]/85"
                      : "bg-tone-accent",
                  )}
                />
              )}

              {/* Hover Stacked Micro-Stripes: Previews the single vertical column of Day view! */}
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-center gap-[1.5px] rounded-[var(--tone-radius-sm)] bg-tone-surface p-1 opacity-0 ring-1 ring-tone-border transition-opacity group-hover:opacity-100">
                <div
                  className={cn(
                    "h-[2px] w-full rounded-[0.5px] transition-colors",
                    q0 > 0 ? "bg-tone-accent" : "bg-tone-ink-faint/20",
                  )}
                  title={t("explorer.periodNight")}
                />
                <div
                  className={cn(
                    "h-[2px] w-full rounded-[0.5px] transition-colors",
                    q1 > 0 ? "bg-tone-accent" : "bg-tone-ink-faint/20",
                  )}
                  title={t("explorer.periodMorning")}
                />
                <div
                  className={cn(
                    "h-[2px] w-full rounded-[0.5px] transition-colors",
                    q2 > 0 ? "bg-tone-accent" : "bg-tone-ink-faint/20",
                  )}
                  title={t("explorer.periodAfternoon")}
                />
                <div
                  className={cn(
                    "h-[2px] w-full rounded-[0.5px] transition-colors",
                    q3 > 0 ? "bg-tone-accent" : "bg-tone-ink-faint/20",
                  )}
                  title={t("explorer.periodEvening")}
                />
              </div>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
