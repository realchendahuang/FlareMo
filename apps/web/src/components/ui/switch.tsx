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
        "tone-switch tone-focus peer shrink-0",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="tone-switch-thumb pointer-events-none rtl:data-checked:-translate-x-[var(--tone-switch-travel,18px)]"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
