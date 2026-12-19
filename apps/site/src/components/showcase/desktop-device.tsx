import { Lock, Search } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import type { ShowcaseContent } from "@/content/showcase-i18n";
import { ShowcaseComposer } from "./composer";
import { BrandMark, DeviceSidebar } from "./device-sidebar";
import type { Memo, ShowcaseMenu, ShowcaseTag } from "./fixtures";
import { MemoCardList } from "./memo-card";

type DesktopDeviceProps = {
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
  onSelectMenu: (menu: ShowcaseMenu) => void;
  onToggleTag: (name: string) => void;
  onSearchChange: (value: string) => void;
  onClearFilter: () => void;
  onComposerValueChange: Dispatch<SetStateAction<string>>;
  onPublish: () => void;
};

/** 电脑端设备：桌面视窗交互模型 */
export function DesktopDevice({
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
  onSelectMenu,
  onToggleTag,
  onSearchChange,
  onClearFilter,
  onComposerValueChange,
  onPublish,
}: DesktopDeviceProps) {
  const viewTitle = activeTag
    ? `#${activeTag}`
    : activeMenu === "archive"
      ? showcase.ui.archive
      : activeMenu === "trash"
        ? showcase.ui.trash
        : showcase.ui.timeline;
  const hasFilter =
    activeMenu !== "timeline" ||
    Boolean(activeTag) ||
    Boolean(searchQuery.trim());

  return (
    <div className="relative overflow-hidden rounded-[var(--tone-radius-xl)] bg-tone-bg shadow-[var(--tone-shadow-border),var(--tone-shadow-popover)]">
      {/* 桌面端浏览器顶栏 */}
      <div className="flex h-10 items-center justify-between border-b border-tone-border bg-tone-subtle px-4">
        <div className="flex items-center gap-2" aria-hidden="true">
          <span className="size-2.5 rounded-[var(--tone-radius-pill)] bg-tone-border-strong" />
          <span className="size-2.5 rounded-[var(--tone-radius-pill)] bg-tone-border-strong" />
          <span className="size-2.5 rounded-[var(--tone-radius-pill)] bg-tone-border-strong" />
        </div>

        {/* 居中网址栏（无嵌套描边，采用表面层级区分） */}
        <div className="flex h-6.5 w-64 items-center justify-center gap-1.5 rounded-[var(--tone-radius-sm)] bg-tone-surface px-3 text-[length:var(--tone-text-xs)] text-tone-ink-secondary shadow-[var(--tone-shadow-xs)] sm:w-80">
          <Lock className="size-3 text-tone-ink-muted" />
          <span className="font-mono">https://app.flaremo.app</span>
        </div>

        <div className="hidden items-center gap-1.5 font-mono text-[length:var(--tone-text-xs)] text-tone-ink-muted sm:flex">
          <span>Cloudflare Workers</span>
        </div>
      </div>

      {/* 电脑端内部结构：左侧资源管理器 + 右侧时间线 */}
      <div className="grid min-h-[580px] grid-cols-1 bg-tone-bg md:grid-cols-[215px_1fr] lg:grid-cols-[228px_1fr]">
        {/* 左侧边栏 (FlareMo Explorer) */}
        <aside className="tone-no-scrollbar hidden max-h-[620px] select-none space-y-4 overflow-y-auto border-e border-tone-border bg-tone-sidebar p-4 md:block">
          <div className="flex items-center gap-2">
            <BrandMark />
          </div>

          <DeviceSidebar
            variant="desktop"
            showcase={showcase}
            totalCount={totalCount}
            tagList={tagList}
            activeMenu={activeMenu}
            activeTag={activeTag}
            onSelectMenu={onSelectMenu}
            onToggleTag={onToggleTag}
          />
        </aside>

        {/* 右侧主工作区 (时间线 + 发送器) */}
        <div className="tone-scrollbar max-h-[620px] space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* 顶部标题栏与搜索条 */}
          <div className="flex items-center justify-between gap-3 border-b border-tone-border pb-2.5">
            <div className="flex items-center gap-2 text-[length:var(--tone-text-caption)] font-semibold text-tone-ink">
              <span className="text-tone-ink-faint">/</span>
              <span>{viewTitle}</span>
              {hasFilter && (
                <button
                  type="button"
                  onClick={onClearFilter}
                  className="tone-focus tone-touch-target cursor-pointer rounded-[var(--tone-radius-sm)] px-1.5 text-[length:var(--tone-text-xs)] font-normal text-tone-ink-secondary transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover hover:text-tone-ink"
                >
                  {showcase.ui.emptyReset}
                </button>
              )}
            </div>

            <div className="relative w-44 sm:w-56">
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
          </div>

          <ShowcaseComposer
            variant="desktop"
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
            variant="desktop"
            lastSyncedId={lastSyncedId}
            recordPrefix={showcase.ui.recordPrefix}
            emptyTitle={showcase.ui.emptyTitle}
            emptyResetLabel={showcase.ui.emptyReset}
            onReset={hasFilter ? onClearFilter : undefined}
            onTagClick={onToggleTag}
          />
        </div>
      </div>
    </div>
  );
}
