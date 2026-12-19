import { Menu, Search } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import type { ShowcaseContent } from "@/content/showcase-i18n";
import { ShowcaseComposer } from "./composer";
import type { Memo, ShowcaseMenu, ShowcaseTag } from "./fixtures";
import { MemoCardList } from "./memo-card";
import { MobileDrawer } from "./mobile-drawer";

type MobileDeviceProps = {
  showcase: ShowcaseContent;
  totalCount: number;
  tagList: ShowcaseTag[];
  activeMenu: ShowcaseMenu;
  activeTag: string | null;
  searchQuery: string;
  filteredMemos: Memo[];
  lastSyncedId: string | null;
  composerValue: string;
  isSyncing: boolean;
  drawerOpen: boolean;
  onSelectMenu: (menu: ShowcaseMenu) => void;
  onToggleTag: (name: string) => void;
  onSearchChange: (value: string) => void;
  onComposerValueChange: Dispatch<SetStateAction<string>>;
  onPublish: () => void;
  onOpenDrawer: () => void;
  onCloseDrawer: () => void;
  onClearTag: () => void;
};

/** 手机端设备：移动端交互硬件模型 */
export function MobileDevice({
  showcase,
  totalCount,
  tagList,
  activeMenu,
  activeTag,
  searchQuery,
  filteredMemos,
  lastSyncedId,
  composerValue,
  isSyncing,
  drawerOpen,
  onSelectMenu,
  onToggleTag,
  onSearchChange,
  onComposerValueChange,
  onPublish,
  onOpenDrawer,
  onCloseDrawer,
  onClearTag,
}: MobileDeviceProps) {
  return (
    <div className="relative mx-auto w-full max-w-[320px] select-none rounded-[var(--tone-radius-xl)] bg-tone-subtle p-2.5 shadow-[var(--tone-shadow-border),var(--tone-shadow-popover)]">
      {/* 屏幕面板 */}
      <div className="relative flex h-[560px] flex-col overflow-hidden rounded-[var(--tone-radius-lg)] bg-tone-bg shadow-[var(--tone-shadow-border)]">
        {/* 状态栏 */}
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-tone-border bg-tone-subtle px-5">
          <span className="font-sans tone-tabular text-[length:var(--tone-text-xs)] font-medium text-tone-ink">
            09:41
          </span>
          <div
            aria-hidden="true"
            className="flex h-4 w-16 items-center justify-center rounded-[var(--tone-radius-pill)] bg-tone-border-strong"
          >
            <span className="size-1.5 rounded-[var(--tone-radius-pill)] bg-tone-bg" />
          </div>
          <span className="font-sans tone-tabular text-[length:var(--tone-text-xs)] font-medium text-tone-ink">
            5G
          </span>
        </div>

        {/* 移动端 App 顶栏：汉堡菜单 + 标题 + 筛选提示 */}
        <div className="flex shrink-0 items-center justify-between border-b border-tone-border bg-tone-surface px-3.5 py-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenDrawer}
              className="tone-icon-btn tone-focus tone-touch-target -ms-1 flex cursor-pointer items-center rounded-[var(--tone-radius-sm)] p-1 text-tone-ink transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover"
              aria-label={showcase.ui.openMenuLabel}
            >
              <Menu className="size-4" />
            </button>
            <span className="text-[length:var(--tone-text-caption)] font-semibold tracking-[var(--tone-tracking-heading)] text-tone-ink">
              {activeTag
                ? `#${activeTag}`
                : activeMenu === "timeline"
                  ? showcase.ui.timeline
                  : activeMenu === "archive"
                    ? showcase.ui.archive
                    : showcase.ui.trash}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {activeTag && (
              <button
                type="button"
                onClick={onClearTag}
                className="tone-focus tone-touch-target cursor-pointer rounded-[var(--tone-radius-sm)] px-1 text-[length:var(--tone-text-xs)] font-medium text-tone-ink-secondary hover:text-tone-ink"
              >
                {showcase.ui.clearFilter}
              </button>
            )}
            <span className="font-sans tone-tabular rounded-[var(--tone-radius-pill)] bg-tone-subtle px-2 py-0.5 text-[length:var(--tone-text-xs)] text-tone-ink-muted">
              {filteredMemos.length}
            </span>
          </div>
        </div>

        {/* 手机屏幕主内容区 */}
        <div className="tone-no-scrollbar flex-1 space-y-3 overflow-y-auto p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-tone-ink-faint" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={showcase.ui.searchPlaceholder}
              aria-label={showcase.ui.searchPlaceholder}
              className="tone-input tone-input-focus h-8 w-full rounded-[var(--tone-radius-pill)] border border-[var(--tone-border-control)] bg-tone-input ps-8 pe-3 text-[16px] md:text-[length:var(--tone-text-sm)] text-tone-ink placeholder:text-tone-ink-faint transition-colors duration-[var(--tone-dur-micro)]"
            />
          </div>

          <ShowcaseComposer
            variant="mobile"
            value={composerValue}
            onValueChange={onComposerValueChange}
            onSubmit={onPublish}
            isSyncing={isSyncing}
            placeholder={showcase.ui.composerPlaceholder}
            sendLabel={showcase.ui.send}
            insertTagLabel={showcase.ui.insertTagLabel}
            insertListLabel={showcase.ui.insertListLabel}
          />

          <MemoCardList
            memos={filteredMemos}
            variant="mobile"
            lastSyncedId={lastSyncedId}
            recordPrefix={showcase.ui.recordPrefix}
            emptyTitle={showcase.ui.emptyTitle}
            emptyResetLabel={showcase.ui.emptyReset}
            onReset={
              activeMenu !== "timeline" || activeTag || searchQuery.trim()
                ? onClearTag
                : undefined
            }
            onTagClick={onToggleTag}
          />
        </div>

        {/* 手机底部指示条 */}
        <div className="flex h-5 shrink-0 select-none items-center justify-center border-t border-tone-border bg-tone-subtle">
          <span className="h-1 w-24 rounded-[var(--tone-radius-pill)] bg-tone-border-strong" />
        </div>

        <MobileDrawer
          open={drawerOpen}
          showcase={showcase}
          totalCount={totalCount}
          tagList={tagList}
          activeMenu={activeMenu}
          activeTag={activeTag}
          onSelectMenu={onSelectMenu}
          onToggleTag={onToggleTag}
          onClose={onCloseDrawer}
        />
      </div>
    </div>
  );
}
