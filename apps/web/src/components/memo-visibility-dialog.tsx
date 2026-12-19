import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  Globe2Icon,
  LockIcon,
  UsersIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { listShares, type Memo, type MemoVisibility, type Share } from "@/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useClipboard } from "@/hooks/use-clipboard";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

type MemoVisibilityDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memo: Memo;
  share?: Share;
  /** When explicitly false, hide the team option unless already protected. */
  hasTeam?: boolean;
  onUpdateVisibility: (visibility: MemoVisibility) => Promise<void>;
  onShare: (id: string) => Promise<Share>;
  onRevokeShare?: (share: Share) => void;
};

export function MemoVisibilityDialog({
  open,
  onOpenChange,
  memo,
  share,
  hasTeam,
  onUpdateVisibility,
  onShare,
  onRevokeShare,
}: MemoVisibilityDialogProps) {
  const { t } = useI18n();
  const [isUpdating, setIsUpdating] = useState(false);
  const [ensuredShare, setEnsuredShare] = useState<Share | undefined>(share);
  const { copied, copy } = useClipboard();

  // Sync share when prop changes
  useEffect(() => {
    setEnsuredShare(share);
  }, [share]);

  const activeShare = ensuredShare ?? share;
  const shareUrl = activeShare
    ? `${globalThis.location.origin}/share/${activeShare.token}`
    : undefined;

  const handleSelectVisibility = async (nextVisibility: MemoVisibility) => {
    if (nextVisibility === memo.visibility || isUpdating) return;
    setIsUpdating(true);
    try {
      await onUpdateVisibility(nextVisibility);
      if (nextVisibility === "public") {
        if (!activeShare) {
          const newShare = await onShare(memo.id);
          setEnsuredShare(newShare);
        }
      } else if (activeShare) {
        onRevokeShare?.(activeShare);
        setEnsuredShare(undefined);
      } else if (memo.visibility === "public" && onRevokeShare) {
        // The caller may not know a share created in an earlier session:
        // look up live links and revoke them so demotion kills every URL.
        const { shares } = await listShares(memo.name);
        for (const liveShare of shares) onRevokeShare(liveShare);
      }
    } catch {
      // Handled by parent mutation toast
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCopy = async () => {
    let url = shareUrl;
    if (!url) {
      try {
        const newShare = await onShare(memo.id);
        setEnsuredShare(newShare);
        url = `${globalThis.location.origin}/share/${newShare.token}`;
      } catch {
        toast.error(t("share.copyFailed"));
        return;
      }
    }
    await copy(url);
  };

  const options: Array<{
    value: MemoVisibility;
    icon: typeof LockIcon;
    label: string;
    description: string;
  }> = [
    {
      value: "private",
      icon: LockIcon,
      label: t("visibility.private"),
      description: t("visibility.privateDescription"),
    },
    ...(hasTeam !== false || memo.visibility === "protected"
      ? [
          {
            value: "protected" as const,
            icon: UsersIcon,
            label: t("visibility.protected"),
            description: t("visibility.protectedDescription"),
          },
        ]
      : []),
    {
      value: "public",
      icon: Globe2Icon,
      label: t("visibility.public"),
      description: t("visibility.publicDescription"),
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("memo.visibilityAndShare")}</DialogTitle>
        </DialogHeader>

        <div
          aria-label={t("memo.visibilityAndShare")}
          className="flex flex-col divide-y divide-tone-border-subtle py-1"
          role="radiogroup"
          onKeyDown={(event) => {
            if (
              event.key !== "ArrowDown" &&
              event.key !== "ArrowUp" &&
              event.key !== "ArrowRight" &&
              event.key !== "ArrowLeft"
            ) {
              return;
            }
            const radios = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>(
                '[role="radio"]:not(:disabled)',
              ),
            );
            if (radios.length === 0) return;
            const current = radios.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            if (current < 0) return;
            event.preventDefault();
            const isRtl = document.documentElement.dir === "rtl";
            const forward =
              event.key === "ArrowDown" ||
              (event.key === "ArrowRight" && !isRtl) ||
              (event.key === "ArrowLeft" && isRtl);
            const next =
              radios[
                (current + (forward ? 1 : -1) + radios.length) % radios.length
              ];
            next?.focus();
            next?.click();
          }}
        >
          {options.map((option) => {
            const Icon = option.icon;
            const isSelected = memo.visibility === option.value;
            return (
              <Button
                aria-checked={isSelected}
                className={cn(
                  "h-auto min-h-11 w-full justify-start gap-3 rounded-[var(--tone-radius-md)] px-2.5 py-3 text-start whitespace-normal disabled:cursor-wait disabled:text-tone-ink-disabled disabled:opacity-100",
                  isSelected
                    ? "bg-tone-selected text-tone-ink hover:bg-tone-selected"
                    : "text-tone-ink hover:bg-tone-hover",
                )}
                disabled={isUpdating}
                key={option.value}
                role="radio"
                tabIndex={isSelected ? 0 : -1}
                type="button"
                variant="ghost"
                onClick={() => void handleSelectVisibility(option.value)}
              >
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "size-4 shrink-0",
                    isSelected ? "text-tone-accent-ink" : "text-tone-ink-muted",
                  )}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-tone-ink">
                    {option.label}
                  </span>
                  <span className="text-[13px] font-normal text-tone-ink-muted">
                    {option.description}
                  </span>
                </span>
                {isSelected && (
                  <CheckIcon className="size-4 shrink-0 text-tone-accent-ink" />
                )}
              </Button>
            );
          })}
        </div>

        {memo.visibility === "public" && (
          <div className="flex flex-col gap-2 rounded-[var(--tone-radius-lg)] bg-tone-subtle p-3 motion-safe:animate-fade motion-safe:duration-150">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-tone-ink">
                {t("share.publicLink")}
              </span>
              {isUpdating && (
                <span className="flex items-center gap-1 text-xs text-tone-ink-muted">
                  <Spinner className="size-3" />
                  {t("share.generatingLink")}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="text"
                readOnly
                value={shareUrl ?? ""}
                placeholder={t("share.generatingLink")}
                className="min-w-0 flex-1 font-mono text-base select-all md:text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant={copied ? "secondary" : "outline"}
                onClick={() => void handleCopy()}
                className="min-w-[6.5rem] shrink-0 gap-1.5"
                disabled={isUpdating}
              >
                {copied ? (
                  <>
                    <CheckIcon className="size-3.5 text-[var(--tone-success-ink)] motion-safe:animate-scale-in" />
                    <span>{t("toast.linkCopied")}</span>
                  </>
                ) : (
                  <>
                    <CopyIcon className="size-3.5" />
                    <span>{t("share.copyLink")}</span>
                  </>
                )}
              </Button>
              {shareUrl && (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  title={t("share.openLink")}
                  aria-label={t("share.openLink")}
                  onClick={() => {
                    window.open(shareUrl, "_blank", "noopener,noreferrer");
                  }}
                  className="shrink-0 text-tone-ink-muted hover:text-tone-ink"
                >
                  <ExternalLinkIcon className="size-3.5" />
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
