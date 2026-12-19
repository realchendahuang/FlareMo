import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronDownIcon } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import type { Article } from "@/api";
import { publishArticle, unpublishArticle, updateArticle } from "@/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useClipboard } from "@/hooks/use-clipboard";
import { useI18n } from "@/i18n";
import { errorMessage } from "@/lib/error";

/**
 * The publish gate: description (SEO), optional custom slug, and the
 * confirm that publishing makes the article fully public and indexable.
 * Unpublishing flips the same dialog into a confirm-only surface.
 */
export function ArticlePublishDialog({
  article,
  open,
  onOpenChange,
  onPublished,
  onUnpublished,
}: {
  article: Article | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublished: (article: Article) => void;
  onUnpublished: (article: Article) => void;
}) {
  const { t } = useI18n();
  const { copy } = useClipboard({
    errorMessage: t("share.copyFailed"),
    successMessage: t("toast.linkCopied"),
  });
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open || !article) return;
    setDescription(article.description ?? "");
    setSlug(article.slug ?? "");
  }, [open, article]);

  if (!article) return null;
  const isPublished = article.status === "published";
  const hasMetadata = Boolean(article.slug || article.description);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!article || pending) return;
    setPending(true);
    try {
      if (isPublished) {
        const { article: updated } = await unpublishArticle(article.id);
        onUnpublished(updated);
        toast.success(t("article.unpublishSuccess"));
        onOpenChange(false);
        return;
      }
      if (description.trim() !== (article.description ?? "")) {
        const { article: draftWithDesc } = await updateArticle(article.id, {
          description: description.trim(),
        });
        // Keep editor and cache in sync even if the follow-up publish request fails.
        onPublished(draftWithDesc);
      }
      const { article: updated } = await publishArticle(
        article.id,
        slug.trim() || undefined,
      );
      onPublished(updated);
      const publicUrl = `${window.location.origin}/article/${updated.slug}`;
      toast.success(t("article.publishSuccess"), {
        action: {
          label: t("share.copyLink"),
          onClick: () => void copy(publicUrl),
        },
      });
      onOpenChange(false);
    } catch (error) {
      toast.error(
        errorMessage(
          error,
          isPublished
            ? t("article.unpublishFailed")
            : t("article.publishFailed"),
        ),
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
          <DialogHeader>
            <DialogTitle>
              {isPublished
                ? t("article.unpublishTitle")
                : t("article.publishTitle")}
            </DialogTitle>
            <DialogDescription>
              {isPublished
                ? t("article.unpublishDescription")
                : t("article.publishDescription")}
            </DialogDescription>
          </DialogHeader>
          {!isPublished && (
            <Collapsible.Root defaultOpen={hasMetadata}>
              <Collapsible.Trigger className="tone-focus group flex w-full items-center justify-between rounded-[var(--tone-radius-md)] border border-tone-border bg-tone-subtle px-3 py-2 text-sm font-medium text-tone-ink-secondary hover:text-tone-ink [@media(pointer:coarse)]:min-h-11">
                {t("article.publishOptions")}
                <ChevronDownIcon className="size-4 motion-safe:transition-transform motion-safe:duration-150 group-aria-expanded:rotate-180" />
              </Collapsible.Trigger>
              <Collapsible.Panel className="flex flex-col gap-[var(--tone-space-4)] pt-3 motion-safe:animate-fade">
                <div className="flex flex-col gap-2">
                  <label
                    className="tone-label text-sm font-medium text-tone-ink"
                    htmlFor="article-publish-slug"
                  >
                    {t("article.slugLabel")}
                  </label>
                  <Input
                    id="article-publish-slug"
                    onChange={(event) => setSlug(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        (event.nativeEvent.isComposing || event.keyCode === 229)
                      ) {
                        event.preventDefault();
                      }
                    }}
                    placeholder={t("article.slugPlaceholder")}
                    value={slug}
                  />
                  <p className="text-sm text-tone-ink-muted">
                    {t("article.slugHint")}
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  <label
                    className="tone-label text-sm font-medium text-tone-ink"
                    htmlFor="article-publish-description"
                  >
                    {t("article.descriptionLabel")}
                  </label>
                  <Textarea
                    id="article-publish-description"
                    onChange={(event) => setDescription(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.nativeEvent.isComposing ||
                        event.keyCode === 229
                      ) {
                        return;
                      }
                      if (
                        (event.metaKey || event.ctrlKey) &&
                        event.key === "Enter"
                      ) {
                        event.preventDefault();
                        void submit();
                      }
                    }}
                    placeholder={t("article.descriptionPlaceholder")}
                    rows={3}
                    value={description}
                  />
                  <p className="text-sm text-tone-ink-muted">
                    {t("article.descriptionHint")}
                  </p>
                </div>
              </Collapsible.Panel>
            </Collapsible.Root>
          )}
          <DialogFooter>
            <Button
              className="[@media(pointer:coarse)]:min-h-11"
              disabled={pending}
              onClick={() => onOpenChange(false)}
              type="button"
              variant="outline"
            >
              {t("common.cancel")}
            </Button>
            <Button
              className="[@media(pointer:coarse)]:min-h-11"
              loading={pending}
              type="submit"
              variant={isPublished ? "destructive" : "default"}
            >
              {isPublished
                ? t("article.unpublishTitle")
                : t("article.publishTitle")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
