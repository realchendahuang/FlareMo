import { extractReferencedAttachmentIds } from "@flaremo/contracts/attachment-refs";
import type { Context } from "hono";
import type { HonoBindings } from "../context";
import { attachmentImageDimensions, escapeHtml } from "./markdown-render";
import {
  PAPER_THEME_COLOR,
  PAPER_UNAVAILABLE_STYLES,
} from "./paper-page-styles";

export type PublicPageAttachment = {
  id: string;
  filename: string;
  contentType: string | null;
  size: number;
  payload: Record<string, unknown> | null;
};

export function publicOrigin(
  env: Context<HonoBindings>["env"],
  request: Request,
): string {
  const configured = env.FLAREMO_PUBLIC_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return new URL(request.url).origin;
}

export function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function metaTag(
  attr: string,
  attrValue: string,
  content: string,
): string {
  return `<meta ${attr}="${escapeHtml(attrValue)}" content="${escapeHtml(content)}" />`;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function buildImageDimensionsMap(
  attachments: readonly PublicPageAttachment[],
): Map<string, { width: number; height: number }> {
  const map = new Map<string, { width: number; height: number }>();
  for (const attachment of attachments) {
    const dimensions = attachmentImageDimensions(attachment.payload);
    if (dimensions) {
      map.set(attachment.id.replace(/^attachments\//, ""), dimensions);
    }
  }
  return map;
}

export function renderUnreferencedAttachments<T extends PublicPageAttachment>(
  attachments: readonly T[],
  content: string,
  blobUrlFor: (attachment: T) => string,
): string {
  const referenced = extractReferencedAttachmentIds(content);
  const rest = attachments.filter(
    (attachment) =>
      !referenced.has(attachment.id.replace(/^attachments\//, "")),
  );
  if (rest.length === 0) return "";
  const items = rest.map((attachment) => {
    const url = blobUrlFor(attachment);
    const escapedName = escapeHtml(attachment.filename);
    if (attachment.contentType?.startsWith("image/")) {
      const dimensions = attachmentImageDimensions(attachment.payload);
      const sizeAttributes = dimensions
        ? ` width="${dimensions.width}" height="${dimensions.height}"`
        : ' loading="lazy" decoding="async"';
      return `<figure class="gallery-item"><img src="${escapeHtml(url)}?preview=1" alt="${escapedName}"${sizeAttributes} /><figcaption>${escapedName}</figcaption></figure>`;
    }
    if (attachment.contentType?.startsWith("audio/")) {
      return `<audio controls preload="none" src="${escapeHtml(url)}"></audio>`;
    }
    return `<p><a href="${escapeHtml(url)}" download>${escapedName}</a><span class="muted"> ${formatBytes(attachment.size)}</span></p>`;
  });
  return `<hr />${items.join("\n")}`;
}

export function renderUnavailableDocument(input: {
  product: string;
  origin: string;
  message: string;
}): string {
  const safeOrigin = escapeHtml(input.origin);
  const safeProduct = escapeHtml(input.product);
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <meta name="theme-color" content="${PAPER_THEME_COLOR.light}" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="${PAPER_THEME_COLOR.dark}" media="(prefers-color-scheme: dark)" />
    <title>${safeProduct}</title>
    <meta name="robots" content="noindex, nofollow" />
    <style>${PAPER_UNAVAILABLE_STYLES}</style>
  </head>
  <body class="tone-app">
    <div class="note">
      <span class="seal" aria-hidden="true"></span>
      <p>${escapeHtml(input.message)}</p>
      <p class="ui"><a href="${safeOrigin}/">回到 ${safeProduct}</a></p>
    </div>
  </body>
</html>`;
}
