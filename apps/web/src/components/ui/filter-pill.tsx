import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type FilterPillProps = {
  active: boolean;
  label: ReactNode;
  count?: number | string;
  icon?: ReactNode;
  highlight?: boolean;
  onClick: () => void;
  className?: string;
  /** Sub pills have a subtle border in inactive state to differentiate secondary hierarchy while maintaining exact height/radius */
  variant?: "primary" | "sub";
};

/**
 * Unified pill button for filtering lists and switching category/project views.
 * Ensures consistent h-7 height, rounded-full radius, typography, and vertical alignment across all screens.
 */
export function FilterPill({
  active,
  label,
  count,
  icon,
  highlight,
  onClick,
  className,
  variant = "primary",
}: FilterPillProps) {
  return (
    <button
      aria-pressed={active}
      data-slot="filter-pill"
      type="button"
      onClick={onClick}
      className={cn(
        "tone-pill tone-focus inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--tone-radius-pill)] border px-3 text-xs font-medium select-none",
        active
          ? "border-tone-primary bg-tone-primary text-tone-primary-fg"
          : variant === "sub"
            ? "border-dashed border-tone-border bg-transparent text-tone-ink-secondary hover:border-tone-border-strong hover:text-tone-ink"
            : "border-tone-border bg-tone-surface text-tone-ink-secondary hover:border-tone-border-strong hover:text-tone-ink",
        highlight && !active && "text-tone-accent-ink",
        className,
      )}
    >
      {icon}
      <span className="truncate max-w-[160px]">{label}</span>
      {count !== undefined && (
        <span
          className={cn(
            "font-sans text-xs tone-tabular",
            active ? "text-tone-primary-fg" : "text-tone-ink-muted",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}
