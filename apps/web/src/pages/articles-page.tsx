import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  ExternalLinkIcon,
  FileTextIcon,
  MoreHorizontalIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { ArticleSummary as Article } from "@/api";
import {
  createArticle,
  deleteArticle,
  listArticles,
  restoreArticle,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { FilterPill } from "@/components/ui/filter-pill";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceLayout } from "@/components/workspace/workspace-layout";
import { WorkspacePageHeader } from "@/components/workspace/workspace-page-header";
import { useI18n } from "@/i18n";
import { formatDayTitle, isoDay } from "@/lib/calendar-date";
import { formatDate } from "@/lib/date-format";
import { queryKeys } from "@/lib/query-keys";
import { cn, stripResourceName } from "@/lib/utils";

type ArticleFilter = "all" | "draft" | "published" | "trash";

/** "10月31日" this year, the full date for older pieces. */
function shortDate(value: string, locale: string) {
  const date = new Date(value);
  return date.getFullYear() === new Date().getFullYear()
    ? formatDayTitle(isoDay(date), locale)
    : formatDate(value, locale);
}

/**
 * Article list: drafts and published pieces with one-tap entry back into the
 * editor. Creating an article immediately allocates its draft row, so the
 * editor can bind inline uploads from the first keystroke.
 */
/**
 * Editor URLs carry the bare uuid (`/articles/<uuid>/edit`), matching the
 * `/memo/<uuid>` convention. The namespaced form (`articles/<uuid>`) would
 * percent-encode its slash into the path; browsers normalize `%2F` back to a
 * real slash on a cold load, growing an extra path segment and breaking the
 * route match. The API resolves bare ids either way.
 */
function editorId(articleId: string): string {
  return stripResourceName(articleId, "articles");
}

const FILTER_LABELS = {
  all: "article.filterAll",
  draft: "article.draftBadge",
  published: "article.publishedBadge",
  trash: "view.trash",
} as const;

export function ArticlesPage() {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const articlesQuery = useQuery({
    queryKey: queryKeys.articles.all,
    // include_deleted feeds the recycle-bin affordances below (restore action
    // + the "in recycle bin" label); without it those rows never arrive.
    queryFn: () => listArticles({ include_deleted: true }),
  });

  const createMutation = useMutation({
    // Seed the declared content language from the author's UI locale. `lang`
    // drives the SSR page's <html lang>, which in turn picks the Han font face
    // (:lang(ja) → Hiragino Mincho vs :lang(zh) → Songti); leaving it null made
    // every article render through the zh-CN fallback, so Japanese articles
    // came out in Chinese glyphs. Authors can still override it via the API.
    mutationFn: () => createArticle({ lang: locale, title: "" }),
    onSuccess: ({ article }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.articles.all });
      void navigate({
        to: "/articles/$articleId/edit",
        params: { articleId: editorId(article.id) },
      });
    },
    onError: () => toast.error(t("article.createFailed")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteArticle(id),
    onSuccess: (_data, id) => {
      toast.success(t("article.deleted"), {
        action: {
          label: t("common.undo"),
          onClick: () => restoreMutation.mutate(id),
        },
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.articles.all });
    },
    onError: () => toast.error(t("article.deleteFailed")),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => restoreArticle(id),
    onSuccess: () => {
      toast.success(t("article.restored"));
      void queryClient.invalidateQueries({ queryKey: queryKeys.articles.all });
    },
    onError: () => toast.error(t("article.restoreFailed")),
  });

  const [filter, setFilter] = useState<ArticleFilter>("all");
  const articles = articlesQuery.data?.articles ?? [];
  // One list, cut by status the way other lists cut by kind. The
  // recycle bin is a filter of its own, so deleted drafts never sit among
  // the work in progress.
  const live = articles.filter((article) => !article.deleted_at);
  const buckets: Record<ArticleFilter, Article[]> = {
    all: live,
    draft: live.filter((article) => article.status !== "published"),
    published: live.filter((article) => article.status === "published"),
    trash: articles.filter((article) => article.deleted_at),
  };
  const visible = buckets[filter];
  const openEditor = (article: Article) =>
    navigate({
      to: "/articles/$articleId/edit",
      params: { articleId: editorId(article.id) },
    });

  return (
    <WorkspaceLayout
      renderHeader={({
        sidebarCollapsed,
        toggleSidebarCollapsed,
        mobileSheetOpen,
        setMobileSheetOpen,
        explorer,
        isMainScrolled,
      }) => (
        <WorkspacePageHeader
          actions={
            <Button
              className="[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-y-2 [@media(pointer:coarse)]:after:inset-x-0 [@media(pointer:coarse)]:after:content-['']"
              disabled={createMutation.isPending}
              loading={createMutation.isPending}
              onClick={() => createMutation.mutate()}
              size="sm"
              type="button"
            >
              <PlusIcon className="size-4" />
              {t("article.newAction")}
            </Button>
          }
          explorer={explorer}
          icon={<FileTextIcon />}
          isScrolled={isMainScrolled}
          mobileSheetOpen={mobileSheetOpen}
          setMobileSheetOpen={setMobileSheetOpen}
          sidebarCollapsed={sidebarCollapsed}
          title={t("nav.articles")}
          toggleSidebarCollapsed={toggleSidebarCollapsed}
        />
      )}
    >
      <div className="flex flex-col gap-5 py-2">
        {articlesQuery.isLoading && (
          <div className="flex flex-col gap-5">
            <div className="flex gap-2">
              <Skeleton className="h-7 w-14 rounded-[var(--tone-radius-pill)]" />
              <Skeleton className="h-7 w-16 rounded-[var(--tone-radius-pill)]" />
              <Skeleton className="h-7 w-18 rounded-[var(--tone-radius-pill)]" />
            </div>
            <div className="flex flex-col gap-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          </div>
        )}
        {articlesQuery.isError && !articlesQuery.data && (
          <QueryErrorState
            isRetrying={articlesQuery.isFetching}
            onRetry={() => void articlesQuery.refetch()}
          />
        )}
        {articlesQuery.data && articles.length === 0 && (
          <Empty className="min-h-72 bg-transparent">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileTextIcon className="size-5" />
              </EmptyMedia>
              <EmptyTitle>{t("article.emptyTitle")}</EmptyTitle>
              <EmptyDescription>
                {t("article.emptyDescription")}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                className="[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-y-2 [@media(pointer:coarse)]:after:inset-x-0 [@media(pointer:coarse)]:after:content-['']"
                disabled={createMutation.isPending}
                loading={createMutation.isPending}
                size="sm"
                variant="outline"
                onClick={() => createMutation.mutate()}
              >
                <PlusIcon className="size-4" data-icon="inline-start" />
                {t("article.newAction")}
              </Button>
            </EmptyContent>
          </Empty>
        )}
        {articles.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {(["all", "draft", "published", "trash"] as const).map((key) =>
              key === "trash" &&
              buckets.trash.length === 0 &&
              filter !== "trash" ? null : (
                <FilterPill
                  active={filter === key}
                  className="relative [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-y-2 [@media(pointer:coarse)]:after:inset-x-0 [@media(pointer:coarse)]:after:content-['']"
                  count={buckets[key].length}
                  key={key}
                  label={t(FILTER_LABELS[key])}
                  onClick={() => setFilter(key)}
                />
              ),
            )}
          </div>
        )}
        {articles.length > 0 && visible.length === 0 && (
          <Empty className="min-h-48 bg-transparent">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileTextIcon />
              </EmptyMedia>
              <EmptyDescription>{t("article.filterEmpty")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row flex-wrap justify-center">
              <Button
                className="[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-y-2 [@media(pointer:coarse)]:after:inset-x-0 [@media(pointer:coarse)]:after:content-['']"
                size="sm"
                variant="outline"
                onClick={() => setFilter("all")}
              >
                {t("article.filterAll")}
              </Button>
              <Button
                className="[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-y-2 [@media(pointer:coarse)]:after:inset-x-0 [@media(pointer:coarse)]:after:content-['']"
                loading={createMutation.isPending}
                size="sm"
                variant="ghost"
                onClick={() => createMutation.mutate()}
              >
                <PlusIcon className="size-4" data-icon="inline-start" />
                {t("article.newAction")}
              </Button>
            </EmptyContent>
          </Empty>
        )}
        {visible.length > 0 && (
          <ul className="tone-surface divide-y divide-tone-border overflow-hidden rounded-[var(--tone-radius-lg)] border border-tone-border bg-tone-card">
            {visible.map((article) => {
              const published = article.status === "published";
              const trashed = Boolean(article.deleted_at);
              return (
                <li
                  className={cn(
                    "group relative flex items-center gap-3 px-4 py-3 motion-safe:transition-colors",
                    !trashed && "hover:bg-tone-hover",
                  )}
                  key={article.id}
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <button
                      className={cn(
                        "tone-focus min-w-0 truncate rounded-[var(--tone-radius-sm)] text-start text-[15px] font-medium text-tone-ink after:absolute after:inset-0 after:content-['']",
                        !article.title && "text-tone-ink-muted",
                        trashed && "text-tone-ink-muted",
                      )}
                      disabled={trashed}
                      type="button"
                      onClick={() => openEditor(article)}
                    >
                      {article.title || t("article.untitled")}
                    </button>
                    {article.description && (
                      <p className="truncate text-sm text-tone-ink-muted">
                        {article.description}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs text-tone-ink-muted">
                    {!trashed &&
                      (published ? (
                        <span className="text-[var(--tone-success-ink)]">
                          {t("article.publishedBadge")}
                        </span>
                      ) : (
                        <span>{t("article.draftBadge")}</span>
                      ))}
                    <span className="tone-tabular hidden sm:inline">
                      {shortDate(
                        published && article.published_at
                          ? article.published_at
                          : article.updated_at,
                        locale,
                      )}
                    </span>
                  </div>
                  {/* Actions sit above the row-wide click target. */}
                  <div className="relative z-10 -me-2 flex shrink-0 items-center">
                    {trashed ? (
                      <Button
                        className="[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-y-2 [@media(pointer:coarse)]:after:inset-x-0 [@media(pointer:coarse)]:after:content-['']"
                        loading={
                          restoreMutation.isPending &&
                          restoreMutation.variables === article.id
                        }
                        onClick={() => restoreMutation.mutate(article.id)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        {t("article.restoreAction")}
                      </Button>
                    ) : (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              aria-label={t("common.more")}
                              className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100 [@media(hover:none)]:opacity-100 [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                              size="icon-sm"
                              type="button"
                              variant="ghost"
                            >
                              <MoreHorizontalIcon />
                            </Button>
                          }
                        />
                        <DropdownMenuContent align="end">
                          {published && (
                            <DropdownMenuItem
                              onClick={() =>
                                window.open(
                                  `/article/${article.slug}`,
                                  "_blank",
                                  "noopener",
                                )
                              }
                            >
                              <ExternalLinkIcon data-icon="inline-start" />
                              {t("article.viewPublic")}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => {
                              if (published) setConfirmDeleteId(article.id);
                              else deleteMutation.mutate(article.id);
                            }}
                          >
                            <Trash2Icon data-icon="inline-start" />
                            {t("memo.moveToTrash")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <AlertDialog
        open={confirmDeleteId !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("article.deleteConfirm")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("article.deleteDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmDeleteId) deleteMutation.mutate(confirmDeleteId);
                setConfirmDeleteId(null);
              }}
              variant="destructive"
            >
              {t("memo.moveToTrash")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </WorkspaceLayout>
  );
}
