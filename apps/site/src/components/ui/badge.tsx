import { cva, type VariantProps } from "class-variance-authority";
import { cloneElement, type ComponentProps, type ReactElement } from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "tone-badge tone-focus inline-flex w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-[var(--tone-radius-pill)] px-2.5 py-0.5 text-[length:var(--tone-text-xs)] font-medium whitespace-nowrap transition-colors duration-[var(--tone-dur-micro)] [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "border border-tone-border bg-tone-subtle text-tone-ink",
        flame: "border-transparent bg-tone-accent-soft text-tone-accent-ink",
        secondary:
          "border border-tone-border bg-tone-subtle text-tone-ink-secondary",
        outline:
          "border border-[var(--tone-border-control)] bg-transparent text-tone-ink-secondary hover:text-tone-ink",
        ghost: "text-tone-ink-secondary hover:bg-tone-hover",
        success: "border-transparent bg-tone-success-soft text-tone-success-ink",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export type BadgeProps = ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    /**
     * Replaces the default `<span>` with a different element.
     */
    render?: ReactElement<Record<string, unknown>>;
  };

function Badge({
  className,
  variant = "default",
  render,
  children,
  ...props
}: BadgeProps) {
  const mergedClassName = cn(badgeVariants({ variant }), className);
  const slotProps = {
    "data-slot": "badge",
    "data-variant": variant,
  };
  if (render) {
    const existingClassName =
      typeof render.props.className === "string"
        ? render.props.className
        : undefined;
    return cloneElement(
      render,
      {
        ...props,
        ...slotProps,
        className: cn(mergedClassName, existingClassName),
      },
      children ?? (render.props.children as typeof children),
    );
  }
  return (
    <span {...slotProps} className={mergedClassName} {...props}>
      {children}
    </span>
  );
}

export { Badge, badgeVariants };
