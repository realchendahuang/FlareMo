import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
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

/** 移动端侧边抽屉：遮罩 + 从起始侧滑入的导航面板（支持 Esc 关闭与 RTL 方向） */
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
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const isRtl =
    typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const hiddenX = isRtl ? "100%" : "-100%";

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
            role="dialog"
            aria-modal="true"
            aria-label={showcase.ui.openMenuLabel}
            initial={{ x: hiddenX }}
            animate={{ x: 0 }}
            exit={{ x: hiddenX }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            className="tone-sheet absolute inset-y-0 start-0 z-[var(--tone-z-modal)] flex w-[84%] flex-col overflow-hidden border-e border-tone-border bg-tone-surface shadow-[var(--tone-shadow-popover)]"
          >
            {/* 抽屉顶部 Header */}
            <div className="flex items-center justify-between border-b border-tone-border bg-tone-surface p-3.5">
              <div className="flex items-center gap-2">
                <BrandMark />
              </div>
              <button
                type="button"
                onClick={onClose}
                className="tone-icon-btn tone-focus tone-touch-target cursor-pointer rounded-[var(--tone-radius-sm)] p-1 text-tone-ink-secondary transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover hover:text-tone-ink"
                aria-label={showcase.ui.closeMenuLabel}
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
              />
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
