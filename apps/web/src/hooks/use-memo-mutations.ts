import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import type { Share } from "@/api";
import {
  ApiError,
  createShare,
  deleteTag,
  hardDeleteMemo,
  renameTag,
  revokeShare,
  trashMemo,
  updateMemo,
} from "@/api";
import { useI18n } from "@/i18n";
import { errorMessage, isUntrustedOriginError } from "@/lib/error";
import {
  memoPatchFromUpdate,
  optimisticallyPatchMemo,
  prependOptimisticMemo,
  removeOptimisticMemo,
  restoreMemoSnapshot,
} from "@/lib/memo-cache";
import { createMemoWithAttachments } from "@/lib/memo-submission";
import { queryKeys } from "@/lib/query-keys";

export type InvalidateWorkspaceScope = {
  /** Timeline & semantic search lists (default true). */
  memos?: boolean;
  /** Activity heatmaps, counts, hourly stats & day slots (default true). */
  stats?: boolean;
  /** Sidebar tag tree (default true). */
  tags?: boolean;
  /** Task board & card badges (default true). */
  tasks?: boolean;
  /** Memo detail context & related memos (default true). */
  detail?: boolean;
};

/**
 * Shared workspace cache invalidation with optional surface scoping so narrow
 * mutations (e.g. toggling pin or visibility) avoid refetching unrelated
 * queries like tasks, tag hierarchy, or activity heatmaps.
 */
function invalidateWorkspaceQueries(
  queryClient: QueryClient,
  scope: InvalidateWorkspaceScope = {},
) {
  const {
    memos = true,
    stats = true,
    tags = true,
    tasks = true,
    detail = true,
  } = scope;
  const pending: Array<Promise<void>> = [];

  if (memos) {
    pending.push(
      queryClient.invalidateQueries({ queryKey: queryKeys.memos.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.semanticSearch.all }),
    );
  }
  if (stats) {
    pending.push(
      queryClient.invalidateQueries({ queryKey: queryKeys.memoStats.all }),
      // The time-horizon day/week/month/year views read their own stats
      // queries (60s staleTime); without these they would keep pre-mutation
      // heat colors after a write.
      queryClient.invalidateQueries({ queryKey: queryKeys.statsHourly.allDay }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.statsHourly.allMonth,
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.statsHourly.allWeek,
      }),
      queryClient.invalidateQueries({ queryKey: queryKeys.memoStatsYear.all }),
      // Day slots are a separate query family: without this the horizon kept
      // the pre-edit memo list for the selected day.
      queryClient.invalidateQueries({ queryKey: queryKeys.memosDaySlots.all }),
    );
  }
  if (tags) {
    pending.push(
      queryClient.invalidateQueries({ queryKey: queryKeys.tagHierarchy.all }),
    );
  }
  if (detail) {
    pending.push(
      queryClient.invalidateQueries({ queryKey: queryKeys.memoContext.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.memoRelated.all }),
    );
  }
  if (tasks) {
    pending.push(
      // Ticking a to-do line moves the task scheduled from it (server-side),
      // so the board and the memo badges must re-read.
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all }),
    );
  }

  return Promise.all(pending);
}

function useWorkspaceMutationHelpers() {
  const queryClient = useQueryClient();
  const { t } = useI18n();

  const invalidateWorkspace = useCallback(
    (scope?: InvalidateWorkspaceScope) =>
      invalidateWorkspaceQueries(queryClient, scope),
    [queryClient],
  );

  const handleMutationError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        toast.error(t("toast.accessRequired"));
        return;
      }
      // A 403 is not an expired session: reads keep working while writes are
      // refused. The common case is opening FlareMo from an address outside
      // FLAREMO_PUBLIC_URL / FLAREMO_TRUSTED_ORIGINS, which fails the Worker's
      // exact-Origin check on every cookie mutation.
      if (isUntrustedOriginError(error)) {
        toast.error(
          t("toast.untrustedOrigin", { origin: window.location.origin }),
        );
        return;
      }
      toast.error(errorMessage(error, t("toast.requestFailed")));
    },
    [t],
  );

  return { queryClient, t, invalidateWorkspace, handleMutationError };
}

/** Lightweight hook for WorkspaceComposer: avoids instantiating all 8 memo mutations. */
export function useCreateMemoMutation() {
  const { queryClient, invalidateWorkspace, handleMutationError } =
    useWorkspaceMutationHelpers();

  const { mutateAsync: createMemoAsync, isPending: isCreatingMemo } =
    useMutation({
      mutationFn: createMemoWithAttachments,
      onMutate: (input) => prependOptimisticMemo(queryClient, input),
      onError: (_error, _input, optimisticId) => {
        // Roll the optimistic card back, then still refresh: a memo can be
        // created before one of its attachment uploads loses the network
        // response, so the durable memo must not stay hidden.
        if (typeof optimisticId === "string") {
          removeOptimisticMemo(queryClient, optimisticId);
        }
        void invalidateWorkspace();
      },
      onSuccess: () => {
        void invalidateWorkspace();
      },
    });

  return { createMemoAsync, isCreatingMemo, handleMutationError };
}

/** Lightweight hook for WorkspaceShell: tag mutations & shared invalidation only. */
export function useTagMutations() {
  const { t, invalidateWorkspace, handleMutationError } =
    useWorkspaceMutationHelpers();

  const renameTagMutation = useMutation({
    mutationFn: renameTag,
    onSuccess: (_data, variables) => {
      toast.success(t("toast.updated"), {
        action: {
          label: t("common.undo"),
          onClick: () => {
            void renameTag({ from: variables.to, to: variables.from })
              .then(() => {
                toast.success(t("toast.restored"));
                return invalidateWorkspace({ tasks: false });
              })
              .catch(handleMutationError);
          },
        },
      });
    },
    onError: (error) => {
      handleMutationError(error);
    },
    onSettled: () => void invalidateWorkspace({ tasks: false }),
  });

  const deleteTagMutation = useMutation({
    mutationFn: deleteTag,
    onError: (error) => {
      handleMutationError(error);
    },
    onSuccess: () => toast.success(t("explorer.tagDeleted")),
    onSettled: () => void invalidateWorkspace({ tasks: false }),
  });

  return {
    deleteTagMutation,
    handleMutationError,
    invalidateWorkspace,
    renameTagMutation,
  };
}

/**
 * All memo mutations (create, trash/restore/update/hard-delete, share, tag
 * rename/delete) plus the optimistic ["memos"] cache patching they share and
 * the workspace invalidation helper reused by import flows.
 */
export function useMemoMutations() {
  const { queryClient, t, invalidateWorkspace, handleMutationError } =
    useWorkspaceMutationHelpers();
  const [sharesByMemo, setSharesByMemo] = useState<Map<string, Share>>(
    new Map(),
  );

  const { createMemoAsync, isCreatingMemo } = useCreateMemoMutation();
  const { deleteTagMutation, renameTagMutation } = useTagMutations();

  const trashMutation = useMutation({
    mutationFn: trashMemo,
    onMutate: (id) =>
      optimisticallyPatchMemo(queryClient, id, { state: "trashed" }),
    onSuccess: (_data, id) => {
      toast.success(t("toast.movedToTrash"), {
        action: {
          label: t("common.undo"),
          onClick: () => {
            restoreMutation.mutate(id);
          },
        },
      });
    },
    onError: (error, _id, snapshot) => {
      restoreMemoSnapshot(queryClient, snapshot);
      handleMutationError(error);
    },
    onSettled: () => void invalidateWorkspace(),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => updateMemo(id, { status: "normal" }),
    onMutate: (id) =>
      optimisticallyPatchMemo(queryClient, id, { state: "normal" }),
    onSuccess: () => {
      toast.success(t("toast.restored"));
    },
    onError: (error, _id, snapshot) => {
      restoreMemoSnapshot(queryClient, snapshot);
      handleMutationError(error);
    },
    onSettled: () => void invalidateWorkspace(),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: Parameters<typeof updateMemo>[1];
    }) => updateMemo(id, input),
    onMutate: ({ id, input }) =>
      optimisticallyPatchMemo(queryClient, id, memoPatchFromUpdate(input)),
    onSuccess: (_data, variables) => {
      if (variables.input.status === "archived") {
        toast.success(t("memo.stateArchived"), {
          action: {
            label: t("common.undo"),
            onClick: () => {
              updateMutation.mutate({
                id: variables.id,
                input: { status: "normal" },
              });
            },
          },
        });
      } else {
        toast.success(t("toast.updated"));
      }
    },
    onError: (error, _variables, snapshot) => {
      restoreMemoSnapshot(queryClient, snapshot);
      handleMutationError(error);
    },
    onSettled: (_data, _error, variables) => {
      const { content, status, visibility, payload } = variables.input;
      const isPinOnly =
        content === undefined &&
        status === undefined &&
        visibility === undefined &&
        payload === undefined;
      if (isPinOnly) {
        void invalidateWorkspace({ stats: false, tags: false, tasks: false });
        return;
      }
      const isVisibilityOnly =
        content === undefined && status === undefined && payload === undefined;
      if (isVisibilityOnly) {
        void invalidateWorkspace({ tags: false, tasks: false });
        return;
      }
      void invalidateWorkspace();
    },
  });

  const hardDeleteMutation = useMutation({
    mutationFn: hardDeleteMemo,
    onMutate: (id) => optimisticallyPatchMemo(queryClient, id, null),
    onSuccess: () => {
      toast.success(t("toast.deleted"));
    },
    onError: (error, _id, snapshot) => {
      restoreMemoSnapshot(queryClient, snapshot);
      handleMutationError(error);
    },
    onSettled: () => void invalidateWorkspace(),
  });

  const shareMutation = useMutation({
    mutationFn: createShare,
    onSuccess: (share) => {
      setSharesByMemo((current) => new Map(current).set(share.memo, share));
      toast.success(t("toast.shareCreated"));
    },
    onError: handleMutationError,
  });

  // Visibility demoted from public: the link must not outlive the permission.
  const revokeShareMutation = useMutation({
    mutationFn: revokeShare,
    onSuccess: (_share, shareId) => {
      setSharesByMemo((current) => {
        const next = new Map(current);
        for (const [memoName, share] of current) {
          if (share.id === shareId) next.delete(memoName);
        }
        return next;
      });
    },
    onError: handleMutationError,
  });

  return {
    createMemoAsync,
    isCreatingMemo,
    deleteTagMutation,
    handleMutationError,
    hardDeleteMutation,
    invalidateWorkspace,
    renameTagMutation,
    restoreMutation,
    revokeShareMutation,
    sharesByMemo,
    shareMutation,
    trashMutation,
    updateMutation,
  };
}
