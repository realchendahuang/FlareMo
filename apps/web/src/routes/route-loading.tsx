import { Skeleton } from "@/components/ui/skeleton";

export function RouteLoading() {
  return (
    <div className="min-h-svh bg-tone-bg px-4 py-5 sm:py-8 motion-safe:animate-fade">
      <main className="mx-auto flex w-full max-w-[640px] flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-8 w-20 rounded-[var(--tone-radius-sm)]" />
          <Skeleton className="size-6 rounded-[var(--tone-radius-sm)]" />
        </div>
        <div className="pt-2">
          <Skeleton className="h-6 w-36 rounded-[var(--tone-radius-sm)]" />
        </div>
        <div className="flex flex-col gap-3 pt-2">
          <div className="tone-card flex flex-col gap-2.5 rounded-[var(--tone-radius-lg)] border border-tone-border bg-tone-card p-4 shadow-[var(--tone-shadow-card)]">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-24 rounded-[var(--tone-radius-sm)]" />
              <Skeleton className="h-4 w-12 rounded-[var(--tone-radius-sm)]" />
            </div>
            <div className="space-y-2 py-1">
              <Skeleton className="h-4 w-full rounded-[var(--tone-radius-sm)]" />
              <Skeleton className="h-4 w-3/4 rounded-[var(--tone-radius-sm)]" />
            </div>
          </div>
          <div className="tone-card flex flex-col gap-2.5 rounded-[var(--tone-radius-lg)] border border-tone-border bg-tone-card p-4 shadow-[var(--tone-shadow-card)]">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-28 rounded-[var(--tone-radius-sm)]" />
              <Skeleton className="h-4 w-12 rounded-[var(--tone-radius-sm)]" />
            </div>
            <div className="space-y-2 py-1">
              <Skeleton className="h-4 w-5/6 rounded-[var(--tone-radius-sm)]" />
              <Skeleton className="h-4 w-2/3 rounded-[var(--tone-radius-sm)]" />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
