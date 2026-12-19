import { useMutation } from "@tanstack/react-query";
import { Maximize2Icon, PlusIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { createTask, type Project } from "@/api";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { useI18n } from "@/i18n";
import { addDays, todayKey } from "@/lib/calendar-date";
import { errorMessage } from "@/lib/error";
import type { TaskView } from "@/lib/task-views";

/**
 * One line at the top of every list: type, Enter, done. The task lands where
 * the author is looking: in the open project, or due today / tomorrow in the
 * matching view, so it never vanishes from the list it was typed into.
 */
export function QuickAddTask({
  project,
  view,
  resetKey = 0,
  onCreated,
  onExpand,
}: {
  project: Project | null;
  view: TaskView;
  /** Bumped after the expanded task form saves, clearing the retained draft. */
  resetKey?: number;
  onCreated: () => void;
  /** Open the full task form (notes, priority, project) with what was typed. */
  onExpand: (draft: { title: string; dueAt?: string }) => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  useEffect(() => {
    if (resetKey > 0) setTitle("");
  }, [resetKey]);
  const due =
    project || view === "all"
      ? undefined
      : view === "today"
        ? todayKey()
        : addDays(todayKey(), 1);

  const mutation = useMutation({
    mutationFn: (value: string) =>
      createTask({
        title: value,
        ...(project ? { project_id: project.id } : {}),
        ...(due ? { due_at: due } : {}),
      }),
    onSuccess: () => {
      setTitle("");
      onCreated();
    },
    onError: (error) =>
      toast.error(errorMessage(error, t("toast.taskCreateFailed"))),
  });

  const hint = project
    ? t("projects.quickAdd.inProject", { name: project.name })
    : view === "today"
      ? t("projects.quickAdd.today")
      : view === "upcoming"
        ? t("projects.quickAdd.tomorrow")
        : t("projects.quickAdd.inbox");

  return (
    <form
      className="mb-3"
      onSubmit={(event) => {
        event.preventDefault();
        const value = title.trim();
        if (!value || mutation.isPending) return;
        mutation.mutate(value);
      }}
    >
      <InputGroup className="h-10 bg-tone-card">
        <InputGroupAddon align="inline-start" className="ps-3">
          <PlusIcon aria-hidden="true" className="size-4 text-tone-ink-muted" />
        </InputGroupAddon>
        <InputGroupInput
          aria-label={t("projects.quickAdd.label")}
          className="h-full px-1 text-base md:text-sm"
          disabled={mutation.isPending}
          placeholder={t("projects.quickAdd.placeholder")}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              (event.nativeEvent.isComposing || event.keyCode === 229)
            ) {
              event.preventDefault();
            }
          }}
        />
        <InputGroupAddon align="inline-end" className="gap-2 pe-1.5">
          <span className="hidden shrink-0 text-xs font-normal text-tone-ink-muted sm:inline">
            {hint}
          </span>
          {/* The page's only "new task" entry besides this line: the full form,
              for notes, priority or another project. */}
          <InputGroupButton
            aria-label={t("projects.newTask")}
            className="size-7 text-tone-ink-muted hover:text-tone-ink [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
            size="icon-sm"
            title={t("projects.newTask")}
            type="button"
            variant="ghost"
            onClick={() => {
              onExpand({ title: title.trim(), dueAt: due });
            }}
          >
            <Maximize2Icon className="size-3.5" />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
