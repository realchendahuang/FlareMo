import { Hash, List, Loader2, Send } from "lucide-react";
import type { Dispatch, KeyboardEvent, SetStateAction } from "react";
import { cn } from "@/lib/utils";
import type { ShowcaseDevice } from "./fixtures";

const WRAPPER_CLASS: Record<ShowcaseDevice, string> = {
  desktop:
    "tone-card rounded-[var(--tone-radius-lg)] bg-tone-surface p-4 space-y-3",
  mobile:
    "tone-card rounded-[var(--tone-radius-lg)] bg-tone-surface p-3 space-y-2",
};

const TEXTAREA_CLASS: Record<ShowcaseDevice, string> = {
  desktop:
    "tone-textarea tone-focus w-full resize-none rounded-[var(--tone-radius-sm)] border-0 bg-transparent p-0 shadow-none text-[16px] md:text-[length:var(--tone-text-caption)] text-tone-ink placeholder:text-tone-ink-faint leading-[var(--tone-leading-normal)]",
  mobile:
    "tone-textarea tone-focus w-full resize-none rounded-[var(--tone-radius-sm)] border-0 bg-transparent p-0 shadow-none text-[16px] md:text-[length:var(--tone-text-sm)] text-tone-ink placeholder:text-tone-ink-faint leading-[var(--tone-leading-normal)]",
};

const TOOLBAR_CLASS: Record<ShowcaseDevice, string> = {
  desktop: "flex items-center justify-between pt-2 border-t border-tone-border",
  mobile: "flex items-center justify-between pt-1",
};

const TOOL_GROUP_CLASS: Record<ShowcaseDevice, string> = {
  desktop: "flex items-center gap-2 text-tone-ink-secondary",
  mobile: "flex items-center gap-1.5 text-tone-ink-secondary",
};

const TOOL_BUTTON_CLASS: Record<ShowcaseDevice, string> = {
  desktop:
    "tone-icon-btn tone-focus tone-touch-target rounded-[var(--tone-radius-sm)] p-1 cursor-pointer hover:bg-tone-hover hover:text-tone-ink transition-colors duration-[var(--tone-dur-micro)]",
  mobile:
    "tone-icon-btn tone-focus tone-touch-target rounded-[var(--tone-radius-sm)] p-1 cursor-pointer hover:bg-tone-hover hover:text-tone-ink transition-colors duration-[var(--tone-dur-micro)]",
};

const TOOL_ICON_CLASS: Record<ShowcaseDevice, string> = {
  desktop: "size-4",
  mobile: "size-3.5",
};

const SEND_CLASS: Record<ShowcaseDevice, string> = {
  desktop:
    "tone-btn tone-focus tone-pressable relative inline-flex items-center justify-center gap-1.5 rounded-[var(--tone-radius-pill)] bg-tone-primary px-4 py-1.5 text-[length:var(--tone-text-xs)] font-medium text-tone-primary-fg shadow-[var(--tone-bevel-primary),var(--tone-shadow-xs)] hover:bg-tone-primary-hover transition-[background-color,transform] duration-[var(--tone-dur-control)] ease-[var(--tone-ease-out)] cursor-pointer disabled:opacity-50",
  mobile:
    "tone-btn tone-focus tone-pressable relative inline-flex items-center justify-center gap-1 rounded-[var(--tone-radius-pill)] bg-tone-primary px-3 py-1 text-[length:var(--tone-text-xs)] font-medium text-tone-primary-fg shadow-[var(--tone-bevel-primary),var(--tone-shadow-xs)] hover:bg-tone-primary-hover transition-[background-color,transform] duration-[var(--tone-dur-control)] ease-[var(--tone-ease-out)] cursor-pointer disabled:opacity-50",
};

type ShowcaseComposerProps = {
  variant: ShowcaseDevice;
  value: string;
  onValueChange: Dispatch<SetStateAction<string>>;
  onSubmit: () => void;
  isSyncing: boolean;
  placeholder: string;
  sendLabel: string;
  insertTagLabel: string;
  insertListLabel: string;
};

/** 桌面 / 手机共用的笔记发送器（含 CJK IME isComposing 守卫与定宽加载态） */
export function ShowcaseComposer({
  variant,
  value,
  onValueChange,
  onSubmit,
  isSyncing,
  placeholder,
  sendLabel,
  insertTagLabel,
  insertListLabel,
}: ShowcaseComposerProps) {
  const isMobile = variant === "mobile";

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (!isSyncing) onSubmit();
    }
  };

  return (
    <div className={WRAPPER_CLASS[variant]}>
      <textarea
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={placeholder}
        rows={isMobile ? 2 : 3}
        className={TEXTAREA_CLASS[variant]}
      />

      <div className={TOOLBAR_CLASS[variant]}>
        <div className={TOOL_GROUP_CLASS[variant]}>
          <button
            type="button"
            onClick={() => onValueChange((prev) => `${prev} #`)}
            className={TOOL_BUTTON_CLASS[variant]}
            aria-label={insertTagLabel}
            title={isMobile ? undefined : insertTagLabel}
          >
            <Hash className={TOOL_ICON_CLASS[variant]} />
          </button>
          <button
            type="button"
            onClick={() => onValueChange((prev) => `${prev}\n• `)}
            className={TOOL_BUTTON_CLASS[variant]}
            aria-label={insertListLabel}
            title={isMobile ? undefined : insertListLabel}
          >
            <List className={TOOL_ICON_CLASS[variant]} />
          </button>
        </div>

        <button
          type="button"
          onClick={onSubmit}
          disabled={isSyncing}
          aria-busy={isSyncing || undefined}
          className={SEND_CLASS[variant]}
        >
          <span
            className={cn(
              "inline-flex items-center gap-1.5",
              isSyncing && "invisible",
            )}
          >
            <Send className={isMobile ? "size-3" : "size-3.5"} />
            <span>{sendLabel}</span>
          </span>
          {isSyncing && (
            <Loader2
              aria-hidden="true"
              className="absolute size-3.5 motion-safe:animate-spin"
            />
          )}
        </button>
      </div>
    </div>
  );
}
