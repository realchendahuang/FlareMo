import { cn } from "@/lib/utils";

type BrandMarkProps = {
  className?: string;
  /** When true, shows the wordmark next to the icon. */
  withWordmark?: boolean;
  /** Icon size in Tailwind classes. Defaults to size-7. */
  iconSize?: string;
  /** Override the icon source (dark variant). */
  iconSrc?: string;
  iconAlt?: string;
};

export function SiteMark({
  className,
  withWordmark = true,
  iconSize = "size-7",
  iconSrc = "/brand/flaremo-mark-light-300.png",
  iconDarkSrc = "/brand/flaremo-mark-dark-320.png",
  iconAlt = "FlareMo",
}: BrandMarkProps & { iconDarkSrc?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-2 text-tone-ink", className)}
    >
      <img
        alt={iconAlt}
        className={cn(iconSize, "shrink-0 dark:hidden")}
        decoding="async"
        height={28}
        src={iconSrc}
        width={28}
      />
      <img
        alt={iconAlt}
        className={cn("hidden", iconSize, "shrink-0 dark:block")}
        decoding="async"
        height={28}
        src={iconDarkSrc}
        width={28}
      />
      {withWordmark ? (
        <span className="font-heading text-[length:var(--tone-text-base)] font-semibold tracking-[var(--tone-tracking-heading)] text-tone-ink">
          FlareMo
        </span>
      ) : null}
    </span>
  );
}
