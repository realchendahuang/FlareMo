import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleAlertIcon, ClockIcon } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { getTaskReminderCounts } from "@/api";
import { useI18n } from "@/i18n";
import { todayKey } from "@/lib/calendar-date";
import { queryKeys } from "@/lib/query-keys";

// Reminders shown above the time horizon in the explorer: open tasks due today
// or overdue. Deep-links straight to /projects where the user can manage and
// resolve them.

function useOpenTasks(today: string) {
  const query = useQuery({
    queryKey: queryKeys.tasks.reminders(today),
    queryFn: () => getTaskReminderCounts(today),
    staleTime: 60_000,
  });
  return {
    dueToday: query.data?.due_today ?? 0,
    overdue: query.data?.overdue ?? 0,
  };
}

export function MiniCalendarReminders() {
  const { t } = useI18n();
  const today = useMemo(() => todayKey(), []);
  const { dueToday, overdue } = useOpenTasks(today);

  if (dueToday <= 0 && overdue <= 0) return null;
  // One quiet line per reminder, styled like a sidebar row with a 1.5px linear
  // icon instead of a status dot.
  return (
    <div className="-mx-1 mb-2 flex flex-col">
      {dueToday > 0 && (
        <ReminderLink
          icon={
            <ClockIcon
              aria-hidden="true"
              className="size-3.5 shrink-0 text-tone-ink-muted"
              strokeWidth={1.5}
            />
          }
          testId="mini-calendar-today-notice"
        >
          {t("calendar.overdueToday", { count: dueToday })}
        </ReminderLink>
      )}
      {overdue > 0 && (
        <ReminderLink
          icon={
            <CircleAlertIcon
              aria-hidden="true"
              className="size-3.5 shrink-0 text-[var(--tone-danger-ink)]"
              strokeWidth={1.5}
            />
          }
        >
          {t("calendar.overdueCount", { count: overdue })}
        </ReminderLink>
      )}
    </div>
  );
}

function ReminderLink({
  children,
  icon,
  testId,
}: {
  children: ReactNode;
  icon: ReactNode;
  testId?: string;
}) {
  return (
    <Link
      className="tone-focus flex h-7 items-center gap-2 rounded-[var(--tone-radius-sm)] px-2.5 text-xs text-tone-ink-secondary motion-safe:transition-colors motion-safe:duration-150 hover:bg-tone-hover hover:text-tone-ink [@media(any-pointer:coarse)]:min-h-11"
      data-testid={testId}
      search={{ view: "today" }}
      to="/projects"
    >
      {icon}
      <span className="min-w-0 truncate">{children}</span>
    </Link>
  );
}
