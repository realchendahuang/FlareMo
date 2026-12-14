import * as React from "react"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "tone-focus group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-[var(--tone-radius-pill)] border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-colors has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 aria-invalid:border-tone-danger [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default:
          "bg-tone-primary text-tone-primary-fg [a]:hover:bg-tone-primary-hover",
        // Quiet functional accent chip (<= 1% accent budget).
        brand:
          "bg-tone-accent-soft text-tone-accent-ink [a]:hover:bg-tone-accent-border",
        // Tag chip on reading surfaces: neutral subtle fill; the leading # carries meaning.
        tag: "rounded-[var(--tone-radius-sm)] bg-tone-subtle px-1.5 font-normal text-tone-ink-secondary [a]:hover:text-tone-ink",
        secondary:
          "bg-tone-secondary text-tone-secondary-fg [a]:hover:bg-tone-secondary-hover",
        destructive:
          "bg-tone-danger-soft text-[var(--tone-danger-ink)] [a]:hover:bg-tone-danger/16",
        // Semantic status chips: soft tint + high-contrast semantic ink.
        success: "bg-tone-success-soft text-[var(--tone-success-ink)]",
        warning: "bg-tone-warning-soft text-[var(--tone-warning-ink)]",
        info: "bg-tone-info-soft text-[var(--tone-info-ink)]",
        outline:
          "border-tone-border text-tone-ink-secondary [a]:hover:bg-tone-hover [a]:hover:text-tone-ink",
        ghost:
          "text-tone-ink-secondary hover:bg-tone-hover hover:text-tone-ink",
        link: "text-tone-accent-ink underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    /** Replaces the default `<span>` element. */
    render?: React.ReactElement
  }) {
  return useRender({
    render,
    defaultTagName: "span",
    props: {
      "data-slot": "badge",
      "data-variant": variant,
      className: cn(badgeVariants({ variant }), className),
      ...props,
    },
  })
}

export { Badge, badgeVariants }
