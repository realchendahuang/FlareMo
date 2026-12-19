import { Globe2Icon, LockIcon, MicIcon, UsersIcon } from "lucide-react";
import type { Memo, MemoState, MemoVisibility } from "@/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { formatClock } from "@/lib/transcript";
import { cn } from "@/lib/utils";

/**
 * The timeline's voice-capture face (rollout §4.3, D5): a mic badge with the
 * recording length. Playback stays on the detail page — the card only
 * identifies the note as spoken.
 */
export function VoiceBadge({ memo }: { memo: Memo }) {
  const { t } = useI18n();
  const duration = memo.payload.durationSeconds;
  return (
    <Badge
      className="rounded-[var(--tone-radius-sm)]"
      variant="outline"
      title={t("capture.title")}
    >
      <MicIcon />
      {typeof duration === "number" &&
        Number.isFinite(duration) &&
        duration > 0 && (
          <span className="tone-tabular">{formatClock(duration)}</span>
        )}
    </Badge>
  );
}

/**
 * A shared space shows one quiet, clickable badge instead of a text label:
 * clicking it directly opens the visibility and sharing management dialog.
 * Private notes (the common case) render nothing at all.
 */
export function VisibilityBadge({
  visibility,
  onClick,
}: {
  visibility: MemoVisibility;
  onClick?: () => void;
}) {
  const { t } = useI18n();
  const icon =
    visibility === "public" ? (
      <Globe2Icon className="size-3.5" />
    ) : visibility === "protected" ? (
      <UsersIcon className="size-3.5" />
    ) : (
      <LockIcon className="size-3.5" />
    );
  const label =
    visibility === "public"
      ? t("visibility.public")
      : visibility === "protected"
        ? t("visibility.protected")
        : t("visibility.private");

  if (visibility === "private") return null;

  return (
    <Button
      type="button"
      size="icon-xs"
      variant="ghost"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      aria-label={label}
      title={label}
      className={cn(
        "relative size-6 rounded-[var(--tone-radius-sm)] text-tone-ink-muted [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2.5",
        visibility === "public"
          ? "hover:bg-tone-accent-soft hover:text-tone-accent-ink"
          : "hover:bg-tone-hover hover:text-tone-ink",
      )}
    >
      {icon}
    </Button>
  );
}

export function stateLabel(
  state: MemoState,
  t: ReturnType<typeof useI18n>["t"],
) {
  switch (state) {
    case "archived":
      return t("memo.stateArchived");
    case "trashed":
      return t("memo.stateTrashed");
    case "deleted":
      return t("memo.stateDeleted");
    default:
      return state;
  }
}
