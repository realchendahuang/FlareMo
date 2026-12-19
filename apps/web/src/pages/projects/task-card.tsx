import type { DraggableAttributes } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CalendarDaysIcon,
  CheckCircle2Icon,
  CheckIcon,
  CircleDotIcon,
  CircleIcon,
  FlagIcon,
  GripVerticalIcon,
  MoreHorizontalIcon,
  NotebookTextIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { type CSSProperties, useState } from "react";
import { toast } from "sonner";
import {
  deleteTask,
  restoreTask,
  type Task,
  type TaskStatus,
  updateTask,
} from "@/api";
import { formatScheduleDay } from "@/components/composer/composer-schedule-menu";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n";
import { todayKey } from "@/lib/calendar-date";
import { errorMessage } from "@/lib/error";
import { queryKeys } from "@/lib/query-keys";
import { cn, stripResourceName } from "@/lib/utils";
import {
  ADVANCE_KEY,
  ADVANCE_TARGET,
  COARSE_VISIBLE,
  MORE_BUTTON_CLASS,
  PRIORITY_BADGE,
  STATUS_COLUMNS,
} from "./constants";
import { patchTasksCache } from "./task-cache";
import { TaskFormDialog } from "./task-form-dialog";

export function StatusIcon({ status }: { status: TaskStatus }) {
  if (status === "done") {
    return <CheckCircle2Icon className="size-4 text-tone-ink-muted" />;
  }
  if (status === "in_progress") {
    return <CircleDotIcon className="size-4 text-tone-accent" />;
  }
  return <CircleIcon className="size-4 text-tone-ink-muted" />;
}

type DragHandleProps = {
  attributes: DraggableAttributes;
  listeners: ReturnType<typeof useSortable>["listeners"];
  setActivatorNodeRef: (element: HTMLElement | null) => void;
};

export function TaskCard({
  dragHandleProps,
  interactive = false,
  projectName,
  task,
  onMutated,
}: {
  dragHandleProps?: DragHandleProps;
  interactive?: boolean;
  projectName: string | null;
  task: Task;
  onMutated: () => void;
}) {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);

  // Optimistic status flips so slow connections still feel instant; the
  // board re-syncs from the server on settle.
  const updateMutation = useMutation({
    mutationFn: (input: Parameters<typeof updateTask>[1]) =>
      updateTask(stripResourceName(task.id, "tasks"), input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasks.all });
      const snapshots = queryClient.getQueriesData({
        queryKey: queryKeys.tasks.all,
      });
      const previousTasks = snapshots
        .flatMap(([, value]) =>
          value && typeof value === "object" && "tasks" in value
            ? ((value as { tasks?: Task[] }).tasks ?? [])
            : [],
        )
        .find((item) => item.id === task.id);
      const baseStatus = previousTasks?.status ?? task.status;
      const patch: Partial<Task> = { ...input };
      if (input.status === "done" && baseStatus !== "done") {
        patch.completed_at = new Date().toISOString();
      } else if (
        input.status !== undefined &&
        input.status !== "done" &&
        baseStatus === "done"
      ) {
        patch.completed_at = null;
      }
      queryClient.setQueriesData(
        { queryKey: queryKeys.tasks.all },
        (data: unknown) => patchTasksCache(data, task.id, patch),
      );
      return snapshots;
    },
    onSuccess: (_data, input) => {
      onMutated();
      // Completing a task ticks its line in the source memo on the server.
      if (task.source_memo_id && input.status !== undefined) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.memos.all });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.memoContext.all,
        });
      }
    },
    onError: (error, _input, snapshots) => {
      for (const [key, value] of snapshots ?? []) {
        queryClient.setQueryData(key, value);
      }
      toast.error(errorMessage(error, t("toast.taskUpdateFailed")));
    },
  });

  const restoreMutation = useMutation({
    mutationFn: () => restoreTask(stripResourceName(task.id, "tasks")),
    onSuccess: () => {
      toast.success(t("toast.restored"));
      onMutated();
    },
    onError: (error) =>
      toast.error(errorMessage(error, t("toast.requestFailed"))),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteTask(stripResourceName(task.id, "tasks")),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasks.all });
      const snapshots = queryClient.getQueriesData({
        queryKey: queryKeys.tasks.all,
      });
      queryClient.setQueriesData(
        { queryKey: queryKeys.tasks.all },
        (data: unknown) => patchTasksCache(data, task.id, null),
      );
      return snapshots;
    },
    onSuccess: () => {
      toast.success(t("toast.movedToTrash"), {
        action: {
          label: t("common.undo"),
          onClick: () => restoreMutation.mutate(),
        },
      });
      onMutated();
    },
    onError: (error, _input, snapshots) => {
      for (const [key, value] of snapshots ?? []) {
        queryClient.setQueryData(key, value);
      }
      toast.error(errorMessage(error, t("toast.taskDeleteFailed")));
    },
  });

  const changeStatus = (
    next: TaskStatus,
    messageKey: Parameters<typeof t>[0],
  ) => {
    const previousStatus = task.status;
    if (next === previousStatus) return;
    updateMutation.mutate(
      { status: next },
      {
        onSuccess: () =>
          toast.success(t(messageKey), {
            action: {
              label: t("common.undo"),
              onClick: () => updateMutation.mutate({ status: previousStatus }),
            },
          }),
      },
    );
  };

  const advance = () => {
    changeStatus(ADVANCE_TARGET[task.status], ADVANCE_KEY[task.status]);
  };

  const sourceMemoId = task.source_memo_id
    ? stripResourceName(task.source_memo_id, "memos")
    : null;
  const showUnassigned = !projectName && !task.project_id;
  const hasMeta = Boolean(projectName || showUnassigned || sourceMemoId);

  return (
    <>
      <Card className="group" size="sm">
        <CardContent className="flex flex-col gap-2">
          {/* Only when there is something to say: an empty meta row left a
              blank band above the title on every project board card. */}
          {hasMeta && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {projectName && (
                <span className="min-w-0 truncate text-xs text-tone-ink-muted">
                  {projectName}
                </span>
              )}
              {showUnassigned && (
                <span className="text-xs text-tone-ink-muted">
                  {t("projects.unassigned")}
                </span>
              )}
              {sourceMemoId && (
                <Link
                  className="tone-focus inline-flex items-center gap-1 rounded-[var(--tone-radius-sm)] text-xs text-tone-ink-muted hover:text-tone-ink"
                  params={{ memoId: sourceMemoId }}
                  title={t("projects.fromMemo")}
                  to="/memo/$memoId"
                >
                  <NotebookTextIcon className="size-3" />
                  {t("projects.fromMemo")}
                </Link>
              )}
            </div>
          )}
          <div className="flex items-start gap-2">
            <button
              aria-label={t(ADVANCE_KEY[task.status])}
              className="tone-focus relative mt-0.5 shrink-0 cursor-pointer rounded-[var(--tone-radius-sm)] text-tone-ink-muted motion-safe:transition-colors hover:text-tone-ink [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-3.5 [@media(pointer:coarse)]:after:content-['']"
              title={t(ADVANCE_KEY[task.status])}
              type="button"
              onClick={advance}
            >
              <StatusIcon status={task.status} />
            </button>
            <span
              className={
                "min-w-0 flex-1 text-sm " +
                (task.status === "done"
                  ? "text-tone-ink-muted line-through"
                  : "text-tone-ink")
              }
            >
              {task.title}
            </span>
            {interactive && dragHandleProps && (
              <button
                aria-label={task.title}
                className={cn(
                  "tone-focus relative mt-0.5 shrink-0 cursor-grab touch-none rounded-[var(--tone-radius-sm)] text-tone-ink-faint opacity-0 group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-3 [@media(pointer:coarse)]:after:content-['']",
                  COARSE_VISIBLE,
                )}
                ref={dragHandleProps.setActivatorNodeRef}
                type="button"
                {...dragHandleProps.attributes}
                {...dragHandleProps.listeners}
              >
                <GripVerticalIcon aria-hidden="true" className="size-3.5" />
              </button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    aria-label={t("common.more")}
                    className={cn(
                      MORE_BUTTON_CLASS,
                      "-my-1 -me-1 [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']",
                    )}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <MoreHorizontalIcon />
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{t("projects.setStatus")}</DropdownMenuLabel>
                {STATUS_COLUMNS.map((status) => {
                  const active = task.status === status;
                  return (
                    <DropdownMenuItem
                      aria-checked={active}
                      disabled={active}
                      key={status}
                      onClick={() => changeStatus(status, "toast.taskUpdated")}
                    >
                      <StatusIcon status={status} />
                      <span className="flex-1">
                        {t(`projects.status.${status}`)}
                      </span>
                      {active && <CheckIcon className="ms-2 size-3.5" />}
                    </DropdownMenuItem>
                  );
                })}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setEditing(true)}>
                  <PencilIcon data-icon="inline-start" />
                  {t("common.edit")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => deleteMutation.mutate()}
                >
                  <Trash2Icon data-icon="inline-start" />
                  {t("memo.moveToTrash")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {(task.priority !== "none" || task.due_at) && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {task.priority !== "none" && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-medium",
                    PRIORITY_BADGE[task.priority],
                  )}
                >
                  <FlagIcon aria-hidden="true" className="size-3" />
                  {t(`projects.priority.${task.priority}`)}
                </span>
              )}
              {task.due_at && (
                <span
                  className={cn(
                    "flex items-center gap-1 text-xs text-tone-ink-muted",
                    task.status !== "done" &&
                      task.due_at.slice(0, 10) < todayKey() &&
                      "text-[var(--tone-danger-ink)]",
                  )}
                >
                  <CalendarDaysIcon aria-hidden="true" className="size-3.5" />
                  {task.due_at.slice(0, 10) === todayKey()
                    ? t("composer.schedule.today")
                    : formatScheduleDay(task.due_at.slice(0, 10), locale)}
                </span>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <TaskFormDialog
        key={task.id}
        open={editing}
        task={task}
        onOpenChange={setEditing}
        onSaved={onMutated}
      />
    </>
  );
}

export function SortableTaskCard(props: {
  projectName: string | null;
  task: Task;
  onMutated: () => void;
}) {
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: props.task.id });
  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition: reduceMotion ? undefined : transition,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "rounded-[var(--tone-radius-lg)]",
        isDragging && "opacity-35",
      )}
    >
      <TaskCard
        {...props}
        dragHandleProps={{ attributes, listeners, setActivatorNodeRef }}
        interactive
      />
    </div>
  );
}
