import { MoreHorizontal } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";
import type { Memo, ShowcaseDevice } from "./fixtures";

const CARD_CLASS: Record<ShowcaseDevice, string> = {
  desktop:
    "tone-card rounded-[var(--tone-radius-lg)] bg-tone-surface p-4 sm:p-5 space-y-2.5 transition-[box-shadow,background-color] duration-[var(--tone-dur-control)] ease-[var(--tone-ease-out)] relative",
  mobile:
    "tone-card rounded-[var(--tone-radius-lg)] bg-tone-surface p-3 space-y-2 transition-[box-shadow,background-color] duration-[var(--tone-dur-control)] ease-[var(--tone-ease-out)]",
};

const HIGHLIGHT_CLASS: Record<ShowcaseDevice, string> = {
  desktop:
    "ring-2 ring-tone-ring shadow-[var(--tone-shadow-border),var(--tone-shadow-md)]",
  mobile: "ring-2 ring-tone-ring",
};

const REST_CLASS: Record<ShowcaseDevice, string> = {
  desktop: "shadow-[var(--tone-shadow-border),var(--tone-shadow-xs)]",
  mobile: "shadow-[var(--tone-shadow-border),var(--tone-shadow-xs)]",
};

const META_GROUP_CLASS: Record<ShowcaseDevice, string> = {
  desktop: "flex items-center gap-2",
  mobile: "flex items-center gap-1.5",
};

const DOT_CLASS: Record<ShowcaseDevice, string> = {
  desktop:
    "size-4 rounded-[var(--tone-radius-pill)] border border-tone-border-strong bg-tone-subtle shrink-0",
  mobile:
    "size-3.5 rounded-[var(--tone-radius-pill)] border border-tone-border-strong bg-tone-subtle shrink-0",
};

const TIME_CLASS: Record<ShowcaseDevice, string> = {
  desktop: "text-[length:var(--tone-text-xs)] text-tone-ink-muted font-medium",
  mobile: "text-[length:var(--tone-text-xs)] text-tone-ink-muted font-normal",
};

const MENU_ICON_CLASS: Record<ShowcaseDevice, string> = {
  desktop: "size-3.5 text-tone-ink-faint",
  mobile: "size-3 text-tone-ink-faint",
};

const TITLE_CLASS: Record<ShowcaseDevice, string> = {
  desktop:
    "text-[length:var(--tone-text-base)] font-semibold text-tone-ink tracking-[var(--tone-tracking-heading)]",
  mobile:
    "font-semibold text-tone-ink text-[length:var(--tone-text-sm)] line-clamp-1",
};

const CONTENT_CLASS: Record<ShowcaseDevice, string> = {
  desktop:
    "text-[length:var(--tone-text-caption)] text-tone-ink leading-[var(--tone-leading-normal)] whitespace-pre-line",
  mobile:
    "text-[length:var(--tone-text-sm)] text-tone-ink-secondary line-clamp-2 leading-[var(--tone-leading-normal)]",
};

const QUOTE_CLASS: Record<ShowcaseDevice, string> = {
  desktop:
    "rounded-e-[var(--tone-radius-md)] border-s-2 border-tone-primary bg-tone-subtle p-3 text-[length:var(--tone-text-sm)] text-tone-ink-secondary leading-[var(--tone-leading-normal)]",
  mobile:
    "rounded-e-[var(--tone-radius-sm)] border-s-2 border-tone-primary bg-tone-subtle ps-2.5 pe-2 py-1.5 text-[length:var(--tone-text-xs)] text-tone-ink-secondary",
};

type MemoCardProps = {
  memo: Memo;
  variant: ShowcaseDevice;
  isHighlighted: boolean;
  recordPrefix: string;
  onTagClick?: (tag: string) => void;
};

/** 桌面 / 手机共用的笔记卡（密度、排版与标签行样式由 variant 决定） */
export function MemoCard({
  memo,
  variant,
  isHighlighted,
  recordPrefix,
  onTagClick,
}: MemoCardProps) {
  const isMobile = variant === "mobile";

  return (
    <motion.article
      layout
      initial={
        isMobile
          ? { opacity: 0, y: -12, scale: 0.98 }
          : { opacity: 0, y: -14, scale: 0.98 }
      }
      animate={{
        opacity: 1,
        y: 0,
        scale: 1,
        transition: {
          duration: 0.2,
          ease: [0.23, 1, 0.32, 1],
        },
      }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
      className={cn(
        CARD_CLASS[variant],
        isHighlighted ? HIGHLIGHT_CLASS[variant] : REST_CLASS[variant],
      )}
    >
      {/* 卡片头部 */}
      <div className="flex items-center justify-between">
        <div className={META_GROUP_CLASS[variant]}>
          <span className={DOT_CLASS[variant]} />
          <span className={TIME_CLASS[variant]}>{memo.timeLabel}</span>
        </div>
        <MoreHorizontal
          aria-hidden="true"
          className={MENU_ICON_CLASS[variant]}
        />
      </div>

      {/* 笔记标题 */}
      <div className={TITLE_CLASS[variant]}>{memo.title}</div>

      {/* 笔记内容 */}
      <p className={CONTENT_CLASS[variant]}>{memo.content}</p>

      {/* 引用样式块 */}
      {memo.quote ? (
        <div className={QUOTE_CLASS[variant]}>{memo.quote}</div>
      ) : null}

      {/* 标签行（移动端直接显示；桌面端收在底栏，避免卡片内重复两遍） */}
      {isMobile && memo.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 border-t border-tone-border pt-1.5">
          {memo.tags.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onTagClick?.(t)}
              className="tone-badge tone-focus cursor-pointer rounded-[var(--tone-radius-pill)] bg-tone-subtle px-2 py-0.5 text-[length:var(--tone-text-xs)] font-medium text-tone-ink-secondary transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover hover:text-tone-ink"
            >
              #{t}
            </button>
          ))}
        </div>
      )}

      {/* 卡片底部操作栏（仅桌面端） */}
      {!isMobile && (
        <div className="flex items-center justify-between border-t border-tone-border pt-2 font-sans tone-tabular text-[length:var(--tone-text-xs)] text-tone-ink-muted">
          <span>
            {recordPrefix} {memo.orderNumber}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {memo.tags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onTagClick?.(t)}
                className="tone-badge tone-focus cursor-pointer rounded-[var(--tone-radius-pill)] bg-tone-subtle px-2 py-0.5 text-[length:var(--tone-text-xs)] text-tone-ink-secondary transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover hover:text-tone-ink"
              >
                #{t}
              </button>
            ))}
          </div>
        </div>
      )}
    </motion.article>
  );
}

type MemoCardListProps = {
  memos: Memo[];
  variant: ShowcaseDevice;
  lastSyncedId: string | null;
  recordPrefix: string;
  emptyTitle?: string;
  emptyResetLabel?: string;
  onReset?: () => void;
  onTagClick?: (tag: string) => void;
};

/** 笔记流容器：两端的卡片间距不同，空态提供一键复位出口 */
export function MemoCardList({
  memos,
  variant,
  lastSyncedId,
  recordPrefix,
  emptyTitle,
  emptyResetLabel,
  onReset,
  onTagClick,
}: MemoCardListProps) {
  if (memos.length === 0) {
    return (
      <div className="tone-card flex flex-col items-center justify-center gap-3 rounded-[var(--tone-radius-lg)] bg-tone-surface px-4 py-10 text-center">
        <p className="text-[length:var(--tone-text-sm)] text-tone-ink-secondary">
          {emptyTitle}
        </p>
        {onReset && emptyResetLabel ? (
          <button
            type="button"
            onClick={onReset}
            className="tone-btn tone-focus tone-touch-target cursor-pointer rounded-[var(--tone-radius-pill)] border border-[var(--tone-border-control)] bg-tone-surface px-3.5 py-1.5 text-[length:var(--tone-text-xs)] font-medium text-tone-ink transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover"
          >
            {emptyResetLabel}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className={variant === "mobile" ? "space-y-2.5" : "space-y-3"}>
      <AnimatePresence initial={false}>
        {memos.map((memo) => (
          <MemoCard
            key={memo.id}
            memo={memo}
            variant={variant}
            isHighlighted={memo.id === lastSyncedId}
            recordPrefix={recordPrefix}
            onTagClick={onTagClick}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}
