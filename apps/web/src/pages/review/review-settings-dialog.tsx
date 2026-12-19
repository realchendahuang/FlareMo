import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  getReviewSettings,
  getTagHierarchy,
  type ReviewSettingsResponse,
  type TagHierarchyNode,
  updateReviewSettings,
} from "@/api";
import { QueryErrorState } from "@/components/query-error-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { errorMessage } from "@/lib/error";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

const EMPTY_TAGS: string[] = [];

/** Node names are already full paths (`写作/方法`). */
function flattenTags(nodes: TagHierarchyNode[]): string[] {
  return nodes.flatMap((node) => [node.name, ...flattenTags(node.children)]);
}

/**
 * What the daily review leaves out: whole tags (a diary, a to-do inbox) and
 * single notes muted from the review card. Every toggle saves at once; the
 * stack is rebuilt on close.
 */
export function ReviewSettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: queryKeys.review.settings,
    queryFn: getReviewSettings,
    enabled: open,
    retry: false,
  });
  const tagsQuery = useQuery({
    queryKey: queryKeys.tagHierarchy.forSpace(undefined),
    queryFn: () => getTagHierarchy(undefined),
    enabled: open,
    staleTime: 30_000,
    retry: false,
  });
  const excluded = settingsQuery.data?.excluded_tags ?? EMPTY_TAGS;
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);
  const queuedExcludedRef = useRef<string[] | null>(null);
  const inFlightRef = useRef(false);
  const excludedRef = useRef<string[]>(excluded);
  excludedRef.current = excluded;
  const tags = useMemo(() => {
    const all = flattenTags(tagsQuery.data?.tags ?? []);
    // An excluded tag that no longer exists still shows, so it can be removed.
    return [...new Set([...excluded, ...all])];
  }, [tagsQuery.data, excluded]);

  const mutation = useMutation({
    mutationFn: updateReviewSettings,
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.review.settings });
      const previous = queryClient.getQueryData<ReviewSettingsResponse>(
        queryKeys.review.settings,
      );
      if (previous) {
        queryClient.setQueryData<ReviewSettingsResponse>(
          queryKeys.review.settings,
          {
            excluded_tags: input.excludedTags ?? previous.excluded_tags,
            muted_count: input.restoreMuted ? 0 : previous.muted_count,
          },
        );
      }
      return { previous };
    },
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.review.settings, data);
    },
    onError: (error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.review.settings, context.previous);
      }
      toast.error(errorMessage(error, t("toast.requestFailed")));
    },
  });

  // Serialize whole-list tag writes so rapid toggles apply immediately and
  // never get silently dropped or overwrite one another.
  const flushTagQueue = () => {
    if (inFlightRef.current) return;
    const next = queuedExcludedRef.current;
    if (!next) return;
    queuedExcludedRef.current = null;
    inFlightRef.current = true;
    void mutation
      .mutateAsync({ excludedTags: next })
      .catch(() => {
        // Error toast and rollback are handled in mutation.onError.
        queuedExcludedRef.current = null;
      })
      .finally(() => {
        inFlightRef.current = false;
        if (queuedExcludedRef.current) flushTagQueue();
      });
  };

  const toggle = (tag: string) => {
    const base = queuedExcludedRef.current ?? excludedRef.current;
    const covered = base.some(
      (item) => item !== tag && tag.startsWith(`${item}/`),
    );
    if (covered) return;
    const next = base.includes(tag)
      ? base.filter((item) => item !== tag)
      : [...base, tag];
    excludedRef.current = next;
    queuedExcludedRef.current = next;
    queryClient.setQueryData<ReviewSettingsResponse>(
      queryKeys.review.settings,
      (current) => (current ? { ...current, excluded_tags: next } : current),
    );
    flushTagQueue();
  };

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.review.all });
    }
  };

  const mutedCount = settingsQuery.data?.muted_count ?? 0;
  const loading = settingsQuery.isLoading || tagsQuery.isLoading;
  // Never render editable tag chips over a failed settings read: toggling a
  // tag would send `[]` + that tag and overwrite the user's real exclusions.
  const hasError = settingsQuery.isError || tagsQuery.isError;
  const retrying = settingsQuery.isFetching || tagsQuery.isFetching;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("review.settingsTitle")}</DialogTitle>
          <DialogDescription>
            {t("review.settingsDescription")}
          </DialogDescription>
        </DialogHeader>

        {hasError ? (
          <QueryErrorState
            className="min-h-40 py-6 text-tone-ink-muted"
            isRetrying={retrying}
            onRetry={() => {
              if (settingsQuery.isError) void settingsQuery.refetch();
              if (tagsQuery.isError) void tagsQuery.refetch();
            }}
          />
        ) : (
          <>
            <section className="flex flex-col gap-2.5">
              <h3 className="text-sm font-medium text-tone-ink">
                {t("review.excludedTagsTitle")}
              </h3>
              {loading ? (
                <Skeleton className="h-16 w-full" />
              ) : tags.length === 0 ? (
                <p className="text-sm text-tone-ink-muted">
                  {t("review.excludedTagsEmpty")}
                </p>
              ) : (
                <div className="-m-1 flex max-h-52 flex-wrap gap-1.5 overflow-y-auto p-1">
                  {tags.map((tag) => {
                    const active = excluded.includes(tag);
                    const covered =
                      !active &&
                      excluded.some((item) => tag.startsWith(`${item}/`));
                    return (
                      <Button
                        aria-pressed={active || covered}
                        className={cn(
                          "h-7 rounded-[var(--tone-radius-pill)] px-2.5 text-xs",
                          active &&
                            "border-tone-border-strong bg-tone-selected font-medium text-tone-ink shadow-none hover:bg-tone-selected",
                          covered &&
                            "border-tone-border bg-tone-subtle text-tone-ink-muted line-through decoration-tone-ink-faint shadow-none hover:bg-tone-subtle",
                          !active &&
                            !covered &&
                            "border-tone-border text-tone-ink-muted hover:text-tone-ink",
                        )}
                        disabled={covered}
                        key={tag}
                        size="sm"
                        type="button"
                        variant="outline"
                        onClick={() => toggle(tag)}
                      >
                        {active && <CheckIcon className="size-3" />}#{tag}
                      </Button>
                    );
                  })}
                </div>
              )}
              <p className="text-sm text-tone-ink-muted">
                {t("review.excludedTagsHint")}
              </p>
            </section>

            <section className="flex items-center justify-between gap-3 border-t border-tone-border pt-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-sm font-medium text-tone-ink">
                  {t("review.mutedTitle")}
                </p>
                <p className="tone-tabular text-sm text-tone-ink-muted">
                  {loading
                    ? "\u00a0"
                    : mutedCount > 0
                      ? t("review.mutedCount", { count: mutedCount })
                      : t("review.mutedNone")}
                </p>
              </div>
              <Button
                disabled={loading || mutedCount === 0 || mutation.isPending}
                size="sm"
                variant="outline"
                onClick={() => setConfirmRestoreOpen(true)}
              >
                {t("review.mutedRestore")}
              </Button>
            </section>
          </>
        )}
      </DialogContent>
      <AlertDialog
        open={confirmRestoreOpen}
        onOpenChange={(next) => {
          if (!mutation.isPending) setConfirmRestoreOpen(next);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("review.mutedRestore")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("review.mutedTitle")} (
              {t("review.mutedCount", { count: mutedCount })})
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mutation.isPending}>
              {t("common.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={mutation.isPending}
              onClick={(event) => {
                event.preventDefault();
                mutation.mutate(
                  { restoreMuted: true },
                  {
                    onSuccess: () => {
                      setConfirmRestoreOpen(false);
                      toast.success(t("review.mutedRestored"));
                    },
                  },
                );
              }}
            >
              {mutation.isPending && <Spinner data-icon="inline-start" />}
              {t("review.mutedRestore")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
