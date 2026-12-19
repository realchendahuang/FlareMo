import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { heatmapColor } from "@/lib/activity";
import { buildWeekSlotCountMap } from "@/lib/time-horizon";
import { cn } from "@/lib/utils";
import { type DisplayMode, parseDayKey } from "./shared";

export function WeekHorizonPureView({
  days,
  hourlyData,
  isLoading,
  today,
  selectedDay,
  displayMode,
  onDrillToDay,
  onHoverTip,
}: {
  days: Array<{ key: string }>;
  hourlyData: Array<{ date: string; hour: number; count: number }>;
  isLoading: boolean;
  today: string;
  selectedDay: string;
  displayMode: DisplayMode;
  onDrillToDay: (day: string) => void;
  onHoverTip: (tip: string | null) => void;
}) {
  const { locale, t } = useI18n();
  const countMap = useMemo(
    () => buildWeekSlotCountMap(hourlyData),
    [hourlyData],
  );

  const hours = useMemo(() => Array.from({ length: 24 }, (_, i) => i), []);
  // Narrow weekday from Intl, not a hardcoded character table: zh renders
  // 日/一/二…, en S/M/T…, and every other locale gets its own shape.
  const weekdayNarrow = useMemo(
    () => new Intl.DateTimeFormat(locale, { weekday: "narrow" }),
    [locale],
  );

  const dayTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const d of days) {
      let sum = 0;
      for (const h of hours) {
        sum += countMap.get(`${d.key}_${h}`) ?? 0;
      }
      totals.set(d.key, sum);
    }
    return totals;
  }, [days, hours, countMap]);

  return (
    <div className="flex flex-col gap-1.5">
      {/* 7 Column Headers on the Top Axis */}
      <div className="flex items-center gap-1">
        {/* Left spacer matching Y axis */}
        <div className="w-5 shrink-0" />

        <div className="grid flex-1 grid-cols-7 gap-1">
          {days.map((d) => {
            const dateObj = parseDayKey(d.key);
            const isToday = d.key === today;
            const isSelected = d.key === selectedDay;
            const weekdayStr = weekdayNarrow.format(dateObj);
            const dayTotal = dayTotals.get(d.key) ?? 0;
            const dayTip = `${d.key} · ${t("explorer.notesCount", { count: dayTotal })}`;

            return (
              <Button
                aria-label={dayTip}
                variant="ghost"
                className={cn(
                  "relative h-auto flex-col gap-0.5 rounded-[var(--tone-radius-md)] border-0 px-0.5 py-1 hover:bg-tone-hover",
                  isSelected && "ring-[1.5px] ring-tone-ink/75",
                  isToday && "font-semibold",
                )}
                key={d.key}
                type="button"
                onClick={() => onDrillToDay(d.key)}
                onFocus={() => onHoverTip(dayTip)}
                onBlur={() => onHoverTip(null)}
                onMouseEnter={() => onHoverTip(dayTip)}
                onMouseLeave={() => onHoverTip(null)}
              >
                {displayMode === "calendar" ? (
                  <>
                    <span
                      className={cn(
                        "text-xs leading-none font-medium",
                        isSelected || isToday
                          ? "font-semibold text-tone-ink"
                          : "text-tone-ink-muted",
                      )}
                    >
                      {weekdayStr}
                    </span>
                    <span
                      className={cn(
                        "tone-tabular text-xs leading-tight",
                        isToday || isSelected
                          ? "font-semibold text-tone-ink"
                          : "font-medium text-tone-ink",
                      )}
                    >
                      {dateObj.getDate()}
                    </span>
                    {isToday && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-[2px] left-1/2 size-[3px] -translate-x-1/2 rounded-full bg-tone-accent"
                      />
                    )}
                  </>
                ) : (
                  <span
                    className={cn(
                      "tone-tabular font-sans text-xs font-medium",
                      isSelected || isToday
                        ? "font-semibold text-tone-ink"
                        : "text-tone-ink-muted",
                    )}
                  >
                    {weekdayStr}
                  </span>
                )}
              </Button>
            );
          })}
        </div>
      </div>

      {/* 7 Columns x 24 Rows Grid (168 non-focusable visual micro-blocks) */}
      <div className="flex gap-1">
        {/* Left Y-axis hour scale indicators (00, 06, 12, 18, 23) */}
        <div className="tone-tabular flex w-5 shrink-0 flex-col justify-between py-0.5 font-sans text-xs leading-none font-medium text-tone-ink-muted select-none">
          <span>00</span>
          <span>06</span>
          <span>12</span>
          <span>18</span>
          <span>23</span>
        </div>

        {/* 7 Columns: 24 micro-blocks each */}
        <div className="grid flex-1 grid-cols-7 gap-1">
          {days.map((d) => (
            <div
              aria-hidden="true"
              className="flex cursor-pointer flex-col gap-[2px]"
              key={`col-${d.key}`}
              onClick={() => onDrillToDay(d.key)}
            >
              {hours.map((h) => {
                const count = countMap.get(`${d.key}_${h}`) ?? 0;
                const tip = `${d.key} ${String(h).padStart(2, "0")}:00 · ${t("explorer.notesCount", { count })}`;
                return (
                  <div
                    className={cn(
                      "h-[7px] w-full rounded-[1.5px] transition-colors",
                      heatmapColor(count),
                      count > 0 && "hover:brightness-110",
                      count <= 0 && "hover:bg-tone-hover",
                      isLoading && "opacity-50",
                    )}
                    key={`${d.key}_${h}`}
                    onMouseEnter={() => onHoverTip(tip)}
                    onMouseLeave={() => onHoverTip(null)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
