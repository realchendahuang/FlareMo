import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  createShare,
  createTask,
  getMemoContext,
  getRelatedMemos,
  listMemos,
  replaceMemoRelations,
  restoreMemoRevision,
  revokeShare,
  updateMemo,
} from "@/api";
import { useI18n } from "@/i18n";
import { errorMessage } from "@/lib/error";
import { toggleMemoTaskLine } from "@/lib/memo-tasks";
import { queryKeys } from "@/lib/query-keys";
import type { MemoDetailTaskInteraction } from "./content-tab";

/**
 * The detail page's whole data layer: the three queries the page needs to
 * paint, the seven mutations its actions fire, and the read view's to-do
 * wiring. Keeping it here leaves MemoDetailPage as the shell (loading/error/
 * loaded branches) and MemoDetail as the tab container.
 */
export function useMemoDetail(memoId: string) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [relatedMemo, setRelatedMemo] = useState("");
  const queryKey = queryKeys.memoContext.forMemo(memoId);
  const contextQuery = useQuery({
    queryKey,
    queryFn: () => getMemoContext(memoId),
    retry: false,
  });
  const relationCandidatesQuery = useQuery({
    queryKey: queryKeys.relationCandidates(relatedMemo.trim()),
    queryFn: () => listMemos({ q: relatedMemo.trim(), page_size: 8 }),
    enabled: relatedMemo.trim().length >= 2,
  });
  const relatedQuery = useQuery({
    queryKey: queryKeys.memoRelated.forMemo(memoId),
    queryFn: () => getRelatedMemos(memoId),
    retry: false,
  });
  const invalidateMemo = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.memoRelated.forMemo(memoId),
      }),
      queryClient.invalidateQueries({ queryKey: queryKeys.memos.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.memoStats.all }),
    ]);
  };
  const shareMutation = useMutation({
    mutationFn: () => createShare(contextQuery.data?.memo.name ?? memoId),
    onSuccess: async () => {
      toast.success(t("toast.shareCreated"));
      await invalidateMemo();
    },
    onError: (error) =>
      toast.error(errorMessage(error, t("toast.requestFailed"))),
  });
  const revokeMutation = useMutation({
    mutationFn: revokeShare,
    onSuccess: async () => {
      toast.success(t("toast.shareRevoked"));
      await invalidateMemo();
    },
    onError: (error) =>
      toast.error(errorMessage(error, t("toast.requestFailed"))),
  });
  const restoreMutation = useMutation({
    mutationFn: async (revision: string) => {
      const previous = contextQuery.data?.memo;
      const memo = await restoreMemoRevision(
        previous?.name ?? memoId,
        revision,
      );
      return { memo, previous };
    },
    onSuccess: async ({ memo, previous }) => {
      queryClient.setQueryData<Awaited<ReturnType<typeof getMemoContext>>>(
        queryKey,
        (context) => (context ? { ...context, memo } : context),
      );
      toast.success(t("toast.revisionRestored"), {
        action: previous
          ? {
              label: t("common.undo"),
              onClick: () => {
                void updateMemo(previous.name, {
                  content: previous.content,
                  visibility: previous.visibility,
                })
                  .then((reverted) => {
                    queryClient.setQueryData<
                      Awaited<ReturnType<typeof getMemoContext>>
                    >(queryKey, (context) =>
                      context ? { ...context, memo: reverted } : context,
                    );
                    void invalidateMemo();
                  })
                  .catch((error: unknown) =>
                    toast.error(errorMessage(error, t("toast.requestFailed"))),
                  );
              },
            }
          : undefined,
      });
      await invalidateMemo();
    },
    onError: (error) =>
      toast.error(errorMessage(error, t("toast.requestFailed"))),
  });
  const relationMutation = useMutation({
    mutationFn: async ({
      action,
      relations,
    }: {
      action: "add" | "remove";
      relations: Array<{
        related_memo: string;
        type: "reference" | "comment";
      }>;
    }) => {
      const previousRelations = (contextQuery.data?.relations ?? []).map(
        ({ relation }) => ({
          related_memo: relation.related_memo,
          type: relation.type,
        }),
      );
      const removedRelations =
        action === "remove"
          ? previousRelations.filter(
              (prev) =>
                !relations.some(
                  (next) =>
                    next.related_memo === prev.related_memo &&
                    next.type === prev.type,
                ),
            )
          : [];
      const memoName = contextQuery.data?.memo.name ?? memoId;
      await replaceMemoRelations(memoName, relations);
      return { memoName, previousRelations, removedRelations };
    },
    onSuccess: async (
      { memoName, previousRelations, removedRelations },
      variables,
    ) => {
      if (variables.action === "add") setRelatedMemo("");
      toast.success(
        t(
          variables.action === "add"
            ? "toast.relationAdded"
            : "toast.relationRemoved",
        ),
        variables.action === "remove"
          ? {
              action: {
                label: t("common.undo"),
                onClick: () => {
                  const latest =
                    queryClient.getQueryData<
                      Awaited<ReturnType<typeof getMemoContext>>
                    >(queryKey);
                  const currentRelations = latest
                    ? latest.relations.map(({ relation }) => ({
                        related_memo: relation.related_memo,
                        type: relation.type,
                      }))
                    : previousRelations;
                  const restored = [...currentRelations];
                  for (const item of removedRelations) {
                    if (
                      !restored.some(
                        (entry) =>
                          entry.related_memo === item.related_memo &&
                          entry.type === item.type,
                      )
                    ) {
                      restored.push(item);
                    }
                  }
                  void replaceMemoRelations(memoName, restored)
                    .then(() => invalidateMemo())
                    .catch((error: unknown) =>
                      toast.error(
                        errorMessage(error, t("toast.requestFailed")),
                      ),
                    );
                },
              },
            }
          : undefined,
      );
      await invalidateMemo();
    },
    onError: (error) =>
      toast.error(errorMessage(error, t("toast.requestFailed"))),
  });

  // D2: the read view's to-dos are live. A checkbox click rewrites its one
  // Markdown line (optimistic on the detail cache); a to-do line can be
  // upgraded into a task linked back to this memo.
  const toggleTaskMutation = useMutation({
    mutationFn: (lineIndex: number) => {
      const memo = contextQuery.data?.memo;
      if (!memo) throw new Error("Memo unavailable");
      const content = toggleMemoTaskLine(memo.content, lineIndex);
      if (!content) throw new Error("Not a task line");
      return updateMemo(memo.name, { content, visibility: memo.visibility });
    },
    onMutate: (lineIndex) => {
      const memo = contextQuery.data?.memo;
      if (!memo) return;
      const content = toggleMemoTaskLine(memo.content, lineIndex);
      if (content) {
        queryClient.setQueryData<Awaited<ReturnType<typeof getMemoContext>>>(
          queryKey,
          (context) =>
            context ? { ...context, memo: { ...memo, content } } : context,
        );
        return { previousContent: memo.content };
      }
    },
    onSuccess: async () => {
      await invalidateMemo();
    },
    onError: (error, _lineIndex, context) => {
      // The checkbox already moved; put the line back before telling the
      // user the write failed, or the detail view stays out of sync.
      if (context?.previousContent) {
        queryClient.setQueryData<Awaited<ReturnType<typeof getMemoContext>>>(
          queryKey,
          (current) =>
            current
              ? {
                  ...current,
                  memo: { ...current.memo, content: context.previousContent },
                }
              : current,
        );
      }
      void invalidateMemo();
      toast.error(errorMessage(error, t("toast.requestFailed")));
    },
  });
  const convertTaskMutation = useMutation({
    mutationFn: (title: string) =>
      createTask({
        title,
        source_memo_id: contextQuery.data?.memo.name ?? `memos/${memoId}`,
      }),
    onSuccess: () => {
      toast.success(t("toast.taskCreated"));
      void queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
    },
    onError: (error) =>
      toast.error(errorMessage(error, t("toast.taskCreateFailed"))),
  });
  const taskInteraction: MemoDetailTaskInteraction | undefined = contextQuery
    .data?.can_manage
    ? {
        onToggleTask: (lineIndex: number) =>
          toggleTaskMutation.mutate(lineIndex),
        onConvertTask: (_lineIndex: number, text: string) =>
          convertTaskMutation.mutate(text),
      }
    : undefined;

  return {
    contextQuery,
    relationCandidatesQuery,
    relatedQuery,
    relatedMemo,
    setRelatedMemo,
    shareMutation,
    revokeMutation,
    restoreMutation,
    relationMutation,
    taskInteraction,
  };
}
