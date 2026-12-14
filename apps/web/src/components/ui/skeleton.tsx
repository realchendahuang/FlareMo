import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "motion-safe:animate-shimmer rounded-[var(--tone-radius-sm)] bg-[linear-gradient(110deg,var(--tone-bg-subtle)_35%,color-mix(in_oklab,var(--tone-ink-faint)_12%,var(--tone-bg-subtle))_50%,var(--tone-bg-subtle)_65%)] bg-[length:200%_100%]",
        className,
      )}
      {...props}
    />
  )
}

export { Skeleton }
