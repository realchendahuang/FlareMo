import { thumbnailKeyFor } from "@flaremo/contracts/constants";
import type { AttachmentRow } from "@flaremo/db";
import { etagMatches } from "./http";

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
// The client renders a 640px WebP preview (tens of KB); 1 MiB is a generous
// ceiling that still bounds what a crafted request can add to storage.
export const MAX_THUMBNAIL_BYTES = 1 * 1024 * 1024;
export const MAX_INLINE_EXPORT_BYTES = 32 * 1024 * 1024;

const INLINE_CONTENT_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/aac",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "application/pdf",
  "text/plain",
]);

export async function attachmentObjectResponse(input: {
  attachment: AttachmentRow;
  bucket: R2Bucket;
  cacheControl: string;
  inlineRequested: boolean;
  /** Serve the derived card preview when one exists. */
  thumbnailRequested?: boolean;
  request: Request;
}) {
  const range = input.request.headers.get("range");
  const r2Range = range ? parseRangeHeader(range) : undefined;

  // A thumbnail request serves the derived preview object when one exists and
  // silently falls back to the original otherwise, so a client that always
  // asks for `?thumbnail=true` keeps working for every attachment uploaded
  // before previews existed. When the D1 metadata explicitly records no
  // thumbnail (`thumbnailSize === 0` and `payload.thumbnail !== true`), skip
  // the guaranteed-miss R2 GET. Ranges are not negotiable against the preview:
  // it is a small complete image, and video/audio scrub paths never take this
  // branch.
  const definitelyNoThumbnail =
    input.attachment.thumbnailSize === 0 &&
    input.attachment.payload?.thumbnail !== true;
  const wantsThumbnail =
    input.thumbnailRequested === true && !definitelyNoThumbnail;
  if (wantsThumbnail && !r2Range) {
    const preview = await input.bucket.get(
      thumbnailKeyFor(input.attachment.r2Key),
    );
    if (preview) {
      const headers = new Headers({
        "content-type": preview.httpMetadata?.contentType ?? "image/webp",
        etag: preview.httpEtag,
        "cache-control": input.cacheControl,
        // Immutable-by-derivation: the preview is written once with the
        // original and never rewritten.
        "content-disposition": contentDisposition(
          input.attachment.filename,
          "inline",
        ),
      });
      if (
        etagMatches(
          input.request.headers.get("if-none-match"),
          preview.httpEtag,
        )
      ) {
        cancelStreamBody(preview.body);
        return new Response(null, { status: 304, headers });
      }
      headers.set("content-length", String(preview.size));
      return new Response(preview.body, { headers });
    }
  }

  const ifNoneMatch = input.request.headers.get("if-none-match");
  if (!wantsThumbnail && !r2Range && ifNoneMatch && input.attachment.etag) {
    const knownEtag = /^(?:W\/)?"/.test(input.attachment.etag)
      ? input.attachment.etag
      : `"${input.attachment.etag}"`;
    if (etagMatches(ifNoneMatch, knownEtag)) {
      const headers = new Headers();
      headers.set(
        "content-type",
        input.attachment.contentType ?? "application/octet-stream",
      );
      headers.set("etag", knownEtag);
      headers.set("accept-ranges", "bytes");
      headers.set("cache-control", input.cacheControl);
      headers.set(
        "content-disposition",
        contentDisposition(
          input.attachment.filename,
          input.inlineRequested && isInlineSafe(input.attachment.contentType)
            ? "inline"
            : "attachment",
        ),
      );
      return new Response(null, { status: 304, headers });
    }
  }

  const object = await input.bucket.get(
    input.attachment.r2Key,
    r2Range ? { range: r2Range } : undefined,
  );
  if (!object) return undefined;

  const headers = new Headers();
  headers.set(
    "content-type",
    input.attachment.contentType ?? "application/octet-stream",
  );
  headers.set("etag", object.httpEtag);
  headers.set("accept-ranges", "bytes");
  headers.set("cache-control", input.cacheControl);
  headers.set(
    "content-disposition",
    contentDisposition(
      input.attachment.filename,
      input.inlineRequested && isInlineSafe(input.attachment.contentType)
        ? "inline"
        : "attachment",
    ),
  );

  if (etagMatches(ifNoneMatch, object.httpEtag)) {
    cancelStreamBody(object.body);
    return new Response(null, { status: 304, headers });
  }

  // The served range is computed from our own header parse, not R2's
  // `object.range` echo: the runtime echo carries a spurious `suffix` key (set
  // to undefined) even for offset/length ranges, which made the resolver
  // produce `Content-Range: bytes NaN-NaN/size` and broke all media playback.
  const served =
    range && r2Range ? resolveObjectRange(r2Range, object.size) : undefined;
  if (served && served.length > 0) {
    const { offset, length } = served;
    headers.set(
      "content-range",
      `bytes ${offset}-${offset + length - 1}/${object.size}`,
    );
    headers.set("content-length", String(length));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set("content-length", String(object.size));
  return new Response(object.body, { headers });
}

function cancelStreamBody(body: unknown): void {
  if (body && typeof (body as ReadableStream).cancel === "function") {
    void (body as ReadableStream).cancel().catch(() => undefined);
  }
}

function parseRangeHeader(value: string): R2Range | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match) return undefined;
  const start = match[1] ? Number(match[1]) : undefined;
  const end = match[2] ? Number(match[2]) : undefined;
  if (start === undefined) {
    return end && end > 0 ? { suffix: end } : undefined;
  }
  if (end === undefined) return { offset: start };
  if (end < start) return undefined;
  return { offset: start, length: end - start + 1 };
}

/**
 * Resolves one of our own parsed ranges (see parseRangeHeader) against the
 * object size, clamping an over-long end the way R2 would.
 */
function resolveObjectRange(range: R2Range, objectSize: number) {
  if ("suffix" in range) {
    const length = Math.min(range.suffix, objectSize);
    return { offset: objectSize - length, length };
  }

  const offset = range.offset ?? 0;
  return {
    offset,
    length: Math.min(range.length ?? objectSize - offset, objectSize - offset),
  };
}

export function createAttachmentObjectKey(
  userId: string,
  filename: string,
  namespace = "attachments",
) {
  const safeFilename =
    filename.replaceAll(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "attachment";
  return `${namespace}/${userId}/${crypto.randomUUID()}/${safeFilename}`;
}

function isInlineSafe(contentType: string | null) {
  if (!contentType) return false;
  return INLINE_CONTENT_TYPES.has(contentType.toLowerCase());
}

function contentDisposition(
  filename: string,
  disposition: "attachment" | "inline",
) {
  const safeFilename = Array.from(filename.replaceAll(/["\\]/g, "_"))
    .map((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127 ? "_" : character;
    })
    .join("");
  return `${disposition}; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
