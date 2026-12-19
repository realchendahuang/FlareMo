import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArchiveIcon,
  CalendarDaysIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  FileTextIcon,
  HashIcon,
  LayoutGridIcon,
  ListChecksIcon,
  MoreHorizontalIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import {
  memo,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { MemoSpace, MemoStatsResponse, TagHierarchyNode } from "@/api";
import { MiniCalendarReminders } from "@/components/flaremo-mini-calendar-panel";
import { FlareMoTimeHorizon } from "@/components/flaremo-time-horizon";
import { NAV_ACTIVE_CLASS, NAV_ITEM_CLASS } from "@/components/nav-item-styles";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n";
import { currentStreak } from "@/lib/activity";
import { TIMELINE_SEARCH } from "@/lib/timeline-search";
import { cn } from "@/lib/utils";

export type ExplorerView = "all" | "archived" | "trashed";

type FlareMoExplorerProps = {
  activeTag?: string;
  footer?: ReactNode;
  /** Top-left slot (the member menu trigger). Branding lives in the favicon
   * and share pages, not here. */
  header?: ReactNode;
  /** Top-right slot (e.g. the desktop collapse-sidebar button). */
  headerAction?: ReactNode;
  /** The panel has scrolled: draw the header hairline, like the page header. */
  headerScrolled?: boolean;
  hierarchy: TagHierarchyNode[];
  hierarchyPending?: boolean;
  stats: MemoStatsResponse;
  statsError: boolean;
  tagsError: boolean;
  /** Viewer's IANA zone + space scope: the year view anchors its own stats
   * query with them (issue #144). */
  timeZone: string;
  space?: MemoSpace;
  untagged?: boolean;
  onDeleteTag: (tag: string) => void;
  onRenameTag: (from: string, to: string) => void;
  onRetryStats: () => void;
  onRetryTags: () => void;
  onTagChange: (tag?: string) => void;
  onUntaggedChange: (untagged: boolean) => void;
  /** Jump the timeline to a heatmap day (mini strip + stats). */
  onDaySelect?: (date: string) => void;
  onNavigate?: () => void;
};

const NAV_ITEM = NAV_ITEM_CLASS;
const NAV_ACTIVE = { className: NAV_ACTIVE_CLASS };

function ExplorerLoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div
      className="flex items-center gap-2 rounded-[var(--tone-radius-md)] border border-tone-border bg-tone-subtle px-2.5 py-2 text-xs text-[var(--tone-danger-ink)]"
      role="alert"
    >
      <CircleAlertIcon className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1 text-start">
        {t("explorer.loadFailed")}
      </span>
      <Button
        className="relative h-6 px-1.5 text-xs text-[var(--tone-danger-ink)] hover:bg-tone-hover hover:text-[var(--tone-danger-ink)] [@media(any-pointer:coarse)]:after:absolute [@media(any-pointer:coarse)]:after:-inset-2.5"
        onClick={onRetry}
        size="xs"
        type="button"
        variant="ghost"
      >
        {t("common.retry")}
      </Button>
    </div>
  );
}

export const FlareMoExplorer = memo(function FlareMoExplorer({
  activeTag,
  footer,
  header,
  headerAction,
  headerScrolled = false,
  hierarchy,
  hierarchyPending = false,
  stats,
  statsError,
  tagsError,
  timeZone,
  space,
  untagged = false,
  onDeleteTag,
  onRenameTag,
  onRetryStats,
  onRetryTags,
  onTagChange,
  onUntaggedChange,
  onDaySelect,
  onNavigate,
}: FlareMoExplorerProps) {
  const { t } = useI18n();
  const inReview = useRouterState({
    select: (state) => state.location.pathname.startsWith("/review/"),
  });
  // Memos, archive and trash are one route told apart by `?view=`, so the
  // three rows match on that instead of the router's exact-search rule.
  const timelineView = useRouterState({
    select: (state) => {
      if (state.location.pathname !== "/") return null;
      const view = (state.location.search as { view?: ExplorerView }).view;
      return view ?? "all";
    },
  });
  const streak = useMemo(() => currentStreak(stats.activity), [stats.activity]);

  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  return (
    <div className="flex min-h-full flex-col px-3 pb-4 text-sm">
      {/* Sticky so the account menu stays reachable when the tag list runs
          past the viewport. Same geometry as the page header beside it — 56px
          row plus a 1px edge, content centered — so the account row and the
          page title share one baseline, and the edge appears on scroll just
          like the page header's does. `-mx-3 px-4` covers the column's
          gutters so scrolled content passes behind the row. */}
      <header
        className={cn(
          "sticky top-0 z-[var(--tone-z-sticky)] -mx-3 mb-1 box-content flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-tone-bg px-4 motion-safe:transition-[border-color,box-shadow] motion-safe:duration-200",
          headerScrolled
            ? "border-tone-border shadow-[var(--tone-shadow-xs)]"
            : "border-transparent",
        )}
      >
        {header}
        {headerAction}
      </header>

      <section className="mb-3 px-1">
        {statsError ? (
          <ExplorerLoadError onRetry={onRetryStats} />
        ) : (
          <div className="tone-surface grid grid-cols-3 divide-x divide-tone-border rounded-[var(--tone-radius-lg)] border border-tone-border bg-tone-card py-2.5 shadow-[var(--tone-shadow-xs)]">
            <StatCell
              label={t("explorer.records")}
              value={stats.counts.total}
            />
            <StatCell label={t("explorer.tags")} value={stats.tags.length} />
            <StatCell label={t("explorer.streak")} value={streak} />
          </div>
        )}
      </section>

      <section className="mb-2 px-1">
        <MiniCalendarReminders />
        {!statsError && (
          <FlareMoTimeHorizon
            hoveredDate={hoveredDate}
            space={space}
            stats={stats}
            timeZone={timeZone}
            streak={streak}
            onDaySelect={onDaySelect}
            onHoverDate={setHoveredDate}
            onNavigate={onNavigate}
          />
        )}
      </section>

      <nav
        aria-label={t("sidebar.navigation")}
        className="mt-3 flex flex-col gap-0.5"
      >
        <Link
          aria-current={timelineView === "all" ? "page" : undefined}
          className={cn(NAV_ITEM, timelineView === "all" && NAV_ACTIVE_CLASS)}
          onClick={onNavigate}
          search={{ ...TIMELINE_SEARCH }}
          to="/"
        >
          <LayoutGridIcon />
          <span className="min-w-0 flex-1 truncate">{t("nav.allMemos")}</span>
        </Link>
        {/* One entry for both ways of looking back; the page header
            switches between "on this day" and the random walk. */}
        <Link
          aria-current={inReview ? "page" : undefined}
          className={cn(NAV_ITEM, inReview && NAV_ACTIVE_CLASS)}
          onClick={onNavigate}
          to="/review/daily"
        >
          <CalendarDaysIcon />
          <span className="min-w-0 flex-1 truncate">{t("nav.review")}</span>
        </Link>
        <Link
          activeProps={NAV_ACTIVE}
          className={NAV_ITEM}
          onClick={onNavigate}
          to="/projects"
        >
          <ListChecksIcon />
          <span className="min-w-0 flex-1 truncate">{t("nav.projects")}</span>
        </Link>
        <Link
          activeProps={NAV_ACTIVE}
          className={NAV_ITEM}
          onClick={onNavigate}
          to="/articles"
        >
          <FileTextIcon />
          <span className="min-w-0 flex-1 truncate">{t("nav.articles")}</span>
        </Link>
      </nav>

      <section className="mt-4 flex flex-col gap-0.5">
        <h3 className="px-2.5 pb-1 text-xs font-medium text-tone-ink-muted">
          {t("explorer.tags")}
        </h3>
        {/* With no tags at all, "untagged" would just repeat "all memos". */}
        {(hierarchyPending || hierarchy.length > 0 || untagged) && (
          <Button
            aria-pressed={untagged}
            className={cn(
              "h-7 w-full justify-start gap-2.5 rounded-[var(--tone-radius-sm)] border ps-2.5 pe-1 text-[13px] font-normal [@media(any-pointer:coarse)]:min-h-11",
              untagged
                ? "border-tone-border bg-tone-surface font-medium text-tone-ink shadow-[var(--tone-shadow-xs)] hover:bg-tone-surface [&>svg]:text-tone-accent-ink"
                : "border-transparent text-tone-ink-secondary hover:bg-tone-hover hover:text-tone-ink",
            )}
            type="button"
            variant="ghost"
            onClick={() => {
              onUntaggedChange(!untagged);
              onNavigate?.();
            }}
          >
            <HashIcon className="size-4 shrink-0 text-tone-ink-faint" />
            <span className="truncate">{t("explorer.untagged")}</span>
          </Button>
        )}
        {tagsError ? (
          <ExplorerLoadError onRetry={onRetryTags} />
        ) : hierarchyPending ? (
          // Loading state, not the empty state: flashing「无标签」before the
          // real tree expands reads as data loss. Hold a few ghost rows.
          <div aria-hidden="true" className="flex flex-col gap-1.5">
            <Skeleton className="h-5 w-3/5" />
            <Skeleton className="ms-4 h-5 w-2/5" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        ) : hierarchy.length > 0 ? (
          <TagTree
            activeTag={activeTag}
            nodes={hierarchy}
            onDeleteTag={onDeleteTag}
            onRenameTag={onRenameTag}
            onTagChange={onTagChange}
            onNavigate={onNavigate}
          />
        ) : (
          <div className="px-2.5 text-xs/relaxed text-tone-ink-muted">
            {t("explorer.noTags")}
          </div>
        )}
      </section>
      {/* Places notes go when they leave the timeline. Low-frequency, so
          they sink to the bottom of the panel instead of sitting among the
          modules; they are pages to visit, not filters on the timeline. */}
      <nav
        aria-label={t("sidebar.storage")}
        className="mt-auto flex flex-col gap-0.5 pt-6"
      >
        {(
          [
            ["archived", ArchiveIcon, t("view.archive")],
            ["trashed", Trash2Icon, t("view.trash")],
          ] as const
        ).map(([view, Icon, label]) => (
          <Link
            aria-current={timelineView === view ? "page" : undefined}
            className={cn(NAV_ITEM, timelineView === view && NAV_ACTIVE_CLASS)}
            key={view}
            onClick={onNavigate}
            search={{ ...TIMELINE_SEARCH, view }}
            to="/"
          >
            <Icon />
            <span className="min-w-0 flex-1 truncate">{label}</span>
          </Link>
        ))}
      </nav>
      {footer && <div className="px-1 pt-5 pb-1">{footer}</div>}
    </div>
  );
});

type TagTreeProps = {
  activeTag?: string;
  nodes: TagHierarchyNode[];
  onDeleteTag: (tag: string) => void;
  onRenameTag: (from: string, to: string) => void;
  onTagChange: (tag?: string) => void;
  onNavigate?: () => void;
};

const TAG_COLLAPSED_STORAGE_KEY = "flaremo.explorer.collapsedTags";

function readCollapsedTags(): Set<string> {
  try {
    const stored = localStorage.getItem(TAG_COLLAPSED_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch {
    // Best-effort storage fallback
  }
  return new Set();
}

function TagTree({
  activeTag,
  nodes,
  onDeleteTag,
  onRenameTag,
  onTagChange,
  onNavigate,
}: TagTreeProps) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState<Set<string>>(readCollapsedTags);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const toggle = (name: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      try {
        localStorage.setItem(
          TAG_COLLAPSED_STORAGE_KEY,
          JSON.stringify(Array.from(next)),
        );
      } catch {
        // Ignore quota/private mode errors
      }
      return next;
    });

  const renderNode = (node: TagHierarchyNode, depth: number) => {
    const name = node.name;
    const hasChildren = node.children.length > 0;
    const isCollapsed = collapsed.has(name);
    const isActive = activeTag === name;
    const label = name.split("/").at(-1) ?? name;

    if (editing === name) {
      return (
        <div className="flex flex-col" key={name}>
          <TagRenameInput
            depth={depth}
            from={name}
            onCancel={() => setEditing(null)}
            onSave={(to) => {
              onRenameTag(name, to);
              setEditing(null);
            }}
          />
          {hasChildren && !isCollapsed && (
            <div className="flex flex-col">
              {node.children.map((child) => renderNode(child, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-col" key={name}>
        <div
          className={cn(
            "group relative flex h-7 items-center gap-1 rounded-[var(--tone-radius-sm)] border pe-1 text-[13px] motion-safe:transition-colors motion-safe:duration-150 [@media(any-pointer:coarse)]:min-h-11",
            isActive
              ? "border-tone-border bg-tone-surface font-medium text-tone-ink shadow-[var(--tone-shadow-xs)]"
              : "border-transparent text-tone-ink-secondary hover:bg-tone-hover hover:text-tone-ink",
          )}
          style={{ paddingInlineStart: `${0.625 + depth * 0.875}rem` }}
        >
          <button
            aria-pressed={isActive}
            className="tone-focus flex min-w-0 flex-1 items-center gap-2.5 rounded-[var(--tone-radius-sm)] text-start after:absolute after:inset-0 after:rounded-[var(--tone-radius-sm)]"
            type="button"
            onClick={() => {
              onTagChange(isActive ? undefined : name);
              onNavigate?.();
            }}
          >
            <HashIcon className="size-4 shrink-0 text-tone-ink-faint" />
            <span className="truncate">{label}</span>
          </button>
          {hasChildren && (
            <Button
              aria-expanded={!isCollapsed}
              aria-label={
                isCollapsed ? t("explorer.expand") : t("explorer.collapse")
              }
              className="relative z-10 size-5 shrink-0 text-tone-ink-faint hover:text-tone-ink [@media(any-pointer:coarse)]:after:absolute [@media(any-pointer:coarse)]:after:-inset-2.5"
              size="icon-xs"
              type="button"
              variant="ghost"
              onClick={() => toggle(name)}
            >
              <ChevronRightIcon
                className={cn(
                  "size-3.5 motion-safe:transition-transform motion-safe:duration-150 rtl:-scale-x-100",
                  !isCollapsed && "rotate-90",
                )}
              />
            </Button>
          )}
          {/* Count and menu share the trailing slot, like project rows on the
              to-do page: the menu takes over on hover and stays on touch. */}
          {node.count > 0 && (
            <span className="tone-tabular min-w-5 shrink-0 text-end text-xs text-tone-ink-muted group-focus-within:invisible group-hover:invisible [@media(pointer:coarse)]:invisible">
              {node.count}
            </span>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  aria-label={t("common.more")}
                  className="absolute end-1 top-1/2 z-10 size-5 -translate-y-1/2 text-tone-ink-muted opacity-0 hover:text-tone-ink focus-visible:opacity-100 group-hover:opacity-100 data-[popup-open]:opacity-100 [@media(any-pointer:coarse)]:opacity-100 [@media(any-pointer:coarse)]:after:absolute [@media(any-pointer:coarse)]:after:-inset-2.5"
                  size="icon-xs"
                  type="button"
                  variant="ghost"
                >
                  <MoreHorizontalIcon className="size-3.5" />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setEditing(name)}>
                <PencilIcon data-icon="inline-start" />
                {t("explorer.renameTag")}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setDeleteTarget(name)}
              >
                <Trash2Icon data-icon="inline-start" />
                {t("explorer.deleteTag")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {hasChildren && !isCollapsed && (
          <div className="flex flex-col motion-safe:animate-fade">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="flex flex-col gap-0.5">
        {nodes.map((n) => renderNode(n, 0))}
      </div>
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("explorer.deleteTag")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("explorer.tagDeleteConfirm", { tag: deleteTarget ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleteTarget) onDeleteTag(deleteTarget);
              }}
            >
              {t("explorer.deleteTag")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function TagRenameInput({
  depth,
  from,
  onCancel,
  onSave,
}: {
  depth: number;
  from: string;
  onCancel: () => void;
  onSave: (to: string) => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(from);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.select();
  }, []);

  // Renaming rewrites every memo carrying the tag, so only Enter commits;
  // Escape or clicking away leaves the tag as it was.
  return (
    <form
      className="flex h-7 items-center"
      style={{ paddingInlineStart: `${0.25 + depth * 0.875}rem` }}
      onSubmit={(event) => {
        event.preventDefault();
        const to = value.trim();
        if (to && to !== from) onSave(to);
        else onCancel();
      }}
    >
      <Input
        aria-label={t("explorer.renameTagLabel")}
        className="h-7 px-2 text-base md:text-[13px]"
        onBlur={onCancel}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) {
            if (event.key === "Enter") event.preventDefault();
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
        }}
        placeholder={t("explorer.renameTagPlaceholder")}
        ref={inputRef}
        title={t("explorer.renameTagLabel")}
        value={value}
      />
    </form>
  );
}

function StatCell({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-0 flex-col items-center justify-center px-1 text-center">
      <div className="tone-tabular text-lg leading-none font-semibold tracking-tight text-tone-ink">
        {value}
      </div>
      <div className="mt-1.5 max-w-full truncate text-xs text-tone-ink-muted">
        {label}
      </div>
    </div>
  );
}
