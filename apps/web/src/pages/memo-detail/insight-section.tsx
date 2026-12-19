import type { MemoInsightDto } from "@flaremo/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { createMemoInsight, deleteMemoInsight, getMemoInsight } from "@/api";
import { InsightResultView } from "@/components/insight-result-view";
import { Alert } from "@/components/ui/alert";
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
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { errorMessage } from "@/lib/error";
import { queryKeys } from "@/lib/query-keys";

/** Poll cadence and the cap after which the browser stops waiting (§9 flow). */
const POLL_INTERVAL_MS = 2_000;
const POLL_TIMEOUT_MS = 60_000;

/**
 * The note detail page's AI insight entry.
 *
 * FlareMo does not run a model: creating the task only enqueues it for a
 * connected executor, so the UI polls the task it created for at most a
 * minute. The insight id lives in this component, which is also why leaving
 * the page stops polling — the result is displayed for this visit only (the
 * P2 scope; a history view is deliberately not part of it).
 */
export function InsightSection({ memoId }: { memoId: string }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [insightId, setInsightId] = useState<string | null>(null);
  const [createdInsight, setCreatedInsight] = useState<MemoInsightDto | null>(
    null,
  );
  // Bumped by "check again" to re-arm the wait window.
  const [pollRound, setPollRound] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const createMutation = useMutation({
    mutationFn: () => createMemoInsight({ kind: "note", memo_ids: [memoId] }),
    onMutate: () => {
      setCreatedInsight(null);
      setInsightId(null);
      setPollRound(0);
      setTimedOut(false);
    },
    onSuccess: ({ insight }) => {
      setCreatedInsight(insight);
      setInsightId(insight.id);
    },
  });

  const insightQuery = useQuery({
    queryKey: queryKeys.insights.detail(insightId ?? "none"),
    queryFn: () => getMemoInsight(insightId as string),
    enabled: insightId !== null,
    retry: false,
    refetchInterval: (query) => {
      if (timedOut) return false;
      const status = query.state.data?.insight.status;
      if (status === "done" || status === "failed") return false;
      return POLL_INTERVAL_MS;
    },
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: pollRound is the deliberate re-arm trigger for a new 60s window, not a value the timer reads.
  useEffect(() => {
    if (insightId === null) return undefined;
    setTimedOut(false);
    const timer = window.setTimeout(() => setTimedOut(true), POLL_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [insightId, pollRound]);

  const insight = insightQuery.data?.insight ?? createdInsight;
  const status = insight?.status;
  const waiting =
    status !== undefined &&
    status !== "done" &&
    status !== "failed" &&
    !timedOut &&
    !insightQuery.isError;
  const waitingTimedOut =
    status !== undefined &&
    status !== "done" &&
    status !== "failed" &&
    timedOut &&
    !insightQuery.isError;

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMemoInsight(id),
    onSuccess: (_value, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.insights.detail(id) });
      setCreatedInsight(null);
      setInsightId(null);
      setTimedOut(false);
      setConfirmingDelete(false);
      toast.success(t("insight.deleted"));
    },
    onError: (error) => {
      toast.error(errorMessage(error, t("insight.deleteFailed")));
    },
  });

  const handleCheckAgain = () => {
    setPollRound((round) => round + 1);
    if (insightId !== null) void insightQuery.refetch();
  };

  // Failed tasks cannot be reset through the browser (that transition is
  // PAT-only), so a retry drops the failed row and enqueues a fresh task.
  const [retrying, setRetrying] = useState(false);
  const handleRetry = async () => {
    if (retrying || createMutation.isPending) return;
    setRetrying(true);
    try {
      const current = insight;
      if (current) {
        try {
          await deleteMemoInsight(current.id);
        } catch (error) {
          toast.error(errorMessage(error, t("insight.deleteFailed")));
          return;
        }
        queryClient.removeQueries({
          queryKey: queryKeys.insights.detail(current.id),
        });
      }
      setCreatedInsight(null);
      setInsightId(null);
      createMutation.mutate();
    } finally {
      setRetrying(false);
    }
  };

  const handleDelete = () => {
    const id = insight?.id;
    if (id && !deleteMutation.isPending) deleteMutation.mutate(id);
  };

  return (
    <section
      className="flex flex-col gap-3 border-t border-tone-border pt-4"
      data-slot="insight-section"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-tone-ink">
          {t("insight.title")}
        </h2>
        {!insight && (
          <Button
            disabled={createMutation.isPending}
            loading={createMutation.isPending}
            onClick={() => createMutation.mutate()}
            size="sm"
            variant="outline"
          >
            {t("insight.generate")}
          </Button>
        )}
      </div>

      {createMutation.isError && (
        <Alert variant="destructive">
          {errorMessage(createMutation.error, t("insight.createFailed"))}
        </Alert>
      )}

      {insightQuery.isError && (
        <div className="flex flex-col items-start gap-2">
          <Alert variant="destructive">
            {errorMessage(insightQuery.error, t("insight.loadFailed"))}
          </Alert>
          <Button onClick={handleCheckAgain} size="sm" variant="outline">
            {t("insight.checkAgain")}
          </Button>
        </div>
      )}

      {waiting && (
        <div className="flex flex-col gap-1">
          <p className="flex items-center gap-2 text-sm text-tone-ink">
            <Spinner className="size-3.5" />
            {t("insight.pending")}
          </p>
          <p className="text-sm text-tone-ink-muted">
            {t("insight.pendingHint")}
          </p>
        </div>
      )}

      {waitingTimedOut && (
        <div className="flex flex-col items-start gap-2">
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-medium text-tone-ink">
              {t("insight.timeoutTitle")}
            </p>
            <p className="text-sm leading-relaxed text-tone-ink-muted">
              {t("insight.timeoutDescription")}
            </p>
          </div>
          <Button onClick={handleCheckAgain} size="sm" variant="outline">
            {t("insight.checkAgain")}
          </Button>
        </div>
      )}

      {status === "failed" && (
        <div className="flex flex-col items-start gap-2">
          <Alert variant="destructive">
            <p className="font-medium">{t("insight.failedTitle")}</p>
            <p className="mt-0.5 text-sm">
              {insight?.error?.trim() || t("insight.failedFallback")}
            </p>
          </Alert>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={retrying || createMutation.isPending}
              loading={retrying || createMutation.isPending}
              onClick={() => void handleRetry()}
              size="sm"
              variant="outline"
            >
              {t("insight.retry")}
            </Button>
            <Button
              className="text-tone-ink-muted hover:text-[var(--tone-danger-ink)]"
              disabled={deleteMutation.isPending}
              onClick={() => setConfirmingDelete(true)}
              size="sm"
              variant="ghost"
            >
              <Trash2Icon data-icon="inline-start" />
              {t("insight.delete")}
            </Button>
          </div>
        </div>
      )}

      {status === "done" && (
        <div className="flex flex-col items-start gap-2">
          <div className="w-full rounded-[var(--tone-radius-md)] bg-tone-subtle p-3">
            {insight?.result === null || insight?.result === undefined ? (
              <p className="text-sm text-tone-ink-muted">
                {t("insight.emptyResult")}
              </p>
            ) : (
              <InsightResultView result={insight.result} />
            )}
          </div>
          <Button
            className="text-tone-ink-muted hover:text-[var(--tone-danger-ink)]"
            disabled={deleteMutation.isPending}
            onClick={() => setConfirmingDelete(true)}
            size="sm"
            variant="ghost"
          >
            <Trash2Icon data-icon="inline-start" />
            {t("insight.delete")}
          </Button>
        </div>
      )}

      <AlertDialog
        open={confirmingDelete}
        onOpenChange={(next) => {
          if (!deleteMutation.isPending) setConfirmingDelete(next);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("insight.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("insight.deleteDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              {t("common.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              variant="destructive"
              onClick={(event) => {
                event.preventDefault();
                handleDelete();
              }}
            >
              {deleteMutation.isPending && <Spinner data-icon="inline-start" />}
              {t("insight.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
