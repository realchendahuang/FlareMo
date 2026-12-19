/*
 * Tone UI navigation row, shared by the main sidebar and in-page rails (the
 * to-do page's views and projects). Inactive rows are quiet secondary ink; the
 * active row is a raised surface chip with a hairline border and functional
 * accent icon (<= 1% accent budget).
 */
export const NAV_ITEM_CLASS =
  "tone-nav-item tone-focus flex h-8 items-center gap-2.5 rounded-[var(--tone-radius-md)] border border-transparent px-2.5 text-[13.5px] text-tone-ink-secondary motion-safe:transition-[background-color,color,box-shadow,border-color] motion-safe:duration-150 hover:bg-tone-hover hover:text-tone-ink [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-tone-ink-muted [&>svg]:transition-colors [@media(any-pointer:coarse)]:min-h-11";

export const NAV_ACTIVE_CLASS =
  "!bg-tone-surface !text-tone-ink font-medium shadow-[var(--tone-shadow-xs)] border-tone-border [&>svg]:!text-tone-accent-ink";

/** Trailing count on a navigation row: plain muted figures, no pill. */
export const NAV_COUNT_CLASS =
  "shrink-0 font-sans text-xs text-tone-ink-muted tone-tabular";

/*
 * Segmented switch in a page header (review's two modes, the to-do page's
 * date views): a subtle recessed track with the current segment raised.
 */
export const SEGMENT_TRACK_CLASS =
  "flex items-center gap-0.5 rounded-[var(--tone-radius-md)] bg-tone-subtle p-0.5";

export const SEGMENT_CLASS =
  "tone-tab tone-focus relative flex h-7 items-center gap-1.5 rounded-[var(--tone-radius-sm)] px-2.5 text-[13px] font-medium whitespace-nowrap text-tone-ink-secondary motion-safe:transition-[color,background-color,box-shadow] motion-safe:duration-150 hover:text-tone-ink [@media(any-pointer:coarse)]:after:absolute [@media(any-pointer:coarse)]:after:-inset-y-2 [@media(any-pointer:coarse)]:after:inset-x-0";

export const SEGMENT_ACTIVE_CLASS =
  "!bg-tone-surface !text-tone-ink shadow-[var(--tone-shadow-xs)]";
