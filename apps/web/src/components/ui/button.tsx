import * as React from "react"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"

/*
 * Tone UI button primitive (TN-BRAND-111).
 *
 * 90/9/1 hierarchy: `default` is Pure Ink Monochrome (`--tone-primary`),
 * `brand` is the 1% functional accent (`--tone-accent` with safe polarity
 * `--tone-ink-on-accent`), and `gradient` is reserved solely for the composer
 * send action. Focus uses the double-ring `.tone-focus` indicator.
 *
 * `loading` locks the button width by rendering the label invisible in flow
 * and overlaying a centered spinner, preventing horizontal layout jitter.
 */
const buttonVariants = cva(
  "tone-focus group/button relative inline-flex shrink-0 items-center justify-center rounded-[var(--tone-radius-md)] border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform,filter] duration-[var(--tone-dur-control)] select-none active:not-aria-[haspopup]:scale-[var(--tone-press-scale)] disabled:pointer-events-none disabled:opacity-45 aria-invalid:border-tone-danger [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-tone-primary text-tone-primary-fg shadow-[var(--tone-bevel-primary)] hover:bg-tone-primary-hover",
        brand:
          "bg-tone-accent text-[var(--tone-ink-on-accent)] shadow-[var(--tone-bevel-solid)] hover:bg-tone-accent-hover",
        gradient:
          "bg-brand-gradient text-[color:var(--brand-gradient-foreground)] shadow-[var(--tone-bevel-solid)] hover:brightness-[1.05] active:brightness-95",
        outline:
          "border-[var(--tone-border-control)] bg-tone-surface text-tone-ink shadow-[var(--tone-shadow-xs)] hover:border-tone-border-hover hover:bg-tone-hover aria-expanded:bg-tone-hover",
        secondary:
          "bg-tone-secondary text-tone-secondary-fg hover:bg-tone-secondary-hover aria-expanded:bg-tone-secondary-hover",
        ghost:
          "text-tone-ink-secondary hover:bg-tone-hover hover:text-tone-ink aria-expanded:bg-tone-hover aria-expanded:text-tone-ink",
        destructive:
          "bg-tone-danger-soft text-[var(--tone-danger-ink)] hover:bg-tone-danger/16",
        link: "h-auto! px-0! text-tone-accent-ink underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-3 has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5",
        xs: "h-6 gap-1 rounded-[var(--tone-radius-sm)] px-2 text-xs has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[var(--tone-radius-sm)] px-2.5 text-[13px] has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 gap-2 px-4 text-sm has-data-[icon=inline-end]:pe-3.5 has-data-[icon=inline-start]:ps-3.5",
        icon: "size-8",
        "icon-xs": "size-6 rounded-[var(--tone-radius-sm)] [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-7 rounded-[var(--tone-radius-sm)]",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  loading = false,
  disabled,
  children,
  render,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Replaces the default `<button>` element (e.g. `render={<a … />}`). */
    render?: React.ReactElement
    /** Shows a centered spinner while keeping the button's natural width locked. */
    loading?: boolean
  }) {
  const isDisabled = disabled || loading
  const content = loading ? (
    <>
      <span className="invisible inline-flex items-center justify-center gap-[inherit]">
        {children}
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <Spinner className="text-current" />
      </span>
    </>
  ) : (
    children
  )
  return useRender({
    render,
    defaultTagName: "button",
    props: {
      "data-slot": "button",
      "data-variant": variant,
      "data-size": size,
      "data-loading": loading ? "true" : undefined,
      "aria-busy": loading ? true : props["aria-busy"],
      disabled: isDisabled,
      className: cn(buttonVariants({ variant, size, className })),
      children: content,
      ...props,
    },
  })
}

export { Button, buttonVariants }
