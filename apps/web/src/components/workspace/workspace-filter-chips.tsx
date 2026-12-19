import { CalendarIcon, XIcon } from "lucide-react";
import { InfoTip } from "@/components/info-tip";
import { useI18n } from "@/i18n";
import { formatDayTitle } from "@/lib/calendar-date";

/**
 * The active-filter chip row above the timeline: the global-search note, the
 * removable day filter, tag and untagged chips, and clear-all.
 */
export function WorkspaceFilterChips({
  activeTag,
  clearFilters,
  dayFilter,
  hasFilters,
  isSemanticSearch,
  query,
  setActiveTag,
  setQuery,
  setUntagged,
  untagged,
}: {
  activeTag?: string;
  clearFilters: () => void;
  dayFilter: string | null;
  hasFilters: boolean;
  isSemanticSearch: boolean;
  query: string;
  setActiveTag: (tag: string | undefined) => void;
  setQuery: (q: string) => void;
  setUntagged: (untagged: boolean) => void;
  untagged: boolean;
}) {
  const { locale, t } = useI18n();
  // Each chip clears itself; "clear all" only earns its place once two or
  // more filters are stacked.
  const stacked =
    [dayFilter, activeTag, untagged, query.trim() && !dayFilter].filter(Boolean)
      .length > 1;

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-tone-ink-muted">
      {query.trim() && !dayFilter && !isSemanticSearch && (
        <span className="flex h-7 items-center gap-1.5 rounded-[var(--tone-radius-sm)] bg-tone-subtle px-2 text-tone-ink-secondary">
          {t("search.globalScope")}
          <InfoTip text={t("search.syntaxHint")} />
        </span>
      )}
      {dayFilter && (
        <button
          aria-label={t("filter.clearDate")}
          className={CHIP_CLASS}
          type="button"
          onClick={() => setQuery("")}
        >
          <CalendarIcon aria-hidden="true" className="size-3 shrink-0" />
          {formatDayTitle(dayFilter, locale)}
          <XIcon aria-hidden="true" className="size-3.5" />
        </button>
      )}
      {activeTag && (
        <button
          aria-label={t("filter.clearTag", { tag: activeTag })}
          className={CHIP_CLASS}
          type="button"
          onClick={() => setActiveTag(undefined)}
        >
          #{activeTag}
          <XIcon aria-hidden="true" className="size-3.5" />
        </button>
      )}
      {untagged && (
        <button
          aria-label={t("filter.clearUntagged")}
          className={CHIP_CLASS}
          type="button"
          onClick={() => setUntagged(false)}
        >
          {t("explorer.untagged")}
          <XIcon aria-hidden="true" className="size-3.5" />
        </button>
      )}
      {hasFilters && stacked && (
        <button
          className="tone-focus relative h-7 rounded-[var(--tone-radius-sm)] px-2 text-tone-ink-muted motion-safe:transition-colors hover:bg-tone-hover hover:text-tone-ink [@media(any-pointer:coarse)]:after:absolute [@media(any-pointer:coarse)]:after:-inset-y-2 [@media(any-pointer:coarse)]:after:inset-x-0"
          type="button"
          onClick={clearFilters}
        >
          {t("common.clearFilters")}
        </button>
      )}
    </div>
  );
}

const CHIP_CLASS =
  "tone-chip tone-focus relative flex h-7 items-center gap-1 rounded-[var(--tone-radius-sm)] bg-tone-subtle ps-2 pe-1.5 text-tone-ink-secondary motion-safe:transition-colors hover:bg-tone-hover hover:text-tone-ink [&>svg:last-child]:text-tone-ink-muted [@media(any-pointer:coarse)]:after:absolute [@media(any-pointer:coarse)]:after:-inset-y-2 [@media(any-pointer:coarse)]:after:inset-x-0";
