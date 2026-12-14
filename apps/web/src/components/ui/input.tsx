import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "tone-input tone-focus h-8 w-full min-w-0 rounded-[var(--tone-radius-md)] border border-[var(--tone-border-control)] bg-tone-input px-2.5 py-1 text-base text-tone-ink shadow-[var(--tone-input-trough)] transition-[color,border-color,box-shadow] hover:border-tone-border-hover file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-tone-ink placeholder:text-tone-ink-faint focus-visible:border-tone-ink disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-tone-bg-disabled disabled:text-tone-ink-disabled disabled:opacity-50 aria-invalid:border-tone-danger md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Input }
