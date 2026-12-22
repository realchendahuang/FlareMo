import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, FileTextIcon, PinIcon } from "lucide-react";
import type { Memo, MemoContext, RelatedMemo } from "@/api";
import { MemoTaskProvider } from "@/components/memo-card/memo-task-context";
import { QueryErrorState } from "@/components/query-error-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkspaceLayout } from "@/components/workspace/workspace-layout";
import { WorkspacePageHeader } from "@/components/workspace/workspace-page-header";
import { useI18n } from "@/i18n";
import { formatMemoRelativeTime, formatMemoTime, memoTitle } from "@/lib/memo";
import { TIMELINE_SEARCH } from "@/lib/timeline-search";
import type { MemoDetailTaskInteraction } from "./memo-detail/content-tab";
import { ContentTab } from "./memo-detail/content-tab";
import { HistoryTab } from "./memo-detail/history-tab";
import { RelationsTab } from "./memo-detail/relations-tab";
import { SharingTab } from "./memo-detail/sharing-tab";
import { useMemoDetail } from "./memo-detail/use-memo-detail";

export function MemoDetailPage({ memoId }: { memoId: string }) {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const goBack = () => {
    let sameOriginReferrer = false;
    try {
      sameOriginReferrer = Boolean(
        document.referrer &&
        new URL(document.referrer).origin === window.location.origin,
      );
    } catch {
      sameOriginReferrer = false;
    }
    if (window.history.length > 1 && sameOriginReferrer) {
      window.history.back();
    } else {
      void navigate({ to: "/", search: TIMELINE_SEARCH });
    }
  };
  const {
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
  } = useMemoDetail(memoId);

  return (
    <WorkspaceLayout
      contentMaxWidth={768}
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
              className="h-8 gap-1.5 px-2.5 text-xs text-tone-ink-muted hover:text-tone-ink"
              size="sm"
              type="button"
              variant="ghost"
              onClick={goBack}
            >
              <ArrowLeftIcon className="size-3.5 rtl:-rotate-180" />
              {t("common.back")}
            </Button>
          }
          explorer={explorer}
          icon={<FileTextIcon />}
          isScrolled={isMainScrolled}
          mobileSheetOpen={mobileSheetOpen}
          setMobileSheetOpen={setMobileSheetOpen}
          sidebarCollapsed={sidebarCollapsed}
          title={
            // The note's own opening line, not its resource name: a header
            // reading `memos/a60cdd29-…` identifies the row to the database
            // and to nobody else. Falls back to the timestamp for a memo whose
            // body is only tags or media.
            contextQuery.data ? (
              <span
                className="truncate"
                title={
                  memoTitle(contextQuery.data.memo.content) ||
                  formatMemoRelativeTime(
                    contextQuery.data.memo.create_time,
                    locale,
                  )
                }
              >
                {memoTitle(contextQuery.data.memo.content) ||
                  formatMemoRelativeTime(
                    contextQuery.data.memo.create_time,
                    locale,
                  )}
              </span>
            ) : contextQuery.isError ? (
              t("detail.unavailable")
            ) : (
              <>
                <Skeleton aria-hidden className="h-4 w-40" />
                <span className="sr-only">{t("common.loading")}</span>
              </>
            )
          }
          toggleSidebarCollapsed={toggleSidebarCollapsed}
        />
      )}
    >
      <div className="flex flex-col gap-4 py-2">
        {contextQuery.isLoading && (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-64 w-full" />
          </div>
        )}
        {contextQuery.isError && (
          <div className="flex flex-col items-center gap-3">
            <QueryErrorState
              className="min-h-72 border border-tone-border text-tone-ink-muted"
              isRetrying={contextQuery.isFetching}
              onRetry={() => void contextQuery.refetch()}
            />
            <Button
              render={<Link search={TIMELINE_SEARCH} to="/" />}
              size="sm"
              variant="ghost"
            >
              <ArrowLeftIcon
                className="size-3.5 rtl:-rotate-180"
                data-icon="inline-start"
              />
              {t("common.back")}
            </Button>
          </div>
        )}
        {contextQuery.data && (
          <MemoDetail
            candidates={(relationCandidatesQuery.data?.memos ?? []).filter(
              (memo) =>
                memo.name !== contextQuery.data.memo.name &&
                !contextQuery.data.relations.some(
                  ({ relation }) => relation.related_memo === memo.name,
                ),
            )}
            context={contextQuery.data}
            canManage={contextQuery.data.can_manage}
            canGovern={contextQuery.data.can_govern}
            isSearching={relationCandidatesQuery.isFetching}
            relationSearchError={relationCandidatesQuery.isError}
            onRetryRelationSearch={() => void relationCandidatesQuery.refetch()}
            locale={locale}
            related={relatedQuery.data?.memos ?? []}
            relatedError={relatedQuery.isError}
            relatedPending={relatedQuery.isPending}
            onRetryRelated={() => void relatedQuery.refetch()}
            relatedMemo={relatedMemo}
            setRelatedMemo={setRelatedMemo}
            onAddRelation={(name) => {
              const relations = contextQuery.data.relations.map(
                ({ relation }) => ({
                  related_memo: relation.related_memo,
                  type: relation.type,
                }),
              );
              if (relations.some((item) => item.related_memo === name)) return;
              relationMutation.mutate({
                action: "add",
                relations: [
                  ...relations,
                  { related_memo: name, type: "reference" },
                ],
              });
            }}
            onCreateShare={() => shareMutation.mutate()}
            onRestore={(revision) => restoreMutation.mutate(revision)}
            onRemoveRelation={(name) =>
              relationMutation.mutate({
                action: "remove",
                relations: contextQuery.data.relations
                  .filter(({ relation }) => relation.related_memo !== name)
                  .map(({ relation }) => ({
                    related_memo: relation.related_memo,
                    type: relation.type,
                  })),
              })
            }
            onRevoke={(share) =>
              revokeMutation.mutateAsync(share).then(() => {})
            }
            taskInteraction={taskInteraction}
            relationPending={relationMutation.isPending}
            restorePending={restoreMutation.isPending}
            revokePending={revokeMutation.isPending}
            sharePending={shareMutation.isPending}
          />
        )}
      </div>
    </WorkspaceLayout>
  );
}

const isLinkRelation = ({ relation }: { relation: { type: string } }) =>
  relation.type !== "comment";

function MemoDetail({
  canManage,
  canGovern,
  taskInteraction,
  candidates,
  context,
  isSearching,
  relationSearchError,
  onRetryRelationSearch,
  locale,
  related,
  relatedError,
  relatedPending,
  onRetryRelated,
  relatedMemo,
  setRelatedMemo,
  onAddRelation,
  onCreateShare,
  onRestore,
  onRemoveRelation,
  onRevoke,
  relationPending,
  restorePending,
  revokePending,
  sharePending,
}: {
  canManage: boolean;
  canGovern: boolean;
  taskInteraction: MemoDetailTaskInteraction | undefined;
  candidates: Memo[];
  context: MemoContext;
  isSearching: boolean;
  relationSearchError: boolean;
  onRetryRelationSearch: () => void;
  locale: string;
  related: RelatedMemo[];
  relatedError: boolean;
  relatedPending: boolean;
  onRetryRelated: () => void;
  relatedMemo: string;
  setRelatedMemo: (value: string) => void;
  onAddRelation: (name: string) => void;
  onCreateShare: () => void;
  onRestore: (revision: string) => void;
  onRemoveRelation: (name: string) => void;
  onRevoke: (share: string) => Promise<void> | void;
  relationPending: boolean;
  restorePending: boolean;
  revokePending: boolean;
  sharePending: boolean;
}) {
  const { t } = useI18n();
  // The links tab is about wiki links; a comment thread shows under the
  // content instead. The page's relation edits still read the full context,
  // so replacing links never drops a comment's parent relation.
  const linkContext = {
    ...context,
    relations: context.relations.filter(isLinkRelation),
    backlinks: context.backlinks.filter(isLinkRelation),
  };
  const linkCount = linkContext.relations.length + linkContext.backlinks.length;
  return (
    // overflow-clip keeps the rounded clipping but, unlike the Card base's
    // overflow-hidden, does not turn the card into a scroll container — the
    // sticky reading transport needs the viewport as its scrollport.
    <Card className="overflow-clip">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="tone-tabular text-sm font-normal text-tone-ink-muted">
            {formatMemoTime(context.memo.display_time, locale)}
            {context.memo.creator_name ? ` · ${context.memo.creator_name}` : ""}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {context.memo.pinned && (
              <Badge variant="brand">
                <PinIcon data-icon="inline-start" />
                {t("memo.pinnedBadge")}
              </Badge>
            )}
            {/* Private is the default, so only shared notes say so — the
                same rule as the timeline card. */}
            {context.memo.visibility !== "private" && (
              <Badge className="text-tone-ink-muted" variant="outline">
                {t(`visibility.${context.memo.visibility}`)}
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="content">
          <TabsList className="tone-no-scrollbar h-auto max-w-full overflow-x-auto">
            <TabsTrigger className="flex-none px-2.5" value="content">
              {t("detail.content")}
            </TabsTrigger>
            <TabsTrigger
              className="tone-tabular flex-none px-2.5"
              value="relations"
            >
              {t("detail.relations")}
              {linkCount > 0 ? ` (${linkCount})` : ""}
            </TabsTrigger>
            {(canManage || canGovern) && (
              <TabsTrigger
                className="tone-tabular flex-none px-2.5"
                value="history"
              >
                {t("detail.history")}
                {context.revisions.length > 0
                  ? ` (${context.revisions.length})`
                  : ""}
              </TabsTrigger>
            )}
            {canManage && (
              <TabsTrigger
                className="tone-tabular flex-none px-2.5"
                value="sharing"
              >
                {t("detail.sharing")}
                {context.shares.length > 0 ? ` (${context.shares.length})` : ""}
              </TabsTrigger>
            )}
          </TabsList>
          <MemoTaskProvider memoIds={[context.memo.name]}>
            <ContentTab
              context={context}
              related={related}
              relatedError={relatedError}
              relatedPending={relatedPending}
              taskInteraction={taskInteraction}
              onRetryRelated={onRetryRelated}
            />
          </MemoTaskProvider>
          <RelationsTab
            canManage={canManage}
            candidates={candidates}
            context={linkContext}
            isSearching={isSearching}
            relatedMemo={relatedMemo}
            relationPending={relationPending}
            searchError={relationSearchError}
            setRelatedMemo={setRelatedMemo}
            onAddRelation={onAddRelation}
            onRemoveRelation={onRemoveRelation}
            onRetrySearch={onRetryRelationSearch}
          />
          {(canManage || canGovern) && (
            <HistoryTab
              canManage={canManage}
              context={context}
              locale={locale}
              restorePending={restorePending}
              onRestore={onRestore}
            />
          )}
          {canManage && (
            <SharingTab
              context={context}
              revokePending={revokePending}
              sharePending={sharePending}
              onCreateShare={onCreateShare}
              onRevoke={onRevoke}
            />
          )}
        </Tabs>
      </CardContent>
    </Card>
  );
}
