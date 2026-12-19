import { ClipboardIcon, Link2Icon, Link2OffIcon } from "lucide-react";
import { useState } from "react";
import type { MemoContext } from "@/api";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { TabsContent } from "@/components/ui/tabs";
import { useClipboard } from "@/hooks/use-clipboard";
import { useI18n } from "@/i18n";

export function SharingTab({
  context,
  sharePending,
  revokePending,
  onCreateShare,
  onRevoke,
}: {
  context: MemoContext;
  sharePending: boolean;
  revokePending: boolean;
  onCreateShare: () => void;
  onRevoke: (share: string) => Promise<void> | void;
}) {
  const { t } = useI18n();
  const { copy } = useClipboard({
    successMessage: t("toast.copied"),
    errorMessage: t("toast.copyFailed"),
  });
  return (
    <TabsContent
      className="flex flex-col gap-3 pt-4"
      keepMounted
      value="sharing"
    >
      <div>
        <Button
          disabled={sharePending}
          loading={sharePending}
          size="sm"
          variant={context.shares.length > 0 ? "outline" : "default"}
          onClick={onCreateShare}
        >
          <Link2Icon data-icon="inline-start" />
          {t("detail.createShare")}
        </Button>
      </div>
      {context.shares.length === 0 && (
        <Empty className="min-h-40 rounded-[var(--tone-radius-lg)] bg-tone-subtle py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Link2Icon />
            </EmptyMedia>
            <EmptyDescription>{t("detail.noShares")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {context.shares.map((share) => (
        <ShareRow
          key={share.name}
          revokePending={revokePending}
          token={share.token}
          onCopy={(url) => void copy(url)}
          onRevoke={() => onRevoke(share.id)}
        />
      ))}
    </TabsContent>
  );
}

function ShareRow({
  token,
  revokePending,
  onCopy,
  onRevoke,
}: {
  token: string;
  revokePending: boolean;
  onCopy: (url: string) => void;
  onRevoke: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const url = `${globalThis.location.origin}/share/${token}`;

  const handleConfirm = async () => {
    if (revokePending) return;
    try {
      await onRevoke();
      setConfirmOpen(false);
    } catch {
      // Mutation toast reports the error; keep dialog open to retry.
    }
  };

  return (
    <div className="flex items-center gap-1 rounded-[var(--tone-radius-md)] bg-tone-subtle py-1.5 ps-3 pe-1.5">
      <a
        className="tone-focus inline-flex min-w-0 flex-1 items-center truncate rounded-[var(--tone-radius-sm)] font-mono text-xs text-tone-ink-muted transition-colors hover:text-tone-ink [@media(any-pointer:coarse)]:min-h-11"
        href={url}
        rel="noopener"
        target="_blank"
      >
        <span className="truncate">{url}</span>
      </a>
      <Button
        aria-label={t("common.copy")}
        size="icon-sm"
        title={t("common.copy")}
        variant="ghost"
        onClick={() => onCopy(url)}
      >
        <ClipboardIcon />
      </Button>
      <AlertDialog
        open={confirmOpen}
        onOpenChange={(next) => {
          if (!revokePending) setConfirmOpen(next);
        }}
      >
        <AlertDialogTrigger
          render={
            <Button
              aria-label={t("detail.revokeShare")}
              disabled={revokePending}
              size="icon-sm"
              title={t("detail.revokeShare")}
              variant="ghost"
            >
              <Link2OffIcon />
            </Button>
          }
        />
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("detail.revokeShareTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("detail.revokeShareDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokePending}>
              {t("common.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={revokePending}
              variant="destructive"
              onClick={(event) => {
                event.preventDefault();
                void handleConfirm();
              }}
            >
              {revokePending && <Spinner data-icon="inline-start" />}
              {t("detail.revokeShare")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
