import * as React from "react"

import { ChevronDownIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Native select styled to match the input token set. A styled native control
 * keeps keyboard/ARIA behaviour for free and avoids pulling a listbox
 * primitive into the bundle for what are almost always short option lists.
 */
function Select({
  className,
  children,
  ...props }: React.ComponentProps<"select">) {
  return (
    <div className="relative w-full" data-slot="select">
      <select
        className={cn(
          "tone-select tone-focus h-8 w-full min-w-0 cursor-pointer appearance-none rounded-[var(--tone-radius-md)] border border-[var(--tone-border-control)] bg-tone-input py-1 pe-8 ps-2.5 text-base text-tone-ink shadow-[var(--tone-input-trough)] transition-[color,border-color,box-shadow] hover:border-tone-border-hover focus-visible:border-tone-ink disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-tone-bg-disabled disabled:text-tone-ink-disabled disabled:opacity-50 aria-invalid:border-tone-danger md:text-sm",
          className
        )}
        data-slot="select"
        {...props}
      >
        {children}
      </select>
      <ChevronDownIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 end-2.5 size-4 -translate-y-1/2 text-tone-ink-muted"
      />
    </div>
  )
}

export { Select }
