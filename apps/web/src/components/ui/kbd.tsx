import type * as React from "react";

import { cn } from "@/lib/utils";

/*
 * Tone UI keyboard hint primitive (`>= 12px` typography floor).
 */
function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "tone-kbd inline-flex h-5 min-w-5 shrink-0 select-none items-center justify-center gap-0.5 rounded-[var(--tone-radius-sm)] border border-tone-border bg-tone-surface px-1.5 font-mono text-xs leading-none font-medium text-tone-ink-muted shadow-[var(--tone-shadow-xs)]",
        className,
      )}
      {...props}
    />
  );
}

export { Kbd };
