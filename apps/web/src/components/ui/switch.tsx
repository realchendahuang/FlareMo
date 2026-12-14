import * as React from "react"
import { Switch as SwitchPrimitive } from "@base-ui/react/switch"

import { cn } from "@/lib/utils"

function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "tone-switch tone-focus peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-[var(--tone-radius-pill)] border border-transparent shadow-[var(--tone-shadow-xs)] transition-colors disabled:cursor-not-allowed disabled:opacity-50 data-checked:bg-tone-control-accent data-unchecked:bg-tone-switch-track",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "tone-switch-thumb pointer-events-none block size-4 rounded-[var(--tone-radius-pill)] border border-[var(--tone-control-thumb-border)] bg-[var(--tone-control-thumb)] shadow-[var(--tone-control-thumb-shadow)] ring-0 transition-transform data-checked:translate-x-4 rtl:data-checked:-translate-x-4 data-unchecked:translate-x-0"
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
