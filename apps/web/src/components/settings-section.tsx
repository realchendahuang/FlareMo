import { ChevronRightIcon, type LucideIcon } from "lucide-react";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SettingsIconBadge({
  icon: Icon,
  className,
  color = "text-tone-ink-muted",
}: {
  icon: LucideIcon;
  className?: string;
  color?: string;
}) {
  return (
    <Icon
      aria-hidden="true"
      className={cn("size-4 shrink-0 transition-colors", color, className)}
    />
  );
}

export function SettingsSectionGroup({
  title,
  footer,
  children,
  className,
}: {
  title?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {title && (
        <div className="px-3 text-[13px] font-medium text-tone-ink-muted">
          {title}
        </div>
      )}
      <div className="tone-settings-group overflow-hidden rounded-[var(--tone-radius-lg)] border border-tone-border bg-tone-card divide-y divide-tone-border-subtle shadow-[var(--tone-shadow-card)]">
        {children}
      </div>
      {footer && (
        <div className="px-3 text-[13px] leading-relaxed text-tone-ink-muted">
          {footer}
        </div>
      )}
    </div>
  );
}

export type SettingsRowProps = ComponentPropsWithoutRef<"div"> & {
  icon?: LucideIcon;
  iconColor?: string;
  label: ReactNode;
  labelSuffix?: ReactNode;
  description?: ReactNode;
  value?: ReactNode;
  action?: ReactNode;
  chevron?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  onClick?: () => void;
};

export function SettingsRow({
  icon: Icon,
  iconColor = "text-tone-ink-muted",
  label,
  labelSuffix,
  description,
  value,
  action,
  chevron,
  destructive,
  disabled,
  onClick,
  className,
  ...props
}: SettingsRowProps) {
  const labelNode = (
    <div className="flex min-w-0 items-center gap-1.5">
      <span
        className={cn(
          "truncate text-sm font-medium leading-tight",
          destructive ? "text-[var(--tone-danger-ink)]" : "text-tone-ink",
        )}
      >
        {label}
      </span>
      {labelSuffix && (
        <span className="inline-flex shrink-0">{labelSuffix}</span>
      )}
    </div>
  );

  const content = (
    <>
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <SettingsIconBadge
            icon={Icon}
            color={destructive ? "text-[var(--tone-danger-ink)]" : iconColor}
          />
        )}
        <div className="min-w-0">
          {labelNode}
          {description && (
            <div className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-tone-ink-muted">
              {description}
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {value && (
          <span className="max-w-[140px] truncate text-[13px] text-tone-ink-muted sm:max-w-[200px] sm:text-sm">
            {value}
          </span>
        )}
        {action}
        {chevron && (
          <ChevronRightIcon className="size-4 shrink-0 text-tone-ink-faint rtl:rotate-180" />
        )}
      </div>
    </>
  );

  if (onClick && labelSuffix) {
    const rowAriaLabel =
      typeof label === "string"
        ? typeof value === "string"
          ? `${label} ${value}`
          : label
        : undefined;
    return (
      <div
        className={cn(
          "relative flex min-h-[46px] items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-tone-hover active:bg-tone-selected",
          disabled && "pointer-events-none text-tone-ink-disabled",
          destructive && "text-[var(--tone-danger-ink)]",
          className,
        )}
        {...props}
      >
        <button
          aria-label={rowAriaLabel}
          className="tone-focus absolute inset-0 cursor-pointer"
          disabled={disabled}
          type="button"
          onClick={onClick}
        />
        <div className="pointer-events-none flex min-w-0 items-center gap-3">
          {Icon && (
            <SettingsIconBadge
              icon={Icon}
              color={destructive ? "text-[var(--tone-danger-ink)]" : iconColor}
            />
          )}
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={cn(
                  "truncate text-sm font-medium leading-tight",
                  destructive
                    ? "text-[var(--tone-danger-ink)]"
                    : "text-tone-ink",
                )}
              >
                {label}
              </span>
              <span className="pointer-events-auto relative z-10 inline-flex shrink-0">
                {labelSuffix}
              </span>
            </div>
            {description && (
              <div className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-tone-ink-muted">
                {description}
              </div>
            )}
          </div>
        </div>

        <div className="pointer-events-none flex shrink-0 items-center gap-2">
          {value && (
            <span className="max-w-[140px] truncate text-[13px] text-tone-ink-muted sm:max-w-[200px] sm:text-sm">
              {value}
            </span>
          )}
          {action && (
            <span className="pointer-events-auto relative z-10">{action}</span>
          )}
          {chevron && (
            <ChevronRightIcon className="size-4 shrink-0 text-tone-ink-faint rtl:rotate-180" />
          )}
        </div>
      </div>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className={cn(
          "tone-focus flex min-h-[46px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-start transition-colors hover:bg-tone-hover active:bg-tone-selected",
          disabled && "pointer-events-none text-tone-ink-disabled",
          destructive && "text-[var(--tone-danger-ink)]",
          className,
        )}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={cn(
        "flex min-h-[46px] items-center justify-between gap-3 px-3.5 py-2.5 transition-colors",
        disabled && "pointer-events-none text-tone-ink-disabled",
        destructive && "text-[var(--tone-danger-ink)]",
        className,
      )}
      {...props}
    >
      {content}
    </div>
  );
}
