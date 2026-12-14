// ============================================================================
// 1. Year Horizon View (365 Micro-Dots, Clean Division of Labor)
// ============================================================================
import { useMemo } from "react";
import type { MemoStatsResponse } from "@/api";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { heatmapColor } from "@/lib/activity";
import type { WeekStart } from "@/lib/calendar-date";
import { buildActivityCountMap } from "@/lib/time-horizon";
import { cn } from "@/lib/utils";
import type { DisplayMode } from "./shared";

export function YearHorizonPureView({
  year,
  today,
  weekStart,
  activity,
  displayMode,
  onDrillToMonth,
  onHoverTip,
}: {
  year: number;
  today: string;
  weekStart: WeekStart;
  activity: MemoStatsResponse["activity"];
  displayMode: DisplayMode;
  onDrillToMonth: (monthKey: string) => void;
  onHoverTip: (tip: string | null) => void;
}) {
  const { locale, t } = useI18n();
  // Month names come from Intl rather than a translated table, so every locale
  // (and every future one) is correct without a catalog entry per month.
  const monthShort = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "short" }),
    [locale],
  );
  const countMap = useMemo(() => buildActivityCountMap(activity), [activity]);

  // Build 12 calendar arrays for each month
  const monthGrids = useMemo(() => {
    return Array.from({ length: 12 }, (_, m) => {
      const monthKey = `${year}-${String(m + 1).padStart(2, "0")}`;
      const daysCount = new Date(year, m + 1, 0).getDate();
      const firstDow = new Date(year, m, 1).getDay(); // 0 is Sunday
      const lead = weekStart === "monday" ? (firstDow + 6) % 7 : firstDow;

      let monthTotal = 0;
      let monthActiveDays = 0;

      const cells: Array<{
        key: string;
        day?: number;
        count?: number;
        isPad?: boolean;
      }> = [];
      // Leading padding
      for (let p = 0; p < lead; p++) {
        cells.push({ key: `pad-${m}-${p}`, isPad: true });
      }
      // Real days
      for (let d = 1; d <= daysCount; d++) {
        const key = `${monthKey}-${String(d).padStart(2, "0")}`;
        const c = countMap.get(key) ?? 0;
        monthTotal += c;
        if (c > 0) monthActiveDays++;
        cells.push({ key, day: d, count: c, isPad: false });
      }

      return {
        monthIndex: m,
        monthKey,
        label: monthShort.format(new Date(year, m, 1)),
        total: monthTotal,
        activeDays: monthActiveDays,
        cells,
      };
    });
  }, [year, weekStart, countMap, monthShort]);

  return (
    <div className="grid grid-cols-3 gap-x-2.5 gap-y-2 py-0.5">
      {monthGrids.map((m) => {
        const isCurrentMonth = today.startsWith(m.monthKey);

        return (
          <Button
            variant="ghost"
            className={cn(
              "group relative h-auto w-full flex-col items-stretch justify-start gap-0 rounded-[var(--tone-radius-md)] border p-1.5 text-start whitespace-normal",
              displayMode === "heatmap"
                ? cn(
                    "border-transparent bg-tone-subtle/65 hover:border-tone-accent-border hover:bg-tone-hover",
                    isCurrentMonth &&
                      "border-tone-accent-border bg-tone-accent-soft hover:bg-tone-accent-soft",
                  )
                : cn(
                    "border-transparent bg-tone-subtle hover:border-tone-accent-border hover:bg-tone-hover",
                    isCurrentMonth &&
                      "border-tone-accent-border bg-tone-accent-soft hover:bg-tone-accent-soft",
                  ),
            )}
            key={m.monthKey}
            type="button"
            onClick={() => onDrillToMonth(m.monthKey)}
            onMouseEnter={() =>
              onHoverTip(
                t("explorer.yearMonthSummary", {
                  year,
                  month: m.label,
                  count: m.total,
                  days: m.activeDays,
                }),
              )
            }
            onMouseLeave={() => onHoverTip(null)}
          >
            {/* Top axis: ONLY in Calendar mode! In Heatmap mode, strictly NO TEXT! */}
            {displayMode === "calendar" ? (
              <div className="mb-1 flex items-center justify-between gap-1">
                <span className="truncate text-xs font-medium text-tone-ink-secondary">
                  {m.label}
                </span>
                {m.total > 0 && (
                  <span className="tone-tabular shrink-0 font-sans text-xs text-tone-accent-ink">
                    {m.total}
                  </span>
                )}
              </div>
            ) : null}

            {/* 7 Columns Micro-Dots Matrix (~30 Dots per Month) */}
            <div className="grid grid-cols-7 gap-[2px]">
              {m.cells.map((cell) => {
                if (cell.isPad) {
                  return <div className="size-[5.5px]" key={cell.key} />;
                }
                const isDayToday = cell.key === today;
                const count = cell.count ?? 0;

                return (
                  <div
                    className={cn(
                      "size-[5.5px] rounded-[1px] transition-colors",
                      heatmapColor(count),
                      isDayToday && "z-10 scale-125 ring-1 ring-tone-accent",
                      "group-hover:opacity-95",
                    )}
                    key={cell.key}
                  />
                );
              })}
            </div>
          </Button>
        );
      })}
    </div>
  );
}
