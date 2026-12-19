import type { DataTaskDto } from "@flaremo/contracts";
import {
  type UseQueryResult,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { DownloadIcon, RefreshCcwIcon, UploadIcon } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { createImportTask, downloadExportJson, retryImportTask } from "@/api";
import { QueryErrorState } from "@/components/query-error-state";
import {
  SettingsRow,
  SettingsSectionGroup,
} from "@/components/settings-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { type TranslationKey, useI18n } from "@/i18n";
import { errorMessage } from "@/lib/error";

type TransferPanelProps = {
  createExportIsPending: boolean;
  dataTasksQuery: UseQueryResult<{ tasks: DataTaskDto[] }, Error>;
  retryExportIsPending: boolean;
  t: (key: TranslationKey) => string;
  onCreateExport: () => void;
  onRetryExport: () => void;
};

export function TransferPanel({
  createExportIsPending,
  dataTasksQuery,
  retryExportIsPending,
  t,
  onCreateExport,
  onRetryExport,
}: TransferPanelProps) {
  const importMutation = useImportBundle();
  const importInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  // The prop form of `t` is unbound; interpolation needs the hook's variant.
  const { t: translate } = useI18n();
  const retryImportMutation = useMutation({
    mutationFn: retryImportTask,
    onSuccess: ({ task, result }) => {
      if (task.status === "succeeded") {
        toast.success(
          translate("toast.importDone", { count: result.imported_memos }),
        );
      } else {
        toast.error(
          translate("toast.importFailed", {
            message: task.error_message ?? task.status,
          }),
        );
      }
      void queryClient.invalidateQueries();
    },
    onError: (error) => {
      toast.error(
        errorMessage(error, translate("toast.importFailed", { message: "" })),
      );
    },
  });

  return (
    <div className="tone-stack flex flex-col gap-5">
      {/* The section is "import & export": both directions start here, the
          import used to live only in the sidebar's user menu. */}
      <SettingsSectionGroup>
        <SettingsRow
          icon={DownloadIcon}
          label={t("transfer.newExport")}
          action={
            <Button
              loading={createExportIsPending}
              size="sm"
              type="button"
              variant="outline"
              onClick={onCreateExport}
            >
              {t("common.export")}
            </Button>
          }
        />
        <SettingsRow
          icon={UploadIcon}
          label={t("transfer.import")}
          action={
            <Button
              loading={importMutation.isPending}
              size="sm"
              type="button"
              variant="outline"
              onClick={() => importInputRef.current?.click()}
            >
              {t("common.import")}
            </Button>
          }
        />
      </SettingsSectionGroup>
      <input
        accept="application/json"
        aria-hidden="true"
        className="hidden"
        ref={importInputRef}
        tabIndex={-1}
        type="file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) importMutation.mutate(file);
        }}
      />

      <SettingsSectionGroup>
        {dataTasksQuery.isLoading ? (
          <div className="p-4">
            <Skeleton className="h-16 w-full" />
          </div>
        ) : dataTasksQuery.isError ? (
          <QueryErrorState
            className="min-h-40 py-6 text-tone-ink-muted"
            isRetrying={dataTasksQuery.isFetching}
            onRetry={() => void dataTasksQuery.refetch()}
          />
        ) : dataTasksQuery.data?.tasks.length === 0 ? (
          <Empty className="min-h-36 py-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <DownloadIcon />
              </EmptyMedia>
              <EmptyTitle>{t("transfer.empty")}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col divide-y divide-tone-border-subtle">
            {dataTasksQuery.data?.tasks.map((task) => (
              <div
                key={task.id}
                className="flex items-center justify-between gap-3 px-3.5 py-3 transition-colors hover:bg-tone-hover/60"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-tone-ink">
                      {task.kind === "export"
                        ? t("transfer.export")
                        : t("transfer.import")}
                    </p>
                    <Badge
                      variant={
                        task.status === "succeeded"
                          ? "secondary"
                          : task.status === "failed"
                            ? "destructive"
                            : "outline"
                      }
                    >
                      {t(`transfer.status.${task.status}`)}
                    </Badge>
                  </div>
                  {task.status !== "succeeded" && task.phase && (
                    <div className="mt-0.5 truncate text-[13px] text-tone-ink-muted">
                      {task.phase}
                    </div>
                  )}
                  {task.status === "failed" && task.error_message && (
                    <div className="mt-1 line-clamp-2 text-[13px] text-[var(--tone-danger-ink)]">
                      {task.error_message}
                    </div>
                  )}
                  {task.progress_total > 0 && (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-tone-subtle">
                        <div
                          className="h-full w-full origin-start rounded-full bg-tone-accent motion-safe:transition-transform"
                          style={{
                            transform: `scaleX(${Math.min(1, task.progress_done / task.progress_total)})`,
                          }}
                        />
                      </div>
                      <span className="tone-tabular text-[13px] text-tone-ink-muted">
                        {task.progress_done}/{task.progress_total}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {task.status === "succeeded" && task.kind === "export" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void downloadExportJson(task.id)
                          .then((blob) => {
                            const url = URL.createObjectURL(blob);
                            const anchor = document.createElement("a");
                            anchor.href = url;
                            anchor.download = `flaremo-export-${task.id}.json`;
                            anchor.click();
                            setTimeout(() => URL.revokeObjectURL(url), 1000);
                          })
                          .catch((error) => {
                            toast.error(
                              errorMessage(
                                error,
                                translate("toast.requestFailed"),
                              ),
                            );
                          })
                      }
                    >
                      <DownloadIcon
                        data-icon="inline-start"
                        className="size-3.5"
                      />
                      {t("transfer.download")}
                    </Button>
                  )}
                  {task.status === "failed" && task.kind === "export" && (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={retryExportIsPending}
                      onClick={onRetryExport}
                    >
                      <RefreshCcwIcon
                        data-icon="inline-start"
                        className="size-3.5"
                      />
                      {t("transfer.retry")}
                    </Button>
                  )}
                  {task.status === "failed" && task.kind === "import" && (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={
                        retryImportMutation.isPending &&
                        retryImportMutation.variables === task.id
                      }
                      disabled={retryImportMutation.isPending}
                      onClick={() => retryImportMutation.mutate(task.id)}
                    >
                      <RefreshCcwIcon
                        data-icon="inline-start"
                        className="size-3.5"
                      />
                      {t("transfer.retry")}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </SettingsSectionGroup>
    </div>
  );
}

/** Reads a Memos/FlareMo JSON bundle and imports it, the same request the
 *  user menu's import sends; on success every cached view is refetched since
 *  an import can touch memos, tags, stats and the task list at once. */
function useImportBundle() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      let bundle: unknown;
      try {
        bundle = JSON.parse(await file.text()) as unknown;
      } catch {
        throw new Error(t("toast.invalidImport"));
      }
      return createImportTask({ bundle });
    },
    onSuccess: ({ task, result }) => {
      if (task.status !== "succeeded") {
        toast.error(
          t("toast.importFailed", {
            message: task.error_message ?? task.status,
          }),
        );
      } else {
        toast.success(t("toast.importDone", { count: result.imported_memos }));
      }
      void queryClient.invalidateQueries();
    },
    onError: (error) => {
      const message = errorMessage(error, "");
      toast.error(
        message === t("toast.invalidImport")
          ? message
          : t("toast.importFailed", { message }),
      );
      // The request failed but its task row may still exist with a rollback
      // checkpoint, ready to retry from the list below.
      void queryClient.invalidateQueries();
    },
  });
}
