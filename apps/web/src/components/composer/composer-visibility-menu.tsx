import { CheckIcon, LockIcon, UsersIcon } from "lucide-react";
import type { MemoVisibility } from "@/api";
import { SendButton } from "@/components/composer/send-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

const SUBMIT_HINT =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
    ? "⌘↵"
    : "Ctrl ↵";

/**
 * The composer's right rail: the personal/team visibility picker (only for
 * members who can choose) and the round send button, which submits the form.
 * The current visibility decides which of the two items is inert, so picking
 * the active one is a no-op rather than a redundant draft write.
 */
export function ComposerVisibilityMenu({
  showVisibility,
  visibility,
  isPending,
  isUploadingImages,
  canSubmit,
  voiceActive,
  onVisibilityChange,
}: {
  showVisibility: boolean;
  visibility: MemoVisibility;
  isPending: boolean;
  isUploadingImages: boolean;
  canSubmit: boolean;
  voiceActive: boolean;
  /** Records the pick in the draft and persists the per-space preference. */
  onVisibilityChange: (visibility: MemoVisibility) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex shrink-0 items-center gap-1.5 self-center">
      {showVisibility && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                aria-label={t("composer.visibility.aria")}
                className={cn(
                  "h-7 gap-1 rounded-[var(--tone-radius-pill)] border px-2.5 text-xs font-normal transition-colors",
                  visibility === "protected"
                    ? "border-tone-accent-border bg-tone-accent-soft text-tone-accent-ink hover:bg-tone-accent-soft hover:text-tone-accent-ink"
                    : "border-tone-border bg-tone-surface text-tone-ink-muted hover:text-tone-ink",
                )}
                disabled={isPending}
                size="sm"
                type="button"
                variant="ghost"
              />
            }
          >
            {visibility === "protected" ? (
              <UsersIcon data-icon="inline-start" className="size-3.5" />
            ) : (
              <LockIcon data-icon="inline-start" className="size-3.5" />
            )}
            <span
              className={cn(visibility === "private" && "hidden sm:inline")}
            >
              {visibility === "protected"
                ? t("composer.visibility.team")
                : t("composer.visibility.personal")}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => {
                if (visibility === "private") return;
                onVisibilityChange("private");
              }}
            >
              <LockIcon />
              <span className="flex-1">
                {t("composer.visibility.personal")}
              </span>
              {visibility === "private" && (
                <CheckIcon className="ms-2 size-3.5" />
              )}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (visibility === "protected") return;
                onVisibilityChange("protected");
              }}
            >
              <UsersIcon />
              <span className="flex-1">{t("composer.visibility.team")}</span>
              {visibility === "protected" && (
                <CheckIcon className="ms-2 size-3.5" />
              )}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {/* Shortcut hint, outside the button so its accessible name stays
          exactly "Send". Appears only once there is something to send. */}
      {canSubmit && !isPending && (
        <span
          aria-hidden="true"
          className="pointer-events-none hidden items-center gap-0.5 font-sans text-xs text-tone-ink-muted select-none motion-safe:animate-fade md:inline-flex"
        >
          {SUBMIT_HINT}
        </span>
      )}
      <SendButton
        canSubmit={canSubmit}
        disabled={isUploadingImages || voiceActive}
        isPending={isPending}
      />
    </div>
  );
}
