import { SearchIcon, XIcon } from "lucide-react";
import { IS_APPLE } from "@/components/composer/format-actions";
import { HEADER_SEARCH_FIELD_CLASS } from "@/components/search-field-styles";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

/**
 * The one way into search, everywhere: a field-shaped button on wide
 * screens, an icon button on narrow ones. Both open the same palette; an
 * applied query shows in the field (with its own clear control) and as a
 * dot on the icon, so the timeline never looks unfiltered while it is.
 *
 * Kept in its own lightweight module so `WorkspaceHeader` never pulls the
 * full `SpotlightSearch` palette into the initial `/` bundle.
 */
export function SpotlightSearchTrigger({
  onClick,
  activeQuery,
  onClear,
  className,
  compact = false,
}: {
  onClick: () => void;
  activeQuery?: string;
  onClear?: () => void;
  className?: string;
  /** Icon-only trigger for the mobile top bar. */
  compact?: boolean;
}) {
  const { t } = useI18n();

  if (compact) {
    return (
      <Button
        aria-label={t("search.triggerPlaceholder")}
        className={cn("relative text-tone-ink-muted", className)}
        size="icon"
        title={t("search.triggerPlaceholder")}
        type="button"
        variant="ghost"
        onClick={onClick}
      >
        <SearchIcon className="size-[18px]" />
        {activeQuery ? (
          <span
            aria-hidden="true"
            className="absolute top-1.5 end-1.5 size-1.5 rounded-[var(--tone-radius-pill)] bg-tone-accent ring-2 ring-tone-bg"
          />
        ) : null}
      </Button>
    );
  }

  return (
    <div
      className={cn(
        HEADER_SEARCH_FIELD_CLASS,
        "w-[220px] sm:w-[260px]",
        className,
      )}
    >
      <button
        aria-label={t("search.triggerPlaceholder")}
        className="tone-trigger tone-focus flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[var(--tone-radius-md)] ps-2.5 pe-2 text-start"
        type="button"
        onClick={onClick}
      >
        <SearchIcon className="size-3.5 shrink-0 text-tone-ink-muted transition-colors group-hover:text-tone-ink" />
        {activeQuery ? (
          <span className="min-w-0 truncate font-medium text-tone-ink">
            {activeQuery}
          </span>
        ) : (
          <span className="min-w-0 truncate text-tone-ink-muted">
            {t("search.triggerPlaceholder")}
          </span>
        )}
      </button>
      {activeQuery && onClear ? (
        <button
          aria-label={t("search.clear")}
          className="tone-icon-btn tone-focus relative me-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[var(--tone-radius-sm)] text-tone-ink-muted motion-safe:transition-colors hover:bg-tone-hover hover:text-tone-ink [@media(any-pointer:coarse)]:after:absolute [@media(any-pointer:coarse)]:after:-inset-2.5"
          title={t("search.clear")}
          type="button"
          onClick={onClear}
        >
          <XIcon className="size-3.5" />
        </button>
      ) : (
        <Kbd className="pointer-events-none me-1.5 hidden sm:inline-flex">
          {IS_APPLE ? "⌘K" : "Ctrl K"}
        </Kbd>
      )}
    </div>
  );
}
