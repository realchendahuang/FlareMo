import { Link } from "@tanstack/react-router";
import { UnlinkIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { Memo, MemoContext } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TabsContent } from "@/components/ui/tabs";
import { useI18n } from "@/i18n";
import { formatMemoTime, memoTitle } from "@/lib/memo";

/**
 * Relation candidate search plus the two direction groups. The candidate list
 * is computed by the caller (it already holds the raw search response and the
 * context it must be filtered against), so this tab only renders it.
 */
export function RelationsTab({
  canManage,
  candidates,
  context,
  isSearching,
  relatedMemo,
  relationPending,
  searchError = false,
  setRelatedMemo,
  onAddRelation,
  onRemoveRelation,
  onRetrySearch,
}: {
  canManage: boolean;
  candidates: Memo[];
  context: MemoContext;
  isSearching: boolean;
  relatedMemo: string;
  relationPending: boolean;
  searchError?: boolean;
  setRelatedMemo: (value: string) => void;
  onAddRelation: (name: string) => void;
  onRemoveRelation: (name: string) => void;
  onRetrySearch?: () => void;
}) {
  const { locale, t } = useI18n();
  const [activeIndex, setActiveIndex] = useState(0);
  const showDropdown = relatedMemo.trim().length >= 2;
  const listboxId = "relation-candidates-listbox";

  useEffect(() => {
    setActiveIndex(0);
  }, [candidates.length, relatedMemo]);

  return (
    <TabsContent
      className="flex flex-col gap-4 pt-4"
      keepMounted
      value="relations"
    >
      <MemoRelationGraph
        backlinks={context.backlinks}
        locale={locale}
        relations={context.relations}
      />
      {canManage && (
        <div className="flex flex-col gap-2">
          <Input
            aria-activedescendant={
              showDropdown && candidates[activeIndex]
                ? `relation-candidate-${activeIndex}`
                : undefined
            }
            aria-autocomplete="list"
            aria-controls={showDropdown ? listboxId : undefined}
            aria-expanded={showDropdown}
            aria-label={t("detail.relatedMemoPlaceholder")}
            placeholder={t("detail.relatedMemoPlaceholder")}
            role="combobox"
            value={relatedMemo}
            onChange={(event) => setRelatedMemo(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) {
                return;
              }
              if (event.key === "Escape" && relatedMemo) {
                event.preventDefault();
                event.stopPropagation();
                setRelatedMemo("");
                return;
              }
              if (!showDropdown || candidates.length === 0) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActiveIndex((prev) => (prev + 1) % candidates.length);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActiveIndex(
                  (prev) => (prev - 1 + candidates.length) % candidates.length,
                );
              } else if (event.key === "Enter" && !relationPending) {
                const target = candidates[activeIndex];
                if (target) {
                  event.preventDefault();
                  onAddRelation(target.name);
                }
              }
            }}
          />
          {showDropdown && (
            <div
              className="flex flex-col gap-1 rounded-[var(--tone-radius-md)] bg-tone-subtle p-1"
              id={listboxId}
              role="listbox"
            >
              {isSearching && (
                <p className="px-2 py-1 text-sm text-tone-ink-muted">
                  {t("detail.searchingRelations")}
                </p>
              )}
              {!isSearching && searchError && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5">
                  <p className="text-sm text-[var(--tone-danger-ink)]">
                    {t("list.errorDescription")}
                  </p>
                  {onRetrySearch && (
                    <Button onClick={onRetrySearch} size="sm" variant="outline">
                      {t("common.retry")}
                    </Button>
                  )}
                </div>
              )}
              {!isSearching && !searchError && candidates.length === 0 && (
                <p className="px-2 py-1 text-sm text-tone-ink-muted">
                  {t("detail.noRelationCandidates")}
                </p>
              )}
              {candidates.map((candidate, index) => (
                <Button
                  aria-selected={index === activeIndex}
                  className={`h-auto w-full flex-col items-start gap-1 rounded-[var(--tone-radius-sm)] px-2 py-2 text-start text-sm font-normal whitespace-normal text-tone-ink hover:bg-tone-surface ${
                    index === activeIndex ? "bg-tone-surface" : ""
                  }`}
                  disabled={relationPending}
                  id={`relation-candidate-${index}`}
                  key={candidate.name}
                  role="option"
                  type="button"
                  variant="ghost"
                  onClick={() => onAddRelation(candidate.name)}
                >
                  <span className="line-clamp-2">{candidate.content}</span>
                  <span className="tone-tabular block text-xs text-tone-ink-muted">
                    {formatMemoTime(candidate.display_time, locale)}
                  </span>
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
      <RelationGroup
        emptyText={t("detail.noOutgoing")}
        label={t("detail.outgoing")}
        relationPending={relationPending}
        relations={context.relations}
        onRemove={canManage ? onRemoveRelation : undefined}
      />
      <RelationGroup
        label={t("detail.backlinks")}
        relations={context.backlinks}
      />
    </TabsContent>
  );
}

/**
 * The review graph for one memo: what it references on the right, what
 * references it on the left. Connectors stay CSS-simple — the value is seeing
 * both directions at once, not node physics.
 */
function MemoRelationGraph({
  backlinks,
  locale,
  relations,
}: {
  backlinks: MemoContext["backlinks"];
  locale: string;
  relations: MemoContext["relations"];
}) {
  const { t } = useI18n();
  if (backlinks.length === 0 && relations.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium text-tone-ink">
        {t("detail.relationGraph")}
      </h2>
      <div className="grid grid-cols-1 items-center gap-3 rounded-[var(--tone-radius-lg)] bg-tone-subtle px-4 py-4 sm:grid-cols-[1fr_auto_1fr] sm:py-5">
        <div className="flex flex-col items-start gap-2.5 sm:items-end sm:gap-5">
          {backlinks.map(({ relation, memo }) => (
            <Link
              className="tone-focus flex min-w-0 max-w-full items-center gap-2 rounded-[var(--tone-radius-sm)] text-xs text-tone-ink-muted transition-colors hover:text-tone-ink [@media(any-pointer:coarse)]:min-h-11"
              key={`${relation.memo}:${relation.related_memo}`}
              params={{ memoId: memo.id }}
              to="/memo/$memoId"
            >
              <span className="size-1.5 shrink-0 rounded-[var(--tone-radius-pill)] bg-tone-accent sm:hidden" />
              <span className="min-w-0 max-w-52 truncate">
                {memoTitle(memo.content) ||
                  formatMemoTime(memo.display_time, locale)}
              </span>
              <span className="hidden size-1.5 shrink-0 rounded-[var(--tone-radius-pill)] bg-tone-accent sm:inline-block" />
              <span className="hidden h-0 w-4 shrink-0 border-t border-dashed border-tone-border-strong sm:inline-block" />
            </Link>
          ))}
        </div>
        <span className="paper w-fit rounded-[var(--tone-radius-md)] bg-tone-surface px-2.5 py-1.5 text-xs font-medium text-tone-ink shadow-[var(--tone-shadow-xs)]">
          {t("detail.graphCenter")}
        </span>
        <div className="flex flex-col items-start gap-2.5 sm:gap-5">
          {relations.map(({ relation, memo }) => (
            <Link
              className="tone-focus flex min-w-0 max-w-full items-center gap-2 rounded-[var(--tone-radius-sm)] text-xs text-tone-ink-muted transition-colors hover:text-tone-ink [@media(any-pointer:coarse)]:min-h-11"
              key={`${relation.memo}:${relation.related_memo}`}
              params={{ memoId: memo.id }}
              to="/memo/$memoId"
            >
              <span className="hidden h-0 w-4 shrink-0 border-t border-tone-border-strong sm:inline-block" />
              <span className="size-1.5 shrink-0 rounded-[var(--tone-radius-pill)] bg-tone-accent" />
              <span className="min-w-0 max-w-52 truncate">
                {memoTitle(memo.content) ||
                  formatMemoTime(memo.display_time, locale)}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function RelationGroup({
  emptyText,
  label,
  onRemove,
  relationPending = false,
  relations,
}: {
  emptyText?: string;
  label: string;
  onRemove?: (name: string) => void;
  relationPending?: boolean;
  relations: MemoContext["relations"];
}) {
  const { locale, t } = useI18n();
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium text-tone-ink">{label}</h2>
      {relations.length === 0 && (
        <p className="text-sm text-tone-ink-muted">
          {emptyText ?? t("detail.noRelations")}
        </p>
      )}
      {relations.map(({ relation, memo }) => (
        <div
          className="flex items-center gap-1 rounded-[var(--tone-radius-md)] bg-tone-subtle p-1"
          key={`${relation.memo}:${relation.related_memo}:${relation.type}`}
        >
          <Link
            className="tone-focus min-w-0 flex-1 rounded-[var(--tone-radius-sm)] p-2 text-sm text-tone-ink transition-colors hover:bg-tone-hover"
            params={{ memoId: memo.id }}
            to="/memo/$memoId"
          >
            <div className="line-clamp-2">{memo.content}</div>
            <div className="tone-tabular mt-1 text-xs text-tone-ink-muted">
              {formatMemoTime(memo.display_time, locale)}
            </div>
          </Link>
          {onRemove && (
            <Button
              aria-label={t("detail.removeRelation", {
                content:
                  memoTitle(memo.content) ||
                  formatMemoTime(memo.display_time, locale),
              })}
              disabled={relationPending}
              size="icon-sm"
              title={t("detail.removeRelation", {
                content:
                  memoTitle(memo.content) ||
                  formatMemoTime(memo.display_time, locale),
              })}
              type="button"
              variant="ghost"
              onClick={() => onRemove(relation.related_memo)}
            >
              <UnlinkIcon />
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}
