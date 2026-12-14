import type { ReactNode } from "react";
import { usePageContentWidth } from "@/components/workspace/workspace-layout";
import type { WorkspaceSidebarContent } from "@/components/workspace/workspace-sidebar";
import {
  SidebarToggleSlot,
  WorkspaceMobileSidebar,
} from "@/components/workspace/workspace-sidebar";
import { cn } from "@/lib/utils";

export function WorkspacePageHeader({
  icon,
  title,
  actions,
  explorer,
  sidebarCollapsed,
  mobileSheetOpen,
  setMobileSheetOpen,
  isScrolled = false,
}: {
  icon?: ReactNode;
  title: ReactNode;
  actions?: ReactNode;
  explorer: WorkspaceSidebarContent;
  mobileSheetOpen: boolean;
  setMobileSheetOpen: (open: boolean) => void;
  sidebarCollapsed: boolean;
  /** The shell's toggle owns collapsing; kept for call-site parity. */
  toggleSidebarCollapsed?: () => void;
  isScrolled?: boolean;
}) {
  const contentWidth = usePageContentWidth();

  return (
    <header
      className={cn(
        "z-[var(--tone-z-header)] shrink-0 border-b motion-safe:transition-[border-color,box-shadow,background-color] motion-safe:duration-200",
        isScrolled
          ? "tone-glass-bar border-tone-border shadow-[var(--tone-shadow-xs)]"
          : "border-transparent bg-tone-bg",
      )}
    >
      {/* The bar spans the whole area beside the sidebar (its hairline and
          blur run edge to edge); its row has the page's content width and
          starts where the column below starts, so the title lines up. */}
      <div
        className="mx-auto flex h-14 w-full items-center gap-1 px-5 md:ms-0 lg:px-2.5"
        style={{ maxWidth: contentWidth }}
      >
        <SidebarToggleSlot collapsed={sidebarCollapsed} />
        <WorkspaceMobileSidebar
          explorer={explorer}
          open={mobileSheetOpen}
          onOpenChange={setMobileSheetOpen}
        />

        <div className="flex min-w-0 flex-1 items-center gap-2">
          {/* min-w-0 on the row as well as the parent: without it the flex
              item keeps its content width and `truncate` on the h1 has nothing
              to shrink into, so a long title ran under the actions. */}
          <div className="flex min-w-0 items-center gap-2 px-1">
            {/* Ink, not flame: the sidebar row already says where you are
                in color; the title repeats it quietly. */}
            {icon ? (
              <span
                aria-hidden="true"
                className="flex shrink-0 text-tone-ink-muted [&_svg]:size-4 [&_svg]:text-current!"
              >
                {icon}
              </span>
            ) : null}
            <h1 className="min-w-0 truncate font-heading text-[15px] leading-none font-semibold tracking-tight text-tone-ink">
              {title}
            </h1>
          </div>
        </div>

        {actions && (
          <div className="flex items-center gap-2 shrink-0">{actions}</div>
        )}
      </div>
    </header>
  );
}
