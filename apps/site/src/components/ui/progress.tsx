import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import type * as React from "react";
import { cn } from "@/lib/utils";

function Progress({
  className,
  value,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-[var(--tone-radius-pill)] bg-tone-subtle",
        className,
      )}
      {...props}
    >
      <ProgressPrimitive.Track className="h-full w-full">
        <ProgressPrimitive.Indicator
          data-slot="progress-indicator"
          style={{
            width: "100%",
            transform: `scaleX(${Math.min(100, Math.max(0, value ?? 0)) / 100})`,
          }}
          className="h-full w-full origin-left bg-tone-primary transition-transform duration-[var(--tone-dur-surface)] ease-[var(--tone-ease-out)] rtl:origin-right"
        />
      </ProgressPrimitive.Track>
    </ProgressPrimitive.Root>
  );
}

export { Progress };
