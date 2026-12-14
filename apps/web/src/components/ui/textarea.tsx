import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "tone-textarea tone-focus flex field-sizing-content min-h-16 w-full rounded-[var(--tone-radius-md)] border border-[var(--tone-border-control)] bg-tone-input px-2.5 py-2 text-base text-tone-ink shadow-[var(--tone-input-trough)] transition-[color,border-color,box-shadow] hover:border-tone-border-hover placeholder:text-tone-ink-faint focus-visible:border-tone-ink disabled:pointer-events-none disabled:bg-tone-bg-disabled disabled:text-tone-ink-disabled disabled:opacity-50 aria-invalid:border-tone-danger md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
