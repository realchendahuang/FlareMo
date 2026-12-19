import { useEffect, useRef, useState } from "react";
import type { ShowcaseContent } from "@/content/showcase-i18n";
import { DesktopDevice } from "./showcase/desktop-device";
import {
  createInitialMemos,
  type Memo,
  type ShowcaseMenu,
} from "./showcase/fixtures";
import { MobileDevice } from "./showcase/mobile-device";

const TAG_REGEX = /#([\p{L}\p{N}_-]+)/gu;

export function InteractiveShowcase({
  showcase,
}: {
  showcase: ShowcaseContent;
}) {
  const [memos, setMemos] = useState<Memo[]>(() =>
    createInitialMemos(showcase),
  );
  const [activeMenu, setActiveMenu] = useState<ShowcaseMenu>("timeline");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSyncTimer = () => {
    if (syncTimerRef.current !== null) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
  };

  // 当外部语言切换时，重置并切换默认展示内容
  useEffect(() => {
    clearSyncTimer();
    setMemos(createInitialMemos(showcase));
    setActiveTag(null);
    setActiveMenu("timeline");
    setIsSyncing(false);
    return clearSyncTimer;
  }, [showcase]);

  const [searchQuery, setSearchQuery] = useState("");
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [presetIndex, setPresetIndex] = useState(0);

  // 输入框草稿与同步状态
  const [desktopInput, setDesktopInput] = useState("");
  const [mobileInput, setMobileInput] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedId, setLastSyncedId] = useState<string | null>(null);

  const totalCount = memos.length + 63;
  const tagList = showcase.ui.tags;

  // 发布新笔记
  const publishMemo = (rawText: string, fromMobile = false) => {
    if (isSyncing) return;
    let text = rawText.trim();
    if (!text) {
      const presets = showcase.presets;
      text = presets[presetIndex % presets.length].text;
      setPresetIndex((prev) => prev + 1);
    }

    setIsSyncing(true);

    const extractedTags = Array.from(
      new Set(Array.from(text.matchAll(TAG_REGEX), (match) => match[1])),
    );
    const tags =
      extractedTags.length > 0
        ? extractedTags
        : [showcase.ui.tags[2]?.name || "ideas"];

    const matchedPreset = showcase.presets.find((p) => p.text === text);
    const title =
      matchedPreset?.title ??
      (text.length > 18 ? `${text.slice(0, 16)}...` : text);
    const quote = matchedPreset?.quote;
    const cleanContent = text.replace(TAG_REGEX, "").trim();

    const newId = `memo-${Date.now()}`;
    const nextOrder = memos.length > 0 ? memos[0].orderNumber + 1 : 66;

    clearSyncTimer();
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      const newMemo: Memo = {
        id: newId,
        orderNumber: nextOrder,
        timeLabel: showcase.ui.justNow,
        title,
        content: cleanContent || text,
        quote,
        tags,
        isNew: true,
      };

      setMemos((prev) => [newMemo, ...prev]);
      setLastSyncedId(newId);
      setActiveMenu("timeline");
      if (fromMobile) setMobileInput("");
      else setDesktopInput("");
      setIsSyncing(false);
    }, 220);
  };

  const filteredMemos =
    activeMenu !== "timeline"
      ? []
      : memos.filter((m) => {
          if (activeTag && !m.tags.includes(activeTag)) return false;
          if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            return (
              m.title.toLowerCase().includes(q) ||
              m.content.toLowerCase().includes(q) ||
              m.tags.some((t) => t.toLowerCase().includes(q))
            );
          }
          return true;
        });

  const resetView = () => {
    setActiveMenu("timeline");
    setActiveTag(null);
    setSearchQuery("");
  };

  // 双端共享的菜单 / 标签选择动作（抽屉额外关闭自身，时间线额外清空标签筛选）
  const selectMenu = (menu: ShowcaseMenu, closeDrawer = false) => {
    setActiveMenu(menu);
    if (menu === "timeline") setActiveTag(null);
    if (closeDrawer) setMobileDrawerOpen(false);
  };

  const toggleTag = (name: string) => {
    setActiveMenu("timeline");
    setActiveTag((prev) => (prev === name ? null : name));
  };

  return (
    <section className="container-x text-tone-ink">
      {/* 双端交互演示模型 */}
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_310px] xl:grid-cols-[1fr_330px]">
        <DesktopDevice
          showcase={showcase}
          totalCount={totalCount}
          tagList={tagList}
          activeMenu={activeMenu}
          activeTag={activeTag}
          searchQuery={searchQuery}
          filteredMemos={filteredMemos}
          lastSyncedId={lastSyncedId}
          composerValue={desktopInput}
          isSyncing={isSyncing}
          onSelectMenu={(menu) => selectMenu(menu)}
          onToggleTag={toggleTag}
          onSearchChange={setSearchQuery}
          onClearFilter={resetView}
          onComposerValueChange={setDesktopInput}
          onPublish={() => publishMemo(desktopInput, false)}
        />

        <MobileDevice
          showcase={showcase}
          totalCount={totalCount}
          tagList={tagList}
          activeMenu={activeMenu}
          activeTag={activeTag}
          searchQuery={searchQuery}
          filteredMemos={filteredMemos}
          lastSyncedId={lastSyncedId}
          composerValue={mobileInput}
          isSyncing={isSyncing}
          drawerOpen={mobileDrawerOpen}
          onSelectMenu={(menu) => selectMenu(menu, true)}
          onToggleTag={(name) => {
            toggleTag(name);
            setMobileDrawerOpen(false);
          }}
          onSearchChange={setSearchQuery}
          onComposerValueChange={setMobileInput}
          onPublish={() => publishMemo(mobileInput, true)}
          onOpenDrawer={() => setMobileDrawerOpen(true)}
          onCloseDrawer={() => setMobileDrawerOpen(false)}
          onClearTag={resetView}
        />
      </div>
    </section>
  );
}
