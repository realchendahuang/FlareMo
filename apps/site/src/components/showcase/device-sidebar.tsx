import { Archive, Inbox, Trash2 } from "lucide-react";
import type { ShowcaseContent } from "@/content/showcase-i18n";
import { cn } from "@/lib/utils";
import { HEATMAP_TILES, type ShowcaseMenu, type ShowcaseTag } from "./fixtures";

export type SidebarVariant = "desktop" | "drawer";

/** 侧栏 / 抽屉顶部共用的品牌标识（logo + 产品名） */
export function BrandMark() {
  return (
    <>
      <img
        alt=""
        aria-hidden="true"
        className="size-6 shrink-0 dark:hidden"
        decoding="async"
        height={24}
        src="/brand/flaremo-mark-light-300.png"
        width={24}
      />
      <img
        alt=""
        aria-hidden="true"
        className="hidden size-6 shrink-0 dark:block"
        decoding="async"
        height={24}
        src="/brand/flaremo-mark-dark-320.png"
        width={24}
      />
      <span className="text-[length:var(--tone-text-caption)] font-semibold tracking-[var(--tone-tracking-heading)] text-tone-ink">
        FlareMo
      </span>
    </>
  );
}

const STATS_GRID_CLASS: Record<SidebarVariant, string> = {
  desktop: "grid grid-cols-3 border-y border-tone-border py-2 text-center",
  drawer:
    "grid grid-cols-3 rounded-[var(--tone-radius-md)] bg-tone-subtle py-2 text-center",
};

const STATS_VALUE_CLASS: Record<SidebarVariant, string> = {
  desktop:
    "font-sans tone-tabular text-[length:var(--tone-text-base)] font-semibold text-tone-ink",
  drawer:
    "font-sans tone-tabular text-[length:var(--tone-text-caption)] font-semibold text-tone-ink",
};

const HEATMAP_CARD_CLASS: Record<SidebarVariant, string> = {
  desktop: "space-y-1.5 rounded-[var(--tone-radius-md)] bg-tone-subtle p-2.5",
  drawer: "space-y-1 rounded-[var(--tone-radius-md)] bg-tone-subtle p-2",
};

const HEATMAP_GRID_CLASS: Record<SidebarVariant, string> = {
  desktop: "grid grid-flow-col grid-rows-6 justify-between gap-1",
  drawer: "grid grid-flow-col grid-rows-6 justify-between gap-0.5",
};

const HEATMAP_TILE_CLASS: Record<SidebarVariant, string> = {
  desktop: "size-2 rounded-[2px]",
  drawer: "size-1.5 rounded-[2px]",
};

const HEATMAP_TILE_HIGH_CLASS: Record<SidebarVariant, string> = {
  desktop: "bg-tone-primary",
  drawer: "bg-tone-primary",
};

const NAV_CLASS: Record<SidebarVariant, string> = {
  desktop: "space-y-0.5 text-[length:var(--tone-text-sm)]",
  drawer: "space-y-0.5 text-[length:var(--tone-text-sm)]",
};

const NAV_BUTTON_CLASS: Record<SidebarVariant, string> = {
  desktop:
    "tone-nav-item tone-focus flex w-full cursor-pointer items-center justify-between rounded-[var(--tone-radius-sm)] px-2.5 py-1.5 transition-colors duration-[var(--tone-dur-instant)]",
  drawer:
    "tone-nav-item tone-focus flex w-full cursor-pointer items-center justify-between rounded-[var(--tone-radius-sm)] px-2 py-1.5 transition-colors duration-[var(--tone-dur-instant)]",
};

const NAV_ICON_CLASS: Record<SidebarVariant, string> = {
  desktop: "size-4",
  drawer: "size-3.5",
};

const NAV_COUNT_CLASS: Record<SidebarVariant, string> = {
  desktop:
    "font-sans tone-tabular rounded-[var(--tone-radius-pill)] bg-tone-subtle px-1.5 py-0.5 text-[length:var(--tone-text-xs)] text-tone-ink-muted",
  drawer:
    "font-sans tone-tabular rounded-[var(--tone-radius-pill)] bg-tone-subtle px-1.5 py-0.5 text-[length:var(--tone-text-xs)] text-tone-ink-muted",
};

const TAG_BUTTON_CLASS: Record<SidebarVariant, string> = {
  desktop:
    "tone-nav-item tone-focus flex w-full cursor-pointer items-center justify-between rounded-[var(--tone-radius-sm)] px-2.5 py-1 text-[length:var(--tone-text-sm)] transition-colors duration-[var(--tone-dur-instant)]",
  drawer:
    "tone-nav-item tone-focus flex min-h-10 w-full cursor-pointer items-center justify-between rounded-[var(--tone-radius-sm)] px-2 py-1 text-[length:var(--tone-text-sm)] transition-colors duration-[var(--tone-dur-instant)]",
};

const TAG_COUNT_CLASS: Record<SidebarVariant, string> = {
  desktop:
    "font-sans tone-tabular text-[length:var(--tone-text-xs)] text-tone-ink-muted",
  drawer:
    "font-sans tone-tabular text-[length:var(--tone-text-xs)] text-tone-ink-muted",
};

function StatsGrid({
  variant,
  showcase,
  totalCount,
  tagList,
}: {
  variant: SidebarVariant;
  showcase: ShowcaseContent;
  totalCount: number;
  tagList: ShowcaseTag[];
}) {
  return (
    <div className={STATS_GRID_CLASS[variant]}>
      {[
        { id: "records", value: totalCount, label: showcase.ui.statsRecords },
        { id: "tags", value: tagList.length, label: showcase.ui.statsTags },
        { id: "days", value: 1, label: showcase.ui.statsDays },
      ].map((stat) => (
        <div key={stat.id}>
          <div className={STATS_VALUE_CLASS[variant]}>{stat.value}</div>
          <div className="text-[length:var(--tone-text-xs)] text-tone-ink-muted">
            {stat.label}
          </div>
        </div>
      ))}
    </div>
  );
}

function Heatmap({
  variant,
  showcase,
}: {
  variant: SidebarVariant;
  showcase: ShowcaseContent;
}) {
  const isDrawer = variant === "drawer";
  const tiles = isDrawer ? HEATMAP_TILES.slice(0, 48) : HEATMAP_TILES;

  return (
    <div className={HEATMAP_CARD_CLASS[variant]}>
      <div className={HEATMAP_GRID_CLASS[variant]}>
        {tiles.map((tile) => (
          <span
            key={isDrawer ? `mob-${tile.id}` : tile.id}
            className={cn(
              HEATMAP_TILE_CLASS[variant],
              tile.isHigh
                ? HEATMAP_TILE_HIGH_CLASS[variant]
                : tile.isMedium
                  ? "bg-tone-ink-faint"
                  : "bg-tone-border",
            )}
          />
        ))}
      </div>
      <div className="flex justify-between px-0.5 text-[length:var(--tone-text-xs)] text-tone-ink-muted">
        {isDrawer ? (
          <>
            <span>{showcase.ui.months[1]}</span>
            <span>{showcase.ui.months[2]}</span>
            <span>{showcase.ui.months[3]}</span>
          </>
        ) : (
          showcase.ui.months.map((m) => <span key={m}>{m}</span>)
        )}
      </div>
    </div>
  );
}

function MenuNav({
  variant,
  showcase,
  totalCount,
  activeMenu,
  activeTag,
  onSelectMenu,
}: {
  variant: SidebarVariant;
  showcase: ShowcaseContent;
  totalCount: number;
  activeMenu: ShowcaseMenu;
  activeTag: string | null;
  onSelectMenu: (menu: ShowcaseMenu) => void;
}) {
  const items = [
    {
      menu: "timeline" as const,
      icon: Inbox,
      label: showcase.ui.timeline,
      count: totalCount,
      active: activeMenu === "timeline" && !activeTag,
    },
    {
      menu: "archive" as const,
      icon: Archive,
      label: showcase.ui.archive,
      count: 0,
      active: activeMenu === "archive",
    },
    {
      menu: "trash" as const,
      icon: Trash2,
      label: showcase.ui.trash,
      count: 0,
      active: activeMenu === "trash",
    },
  ];

  return (
    <nav className={NAV_CLASS[variant]}>
      {items.map((item) => (
        <button
          key={item.menu}
          type="button"
          onClick={() => onSelectMenu(item.menu)}
          className={cn(
            NAV_BUTTON_CLASS[variant],
            item.active
              ? "bg-tone-selected font-medium text-tone-ink"
              : "font-normal text-tone-ink-secondary hover:bg-tone-hover hover:text-tone-ink",
          )}
        >
          <div className="flex items-center gap-2">
            <item.icon
              className={cn(
                NAV_ICON_CLASS[variant],
                item.active ? "text-tone-ink" : "text-tone-ink-muted",
              )}
            />
            <span>{item.label}</span>
          </div>
          <span className={NAV_COUNT_CLASS[variant]}>{item.count}</span>
        </button>
      ))}
    </nav>
  );
}

function TagList({
  variant,
  showcase,
  tagList,
  activeTag,
  onToggleTag,
}: {
  variant: SidebarVariant;
  showcase: ShowcaseContent;
  tagList: ShowcaseTag[];
  activeTag: string | null;
  onToggleTag: (name: string) => void;
}) {
  return (
    <div className="space-y-1 border-t border-tone-border pt-2">
      <div className="px-2 text-[length:var(--tone-text-xs)] font-medium text-tone-ink-muted">
        {showcase.ui.tagIndex}
      </div>
      <div className="space-y-0.5">
        {tagList.map((tag) => (
          <button
            type="button"
            key={tag.name}
            onClick={() => onToggleTag(tag.name)}
            className={cn(
              TAG_BUTTON_CLASS[variant],
              activeTag === tag.name
                ? "bg-tone-selected font-medium text-tone-ink"
                : "font-normal text-tone-ink-secondary hover:bg-tone-hover hover:text-tone-ink",
            )}
          >
            <span>#{tag.name}</span>
            <span className={TAG_COUNT_CLASS[variant]}>{tag.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

type SidebarCommonProps = {
  showcase: ShowcaseContent;
  totalCount: number;
  tagList: ShowcaseTag[];
  activeMenu: ShowcaseMenu;
  activeTag: string | null;
  onSelectMenu: (menu: ShowcaseMenu) => void;
  onToggleTag: (name: string) => void;
};

export type DeviceSidebarProps = SidebarCommonProps & {
  variant: SidebarVariant;
};

/** 桌面侧栏与手机抽屉共用的导航内容（尺寸与热力图密度由 variant 决定） */
export function DeviceSidebar(props: DeviceSidebarProps) {
  const {
    showcase,
    totalCount,
    tagList,
    activeMenu,
    activeTag,
    onSelectMenu,
    onToggleTag,
  } = props;

  return (
    <>
      <StatsGrid
        variant={props.variant}
        showcase={showcase}
        totalCount={totalCount}
        tagList={tagList}
      />

      <Heatmap variant={props.variant} showcase={showcase} />

      <MenuNav
        variant={props.variant}
        showcase={showcase}
        totalCount={totalCount}
        activeMenu={activeMenu}
        activeTag={activeTag}
        onSelectMenu={onSelectMenu}
      />

      <TagList
        variant={props.variant}
        showcase={showcase}
        tagList={tagList}
        activeTag={activeTag}
        onToggleTag={onToggleTag}
      />
    </>
  );
}
