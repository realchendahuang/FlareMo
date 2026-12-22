import { Link } from "@tanstack/react-router";
import { PinIcon } from "lucide-react";
import { lazy, type ReactNode, Suspense, useState } from "react";
import type { Memo, MemoVisibility, Share } from "@/api";
import { useI18n } from "@/i18n";
import { formatMemoRelativeTime, formatMemoTime } from "@/lib/memo";
import { VisibilityBadge, VoiceBadge } from "./memo-card-badges";
import { MemoCardMenu } from "./memo-card-menu";

const MemoVisibilityDialog = lazy(() =>
  import("@/components/memo-visibility-dialog").then((module) => ({
    default: module.MemoVisibilityDialog,
  })),
);

type MemoCardHeaderProps = {
  /** The comment toggle, first in the trailing cluster. */
  commentAction?: ReactNode;
  memo: Memo;
  id: string;
  isEditing?: boolean;
  isTrashed: boolean;
  canManage: boolean;
  canGovern: boolean;
  hasTeam?: boolean;
  /** Warms the detail route's queries; wired to the title link's hover. */
  prefetchDetail: () => void;
  onArchive: (id: string) => void;
  onHardDelete: (id: string) => Promise<void>;
  onPin: (id: string, pinned: boolean) => void;
  onRestore: (id: string) => void;
  onStartEditing: () => void;
  onTrash: (id: string) => void;
  share?: Share;
  onShare: (id: string) => Promise<Share>;
  onRevokeShare?: (share: Share) => void;
  onUpdateVisibility: (visibility: MemoVisibility) => Promise<void>;
  onRequestDelete?: (memo: Memo) => void;
  onRequestShareImage?: (memo: Memo) => void;
  onRequestVisibility?: (memo: Memo) => void;
};

/**
 * The card's identity row — timestamp, author, badges, ⋯ menu — and the
 * visibility dialog both the badge and the menu item open. The dialog is
 * dual-channel: a list that manages visibility itself renders one singleton
 * instead, so the card keeps none.
 */
export function MemoCardHeader({
  commentAction,
  memo,
  id,
  isEditing = false,
  isTrashed,
  canManage,
  canGovern,
  hasTeam,
  prefetchDetail,
  onArchive,
  onHardDelete,
  onPin,
  onRestore,
  onStartEditing,
  onTrash,
  share,
  onShare,
  onRevokeShare,
  onUpdateVisibility,
  onRequestDelete,
  onRequestShareImage,
  onRequestVisibility,
}: MemoCardHeaderProps) {
  const { locale, t } = useI18n();
  const [isVisibilityOpen, setIsVisibilityOpen] = useState(false);
  const [visibilityMounted, setVisibilityMounted] = useState(false);
  const openLocalVisibility = () => {
    setVisibilityMounted(true);
    setIsVisibilityOpen(true);
  };
  return (
    <>
      <div className="flex w-full items-center justify-between gap-2">
        <Link
          className="tone-focus group/time flex min-w-0 items-center gap-2 rounded-[var(--tone-radius-sm)] text-xs text-tone-ink-muted transition-colors hover:text-tone-ink focus-visible:text-tone-ink"
          onFocus={prefetchDetail}
          onMouseEnter={prefetchDetail}
          params={{ memoId: memo.id }}
          to="/memo/$memoId"
        >
          {/* In a shared space the author comes first, the way a post
              reads ("Kim · 3 分钟前"); a personal note has no audience
              besides its author, so the name is noise there. */}
          {memo.visibility !== "private" && memo.creator_name && (
            <span className="shrink-0 font-medium text-tone-ink">
              {memo.creator_name}
              <span className="ms-2 font-normal text-tone-ink-faint">·</span>
            </span>
          )}
          {/* flomo's header rule: identity only, no placeholders. The
              timestamp is the sole anchor; hovering swaps relative for the
              absolute instant, so both facts live in one pixel row. */}
          <time
            className="inline-grid [grid-template-areas:'stack'] items-center justify-items-start truncate tone-tabular"
            dateTime={memo.display_time}
          >
            <span className="[grid-area:stack] pointer-events-none motion-safe:transition-opacity motion-safe:duration-150 group-hover:opacity-0 group-focus-visible/time:opacity-0">
              {formatMemoRelativeTime(memo.display_time, locale)}
            </span>
            <span className="[grid-area:stack] whitespace-nowrap opacity-0 motion-safe:transition-opacity motion-safe:duration-150 group-hover:opacity-100 group-focus-visible/time:opacity-100">
              {formatMemoTime(memo.display_time, locale)}
            </span>
          </time>
        </Link>
        <div className="flex shrink-0 items-center gap-1">
          {commentAction}
          {memo.pinned && memo.state === "normal" && (
            <span
              className="inline-flex size-6 items-center justify-center text-tone-ink-muted"
              title={t("memo.pinned")}
            >
              <PinIcon aria-label={t("memo.pinned")} className="size-3.5" />
            </span>
          )}
          {memo.source === "voice" && <VoiceBadge memo={memo} />}
          {memo.visibility !== "private" && (
            <VisibilityBadge
              visibility={memo.visibility}
              onClick={() =>
                onRequestVisibility
                  ? onRequestVisibility(memo)
                  : openLocalVisibility()
              }
            />
          )}
          <MemoCardMenu
            memo={memo}
            id={id}
            isEditing={isEditing}
            isTrashed={isTrashed}
            canManage={canManage}
            canGovern={canGovern}
            onArchive={onArchive}
            onHardDelete={onHardDelete}
            onPin={onPin}
            onRestore={onRestore}
            onStartEditing={onStartEditing}
            onTrash={onTrash}
            onOpenVisibility={openLocalVisibility}
            onRequestDelete={onRequestDelete}
            onRequestShareImage={onRequestShareImage}
            onRequestVisibility={onRequestVisibility}
          />
        </div>
      </div>
      {!onRequestVisibility && visibilityMounted && (
        <Suspense fallback={null}>
          <MemoVisibilityDialog
            hasTeam={hasTeam}
            memo={memo}
            open={isVisibilityOpen}
            onOpenChange={setIsVisibilityOpen}
            onRevokeShare={onRevokeShare}
            onShare={onShare}
            onUpdateVisibility={onUpdateVisibility}
            share={share}
          />
        </Suspense>
      )}
    </>
  );
}
