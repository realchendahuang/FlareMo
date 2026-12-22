import { getPublicArticleAttachment } from "@flaremo/domain/articles";
import { getAttachmentById } from "@flaremo/domain/attachments";
import { getPublicShareByToken } from "@flaremo/domain/shares";
import { attachmentToDto, memoToDto, shareToDto } from "@flaremo/memos";
import { Hono } from "hono";
import { attachmentObjectResponse } from "../attachment-http";
import { getFlareMoDb, type HonoBindings } from "../context";
import { etagMatches, jsonError, weakEtagFromParts } from "../http";

export const publicApi = new Hono<HonoBindings>();

const PUBLIC_SHARE_CACHE_CONTROL =
  "public, max-age=60, stale-while-revalidate=300";

publicApi.get("/shares/:token", async (c) => {
  try {
    const db = getFlareMoDb(c.env);
    const share = await getPublicShareByToken(db, c.req.param("token"));
    const etag = weakEtagFromParts([
      "public-share-v1",
      share.share.token,
      share.share.updatedAt,
      share.memo.id,
      share.memo.updatedAt,
      share.user.name,
      ...share.attachments.map((a) => `${a.id}:${a.updatedAt}`),
    ]);
    const headers = {
      "cache-control": PUBLIC_SHARE_CACHE_CONTROL,
      etag,
    };
    if (etagMatches(c.req.header("if-none-match"), etag)) {
      return new Response(null, { status: 304, headers });
    }
    const shareDto = shareToDto(share.share);
    return c.json(
      {
        share: {
          name: shareDto.name,
          id: shareDto.id,
          memo: shareDto.memo,
          expires_at: shareDto.expires_at,
          create_time: shareDto.create_time,
        },
        memo: memoToDto(share.memo, share.user, share.user.name),
        attachments: share.attachments.map((attachment) => {
          const blobUrl = `/api/public/shares/${share.share.token}/attachments/${attachment.id.replace(/^attachments\//, "")}/blob`;
          return {
            ...attachmentToDto(attachment),
            download_url: blobUrl,
            preview_url: `${blobUrl}?preview=1`,
            ...(attachment.payload?.thumbnail === true
              ? { thumbnail_url: `${blobUrl}?preview=1&thumbnail=true` }
              : {}),
          };
        }),
      },
      200,
      headers,
    );
  } catch (error) {
    return jsonError(c, error);
  }
});

publicApi.get("/shares/:token/attachments/:id/blob", async (c) => {
  try {
    const db = getFlareMoDb(c.env);
    const share = await getPublicShareByToken(db, c.req.param("token"));
    const attachment = await getAttachmentById(
      db,
      share.user,
      c.req.param("id"),
    );
    if (attachment.memoId !== share.memo.id) {
      return c.json({ error: { message: "Attachment not found" } }, 404);
    }

    const response = await attachmentObjectResponse({
      attachment,
      bucket: c.env.ATTACHMENTS,
      cacheControl: "public, max-age=3600",
      inlineRequested:
        c.req.query("preview") === "1" || c.req.query("thumbnail") === "true",
      thumbnailRequested: c.req.query("thumbnail") === "true",
      request: c.req.raw,
    });
    if (!response) {
      return c.json({ error: { message: "Attachment object not found" } }, 404);
    }
    return response;
  } catch (error) {
    return jsonError(c, error);
  }
});

// Article public blob: binding to the *published* article is the access
// check (mirrors the share-token contract; anonymous + cacheable).
publicApi.get("/articles/:slug/attachments/:id/blob", async (c) => {
  try {
    const db = getFlareMoDb(c.env);
    const { attachment } = await getPublicArticleAttachment(
      db,
      c.req.param("slug"),
      c.req.param("id"),
    );
    const response = await attachmentObjectResponse({
      attachment,
      bucket: c.env.ATTACHMENTS,
      cacheControl: "public, max-age=3600",
      inlineRequested:
        c.req.query("preview") === "1" || c.req.query("thumbnail") === "true",
      thumbnailRequested: c.req.query("thumbnail") === "true",
      request: c.req.raw,
    });
    if (!response) {
      return c.json({ error: { message: "Attachment object not found" } }, 404);
    }
    return response;
  } catch (error) {
    return jsonError(c, error);
  }
});
