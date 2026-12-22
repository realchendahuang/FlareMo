import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ShowcaseContent } from "@/content/showcase-i18n";
import { cn } from "@/lib/utils";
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

const DRAWER_EXIT_MS = 220;

/** 移动端侧边抽屉：纯 CSS 过渡遮罩 + 从起始侧滑入的导航面板（支持 Esc 关闭、焦点回退与 RTL） */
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
  const drawerRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(open);

  useEffect(() => {
    if (open) {
      setRendered(true);
      const frame = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(frame);
    }
    setVisible(false);
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setRendered(false);
      return;
    }
    const timer = window.setTimeout(() => setRendered(false), DRAWER_EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const getFocusable = () => {
      const root = drawerRef.current;
      if (!root) return [];
      return Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
    };

    const rafId = window.requestAnimationFrame(() => {
      const first = getFocusable()[0];
      (first ?? drawerRef.current)?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const items = getFocusable();
      if (items.length === 0) {
        e.preventDefault();
        drawerRef.current?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !drawerRef.current?.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !drawerRef.current?.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    };
  }, [open, onClose]);

  if (!rendered) return null;

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          "absolute inset-0 z-[var(--tone-z-dock)] cursor-pointer bg-scrim motion-safe:transition-opacity motion-safe:duration-150",
          visible ? "opacity-100" : "opacity-0",
        )}
      />

      <aside
        ref={drawerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={showcase.ui.openMenuLabel}
        className={cn(
          "tone-sheet absolute inset-y-0 start-0 z-[var(--tone-z-modal)] flex w-[84%] flex-col overflow-hidden border-e border-tone-border bg-tone-surface shadow-[var(--tone-shadow-popover)] motion-safe:transition-transform motion-safe:duration-[220ms] motion-safe:ease-[cubic-bezier(0.32,0.72,0,1)]",
          visible ? "translate-x-0" : "-translate-x-full rtl:translate-x-full",
        )}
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
      </aside>
    </>
  );
}
