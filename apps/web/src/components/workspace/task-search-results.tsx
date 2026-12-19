import { Link } from "@tanstack/react-router";
import { CheckCircle2Icon, CircleIcon, ListTodoIcon } from "lucide-react";
import type { Task } from "@/api";
import { formatScheduleDay } from "@/components/composer/composer-schedule-menu";
import { useI18n } from "@/i18n";
import { cn, stripResourceName } from "@/lib/utils";

/**
 * Task hits that join the keyword search results: matched client-side against
 * the shared ["tasks"] cache and linked into the calendar or project page.
 */
export function TaskSearchResults({ tasks }: { tasks: Task[] }) {
  const { t, locale } = useI18n();

  return (
    <div className="tone-card rounded-[var(--tone-radius-lg)] border border-tone-border bg-tone-card px-3.5 py-3 text-tone-ink shadow-[var(--tone-shadow-xs)]">
      <h2 className="flex items-center gap-1.5 text-xs font-medium text-tone-ink-muted">
        <ListTodoIcon className="size-3.5" />
        {t("search.taskResults")}
      </h2>
      <ul className="mt-1.5 flex flex-col divide-y divide-tone-border-subtle">
        {tasks.map((task) => (
          <li key={task.id}>
            <Link
              className="tone-focus flex min-h-11 items-center gap-2 rounded-[var(--tone-radius-sm)] py-1.5 text-sm text-tone-ink-secondary hover:text-tone-ink sm:min-h-0"
              search={{
                view: undefined,
                project: task.project_id
                  ? stripResourceName(task.project_id, "projects")
                  : undefined,
              }}
              to="/projects"
            >
              {task.status === "done" ? (
                <CheckCircle2Icon className="size-3.5 shrink-0" />
              ) : (
                <CircleIcon className="size-3.5 shrink-0" />
              )}
              <span
                className={cn(
                  "min-w-0 truncate",
                  task.status === "done" && "line-through",
                )}
              >
                {task.title}
              </span>
              {task.due_at && (
                <span className="tone-tabular ms-auto shrink-0 font-sans text-xs text-tone-ink-muted">
                  {formatScheduleDay(task.due_at.slice(0, 10), locale)}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
