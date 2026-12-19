import { CheckIcon, ClipboardIcon, KeyRoundIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TranslationKey } from "@/i18n";

/**
 * One-time secret reveal: an activation link, a password reset link, or a
 * personal access token. The value is shown once and never stored in
 * plaintext, so this modal is the operator's only chance to hand it over —
 * it stays open until they dismiss it explicitly.
 */
export function SecretRevealDialog({
  closeLabelKey,
  copied,
  copyLabelKey,
  description,
  onCopy,
  onOpenChange,
  open,
  t,
  titleKey,
  value,
}: {
  closeLabelKey: TranslationKey;
  copied: boolean;
  copyLabelKey: TranslationKey;
  description: string;
  onCopy: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  t: (key: TranslationKey) => string;
  titleKey: TranslationKey;
  value: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pe-7">{t(titleKey)}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex items-start gap-2.5 rounded-[var(--tone-radius-md)] border border-tone-border bg-tone-subtle px-3 py-2.5">
          <KeyRoundIcon
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-tone-ink-muted"
          />
          <code className="min-w-0 flex-1 overflow-x-auto font-mono text-xs break-all text-tone-ink">
            {value}
          </code>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant={copied ? "default" : "outline"}
            onClick={() => onOpenChange(false)}
          >
            {t(closeLabelKey)}
          </Button>
          <Button
            type="button"
            variant={copied ? "outline" : "default"}
            onClick={onCopy}
          >
            {copied ? (
              <CheckIcon data-icon="inline-start" />
            ) : (
              <ClipboardIcon data-icon="inline-start" />
            )}
            {copied ? t("auth.copied") : t(copyLabelKey)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
