import { cva, type VariantProps } from "class-variance-authority";
import { cloneElement, type ComponentProps, type ReactElement } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "tone-btn tone-focus tone-pressable inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--tone-radius-md)] text-[length:var(--tone-text-caption)] font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--tone-dur-control)] ease-[var(--tone-ease-out)] select-none cursor-pointer disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-tone-danger [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-tone-primary text-tone-primary-fg shadow-[var(--tone-bevel-primary),var(--tone-shadow-xs)] hover:bg-tone-primary-hover",
        flame:
          "bg-tone-primary text-tone-primary-fg shadow-[var(--tone-bevel-primary),var(--tone-shadow-xs)] hover:bg-tone-primary-hover",
        secondary:
          "bg-tone-surface text-tone-ink shadow-[var(--tone-shadow-border),var(--tone-shadow-xs)] hover:bg-tone-hover",
        outline:
          "border border-[var(--tone-border-control)] bg-tone-surface text-tone-ink hover:bg-tone-hover",
        ghost: "text-tone-ink-secondary hover:bg-tone-hover hover:text-tone-ink",
        link: "text-tone-ink underline-offset-4 hover:underline",
        destructive:
          "bg-tone-danger-solid text-tone-danger-fg shadow-[var(--tone-bevel-solid),var(--tone-shadow-xs)] hover:bg-[var(--tone-danger-solid-hover)]",
      },
      size: {
        default: "h-10 px-5",
        xs: "tone-touch-target h-8 gap-1 rounded-[var(--tone-radius-sm)] px-3 text-[length:var(--tone-text-xs)] [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-9 gap-1.5 px-4 text-[length:var(--tone-text-sm)]",
        lg: "h-11 px-6 text-[length:var(--tone-text-base)] font-medium",
        icon: "size-10",
        "icon-sm":
          "tone-touch-target size-8 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /**
     * Replaces the default `<button>` with a different element
     * (e.g. `render={<a href="…" />}`); children stay on Button.
     */
    render?: ReactElement<Record<string, unknown>>;
  };

function Button({
  className,
  variant = "default",
  size = "default",
  render,
  children,
  ...props
}: ButtonProps) {
  const mergedClassName = cn(buttonVariants({ variant, size }), className);
  const slotProps = {
    "data-slot": "button",
    "data-variant": variant,
    "data-size": size,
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
    <button {...slotProps} className={mergedClassName} {...props}>
      {children}
    </button>
  );
}

export { Button, buttonVariants };
