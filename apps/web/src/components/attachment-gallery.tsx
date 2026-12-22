import { CircleAlertIcon, DownloadIcon, FileIcon } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import type { Attachment } from "@/api";
import type { LightboxImage } from "@/components/image-lightbox";
import { LazyErrorBoundary } from "@/components/lazy-error-boundary";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { attachmentImageDimensions } from "@/lib/attachment-refs";
import { cn, formatBytes } from "@/lib/utils";

const LazyImageLightbox = lazy(() =>
  import("@/components/image-lightbox").then((module) => ({
    default: module.ImageLightbox,
  })),
);

function toLightboxImage(attachment: Attachment): LightboxImage {
  return {
    src: attachment.preview_url,
    alt: attachment.filename,
    downloadUrl: attachment.download_url,
    filename: attachment.filename,
  };
}

function GalleryItem({ attachment }: { attachment: Attachment }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const isAudio = attachment.content_type?.startsWith("audio/");
  return (
    <div
      className="overflow-hidden rounded-[var(--tone-radius-lg)] bg-tone-subtle transition-colors duration-200 hover:bg-tone-hover"
      key={attachment.name}
    >
      {isAudio &&
        (failed ? (
          <p className="flex items-center gap-2 bg-tone-subtle px-3 py-3 text-sm text-tone-ink-muted">
            <CircleAlertIcon className="size-4 shrink-0" />
            {t("reading.audioUnavailable")}
          </p>
        ) : (
          <audio className="w-full px-3 pt-3" controls preload="metadata">
            <source
              src={attachment.preview_url}
              onError={() => setFailed(true)}
              type={attachment.content_type ?? undefined}
            />
          </audio>
        ))}
      <a
        className="tone-focus flex items-center gap-2 rounded-[var(--tone-radius-md)] px-3 py-2 text-sm text-tone-ink-muted transition-colors hover:text-tone-ink focus-visible:text-tone-ink"
        href={attachment.download_url}
      >
        {isAudio ? (
          <DownloadIcon className="size-4 shrink-0" />
        ) : (
          <FileIcon className="size-4 shrink-0" />
        )}
        <span className="min-w-0 flex-1 truncate">{attachment.filename}</span>
        <span className="shrink-0 text-xs tone-tabular">
          {formatBytes(attachment.size)}
        </span>
      </a>
    </div>
  );
}

/**
 * One image tile. A lone image keeps its own shape (capped in height); two or
 * more become square tiles, cropped to fill, so a note with several photos
 * reads as one compact grid instead of a tall stack.
 */
function ImageTile({
  attachment,
  tiled,
  onOpen,
}: {
  attachment: Attachment;
  tiled: boolean;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const dimensions = attachmentImageDimensions(attachment);
  if (failed) {
    return (
      <p
        aria-label={tiled ? t("attachment.unavailable") : undefined}
        className={cn(
          "flex items-center gap-2 rounded-[var(--tone-radius-md)] bg-tone-subtle px-3 py-4 text-sm text-tone-ink-muted",
          tiled && "aspect-square justify-center px-2 text-center",
        )}
        role={tiled ? "img" : undefined}
        title={tiled ? t("attachment.unavailable") : undefined}
      >
        <CircleAlertIcon className="size-4 shrink-0" />
        {!tiled && t("attachment.unavailable")}
      </p>
    );
  }
  return (
    <Button
      aria-label={attachment.filename}
      className={cn(
        "block h-auto cursor-zoom-in overflow-hidden rounded-[var(--tone-radius-md)] bg-tone-subtle p-0 hover:bg-tone-subtle",
        tiled ? "aspect-square w-full" : "w-fit max-w-full",
      )}
      type="button"
      variant="ghost"
      onClick={onOpen}
    >
      <img
        alt={attachment.filename}
        className={cn(
          "motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out-expo motion-safe:hover:scale-[1.015]",
          tiled
            ? "size-full object-cover"
            : "h-auto max-h-[28rem] w-auto max-w-full object-contain",
        )}
        decoding="async"
        height={dimensions?.height}
        loading="lazy"
        onError={() => setFailed(true)}
        src={attachment.thumbnail_url ?? attachment.preview_url}
        style={
          !tiled && dimensions
            ? { aspectRatio: `${dimensions.width} / ${dimensions.height}` }
            : undefined
        }
        width={dimensions?.width}
      />
    </Button>
  );
}

/**
 * A memo's attachments: images as a grid (up to three across, two across for
 * two or four so the grid stays square), then audio and files as rows.
 */
export function AttachmentGallery({
  attachments,
}: {
  attachments: Attachment[];
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  if (attachments.length === 0) return null;
  const images = attachments.filter((item) =>
    item.content_type?.startsWith("image/"),
  );
  const others = attachments.filter(
    (item) => !item.content_type?.startsWith("image/"),
  );
  const tiled = images.length > 1;
  const twoAcross = images.length === 2 || images.length === 4;
  return (
    <div className="flex flex-col gap-2">
      {images.length > 0 && (
        <div
          className={cn(
            tiled && "grid gap-1.5",
            tiled &&
              (twoAcross ? "max-w-sm grid-cols-2" : "max-w-md grid-cols-3"),
          )}
        >
          {images.map((attachment, index) => (
            <ImageTile
              attachment={attachment}
              key={attachment.name}
              tiled={tiled}
              onOpen={() => setOpenIndex(index)}
            />
          ))}
        </div>
      )}
      {images.length > 0 && openIndex !== null && (
        <LazyErrorBoundary key={openIndex}>
          <Suspense fallback={null}>
            <LazyImageLightbox
              images={images.map(toLightboxImage)}
              index={Math.min(openIndex, images.length - 1)}
              open={true}
              onIndexChange={setOpenIndex}
              onOpenChange={(open) => {
                if (!open) setOpenIndex(null);
              }}
            />
          </Suspense>
        </LazyErrorBoundary>
      )}
      {others.map((attachment) => (
        <GalleryItem attachment={attachment} key={attachment.name} />
      ))}
    </div>
  );
}
