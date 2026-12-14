import { Settings, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ShowcaseContent } from "@/content/showcase-i18n";
import { BrandMark, DeviceSidebar } from "./device-sidebar";
import type { ShowcaseMenu, ShowcaseTag } from "./fixtures";

type MobileDrawerProps = {
  open: boolean;
  showcase: ShowcaseContent;
  totalCount: number;
  tagList: ShowcaseTag[];
  activeMenu: ShowcaseMenu;
  activeTag: string | null;
  onSelectMenu: (menu: ShowcaseMenu) => void;
  onToggleTag: (name: string) => void;
  onClose: () => void;
};

/** 移动端侧边抽屉：遮罩 + 从起始侧滑入的导航面板 */
export function MobileDrawer({
  open,
  showcase,
  totalCount,
  tagList,
  activeMenu,
  activeTag,
  onSelectMenu,
  onToggleTag,
  onClose,
}: MobileDrawerProps) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 z-[var(--tone-z-dock)] cursor-pointer bg-scrim"
          />

          <motion.aside
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            className="tone-sheet absolute inset-y-0 start-0 z-[var(--tone-z-modal)] flex w-[84%] flex-col overflow-hidden border-e border-tone-border bg-tone-surface shadow-[var(--tone-shadow-popover)]"
          >
            {/* 抽屉顶部 Header */}
            <div className="flex items-center justify-between border-b border-tone-border bg-tone-surface p-3.5">
              <div className="flex items-center gap-2">
                <BrandMark />
                <span className="inline-flex items-center rounded-[var(--tone-radius-pill)] bg-tone-subtle px-2 py-0.5 font-mono text-[length:var(--tone-text-xs)] text-tone-ink-muted">
                  v0.20
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="tone-icon-btn tone-focus cursor-pointer rounded-[var(--tone-radius-sm)] p-1 text-tone-ink-secondary transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover hover:text-tone-ink"
                aria-label="关闭侧边栏"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* 抽屉滚动内容 */}
            <div className="tone-no-scrollbar flex-1 space-y-3.5 overflow-y-auto p-3 text-[length:var(--tone-text-sm)]">
              <DeviceSidebar
                variant="drawer"
                showcase={showcase}
                totalCount={totalCount}
                tagList={tagList}
                activeMenu={activeMenu}
                activeTag={activeTag}
                onSelectMenu={onSelectMenu}
                onToggleTag={onToggleTag}
                onClose={onClose}
              />
            </div>

            {/* 抽屉底部设置 */}
            <div className="flex items-center justify-between border-t border-tone-border bg-tone-subtle p-2.5 text-[length:var(--tone-text-xs)] text-tone-ink-secondary">
              <div className="flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-[var(--tone-radius-pill)] bg-tone-elevated text-[length:var(--tone-text-xs)] font-medium text-tone-ink shadow-[var(--tone-shadow-border)]">
                  K
                </span>
                <span className="text-[length:var(--tone-text-xs)] font-medium text-tone-ink">
                  flaremo-user
                </span>
              </div>
              <Settings
                aria-hidden="true"
                className="size-3.5 text-tone-ink-muted"
              />
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
