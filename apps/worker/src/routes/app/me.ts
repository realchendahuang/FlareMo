import { FLAREMO_API_VERSION } from "@flaremo/contracts/constants";
import {
  canManageVoiceService,
  countOrganizationMembers,
  getMembershipState,
  getSchedulerHeartbeat,
  isInstanceOwner,
  updateFlaremoUserProfile,
  ValidationError,
} from "@flaremo/domain";
import type { Hono } from "hono";
import { z } from "zod";
import { getRequestContext, type HonoBindings } from "../../context";
import { etagMatches, jsonError } from "../../http";
import {
  getAuthUserCached,
  invalidateAuthUserCache,
  invalidateFlaremoUserCache,
} from "../../identity-cache";
import { getBrandingCached } from "../../settings-cache";
import { zValidator } from "../../validated";
import { normalizeGitHubRepository } from "./helpers";

const FLAREMO_RELEASES_URL =
  "https://github.com/realchendahuang/FlareMo/releases";
const FLAREMO_UPDATE_GUIDE_URL =
  "https://github.com/realchendahuang/FlareMo/blob/main/docs/update.md";

const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  avatar_url: z.string().nullable().optional(),
});

// Update checks proxy through the Worker: browsers in mainland China often
// cannot reach api.github.com, and the unauthenticated GitHub API allows only
// 60 requests/hour per IP. The reply is cached at the edge for ten minutes.
const DEFAULT_RELEASE_REPOSITORY = "realchendahuang/FlareMo";
const RELEASE_CACHE_TTL_SECONDS = 600;
const gitHubReleaseSchema = z.object({
  tag_name: z.string(),
  name: z.string().nullable().optional(),
  published_at: z.string().nullable().optional(),
});

export function registerMeRoutes(app: Hono<HonoBindings>) {
  app.get("/me", async (c) => {
    try {
      const { db, user, authUserId, authUser } = await getRequestContext(c);
      // Auth resolution (`getFlaremoUserByAuthUserId`) already joined the
      // default organization, membership row, and member count; only fall back
      // to live queries if a synthetic caller didn't populate them.
      const hasResolvedMembership = user.teamMembershipRole !== undefined;
      const [resolvedAuthUser, fallbackState] = await Promise.all([
        authUser
          ? Promise.resolve(authUser)
          : getAuthUserCached(db, authUserId),
        hasResolvedMembership
          ? Promise.resolve(null)
          : getMembershipState(db, authUserId),
      ]);
      const rawRole = hasResolvedMembership
        ? user.teamMembershipRole
        : (fallbackState?.role ?? null);
      const rawExpiresAt = hasResolvedMembership
        ? (user.teamMembershipExpiresAt ?? null)
        : (fallbackState?.expiresAt ?? null);
      const teamExpired =
        rawRole === "reader" &&
        rawExpiresAt !== null &&
        rawExpiresAt.getTime() <= Date.now();
      const orgId = hasResolvedMembership
        ? (user.teamOrganizationId ?? null)
        : (fallbackState?.organizationId ?? null);
      const orgName = hasResolvedMembership
        ? (user.teamOrganizationName ?? null)
        : (fallbackState?.organizationName ?? null);
      const memberCount =
        orgId && !teamExpired
          ? hasResolvedMembership
            ? (user.teamMemberCount ?? 0)
            : await countOrganizationMembers(db, orgId)
          : 0;
      const avatarUrl = user.avatarUrl ?? resolvedAuthUser?.image ?? null;
      return c.json({
        id: user.id,
        role: user.teamRole,
        is_instance_owner: isInstanceOwner(user),
        can_manage_voice_service: canManageVoiceService(user),
        status: user.status,
        name: user.name,
        email: resolvedAuthUser?.email ?? user.email,
        username: resolvedAuthUser?.username ?? user.id.replace(/^users\//, ""),
        avatar_url: avatarUrl,
        team:
          orgId && orgName && !teamExpired
            ? {
                id: orgId,
                name: orgName,
                member_count: memberCount,
              }
            : null,
        team_expired: teamExpired,
        ...(rawRole === "reader"
          ? {
              reader_expires_at: rawExpiresAt
                ? rawExpiresAt.toISOString()
                : null,
            }
          : {}),
      });
    } catch (error) {
      return jsonError(c, error);
    }
  });

  app.patch("/me", zValidator("json", updateProfileSchema), async (c) => {
    try {
      const { db, user, authUserId } = await getRequestContext(c);
      const input = c.req.valid("json");
      const updatedUser = await updateFlaremoUserProfile(db, user, {
        name: input.name,
        avatarUrl: input.avatar_url,
        authUserId,
      });
      invalidateFlaremoUserCache(db, user.id);
      invalidateAuthUserCache(db, authUserId);
      return c.json({
        ok: true,
        user: {
          id: updatedUser.id,
          name: updatedUser.name,
          avatar_url: updatedUser.avatarUrl,
        },
      });
    } catch (error) {
      return jsonError(c, error);
    }
  });

  app.put("/me/avatar", async (c) => {
    try {
      const { db, user, authUserId } = await getRequestContext(c);
      const contentType = c.req.header("content-type") ?? null;
      const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
      ];
      if (!contentType || !allowedTypes.includes(contentType.toLowerCase())) {
        throw new ValidationError(
          `Avatar must be one of: ${allowedTypes.join(", ")}.`,
        );
      }
      const bytes = await c.req.arrayBuffer();
      if (bytes.byteLength === 0 || bytes.byteLength > 2 * 1024 * 1024) {
        throw new ValidationError("Avatar must be between 1 byte and 2MB.");
      }
      const bareUserId = user.id.replace(/^users\//, "");
      const ext = contentType.includes("webp")
        ? "webp"
        : contentType.includes("png")
          ? "png"
          : contentType.includes("gif")
            ? "gif"
            : "jpg";
      const key = `avatars/users/${bareUserId}.${ext}`;
      await c.env.ATTACHMENTS.put(key, bytes, {
        httpMetadata: { contentType },
      });
      // The reader probes webp → png → jpg → gif in order, so an old-format
      // object would keep winning after a format switch. Drop the siblings
      // once the new object is safely written.
      for (const other of ["webp", "png", "jpg", "gif"] as const) {
        if (other === ext) continue;
        await c.env.ATTACHMENTS.delete(
          `avatars/users/${bareUserId}.${other}`,
        ).catch(() => undefined);
      }
      const avatarUrl = `/api/app/avatar/${encodeURIComponent(bareUserId)}?v=${Date.now()}`;
      await updateFlaremoUserProfile(db, user, {
        avatarUrl,
        authUserId,
      });
      invalidateFlaremoUserCache(db, user.id);
      invalidateAuthUserCache(db, authUserId);
      return c.json({ ok: true, avatar_url: avatarUrl });
    } catch (error) {
      return jsonError(c, error);
    }
  });

  app.delete("/me/avatar", async (c) => {
    try {
      const { db, user, authUserId } = await getRequestContext(c);
      const bareUserId = user.id.replace(/^users\//, "");
      for (const ext of ["webp", "png", "gif", "jpg"]) {
        await c.env.ATTACHMENTS.delete(
          `avatars/users/${bareUserId}.${ext}`,
        ).catch(() => undefined);
      }
      await updateFlaremoUserProfile(db, user, {
        avatarUrl: null,
        authUserId,
      });
      invalidateFlaremoUserCache(db, user.id);
      invalidateAuthUserCache(db, authUserId);
      return c.json({ ok: true, avatar_url: null });
    } catch (error) {
      return jsonError(c, error);
    }
  });

  app.get("/avatar/:userId", async (c) => {
    const userId = c.req.param("userId");
    if (!/^[A-Za-z0-9._-]+$/.test(userId)) {
      return c.json({ error: { message: "Avatar not found" } }, 404);
    }
    const ifNoneMatch = c.req.header("if-none-match");
    const versioned = Boolean(c.req.query("v"));
    for (const ext of ["webp", "png", "jpg", "gif"]) {
      const object = await c.env.ATTACHMENTS.get(
        `avatars/users/${userId}.${ext}`,
      );
      if (object) {
        const headers = new Headers();
        // Read the metadata directly instead of `writeHttpMetadata`: the
        // latter hands the runtime a Headers object that Miniflare's R2 proxy
        // cannot serialize in tests ("Cannot stringify arbitrary non-POJOs").
        const contentType = object.httpMetadata?.contentType;
        if (contentType) headers.set("content-type", contentType);
        headers.set("etag", object.httpEtag);
        headers.set(
          "Cache-Control",
          versioned
            ? "public, max-age=86400, stale-while-revalidate=604800"
            : "public, max-age=3600",
        );
        if (etagMatches(ifNoneMatch, object.httpEtag)) {
          void object.body?.cancel().catch(() => undefined);
          return new Response(null, { status: 304, headers });
        }
        return new Response(object.body, { headers });
      }
    }
    return c.json({ error: { message: "Avatar not found" } }, 404);
  });

  app.get("/health", async (c) => {
    try {
      const { db } = await getRequestContext(c);
      const repository = normalizeGitHubRepository(
        c.env.FLAREMO_DEPLOY_REPOSITORY ?? "",
      );
      const [branding, scheduler] = await Promise.all([
        getBrandingCached(db),
        getSchedulerHeartbeat(db),
      ]);
      return c.json({
        ok: true,
        product: branding.product,
        version: FLAREMO_API_VERSION,
        update_repository: repository,
        update_workflow_url: repository
          ? `https://github.com/${repository}/actions/workflows/flaremo-update.yml`
          : null,
        releases_url: FLAREMO_RELEASES_URL,
        update_guide_url: FLAREMO_UPDATE_GUIDE_URL,
        // Memo vector partition layout (see docs/vector-namespace-design.md).
        team_layout:
          (c.env.FLAREMO_VECTORIZE_TEAM_LAYOUT ?? "team").trim() === "solo"
            ? "solo"
            : "team",
        // Non-secret capability flags the UI needs (e.g. to explain that the
        // forgot-password flow is closed when no email provider is configured).
        email_provider: (c.env.FLAREMO_EMAIL_PROVIDER ?? "none").trim(),
        // Non-secret cron execution summary (null before the first scheduled run).
        scheduler,
      });
    } catch (error) {
      return jsonError(c, error);
    }
  });

  /**
   * Latest stable release, recency-cached at the edge. The web client renders
   * the in-app "System update" entry from this payload instead of calling
   * api.github.com directly.
   */
  app.get("/releases/latest", async (c) => {
    try {
      await getRequestContext(c);
      const repositoryParam = c.req.query("repository");
      const requested = repositoryParam
        ? normalizeGitHubRepository(repositoryParam)
        : (normalizeGitHubRepository(c.env.FLAREMO_DEPLOY_REPOSITORY ?? "") ??
          DEFAULT_RELEASE_REPOSITORY);
      if (!requested) {
        throw new ValidationError("Repository must look like <owner>/<name>.");
      }
      const response = await fetch(
        `https://api.github.com/repos/${requested}/releases/latest`,
        {
          headers: {
            accept: "application/vnd.github+json",
            "user-agent": "FlareMo",
          },
          cf: {
            cacheEverything: true,
            cacheTtl: RELEASE_CACHE_TTL_SECONDS,
          },
        },
      );
      if (!response.ok) {
        return c.json(
          {
            error: {
              message: `GitHub release check failed (${response.status})`,
            },
          },
          502,
        );
      }
      const parsed = gitHubReleaseSchema.safeParse(await response.json());
      if (!parsed.success) {
        return c.json(
          {
            error: { message: "GitHub returned an unexpected release payload" },
          },
          502,
        );
      }
      const version = parsed.data.tag_name.replace(/^v/, "");
      if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
        return c.json(
          {
            error: {
              message: "GitHub returned an invalid FlareMo release version",
            },
          },
          502,
        );
      }
      return c.json(
        {
          version,
          name: parsed.data.name?.trim() || `v${version}`,
          published_at: parsed.data.published_at ?? null,
          url: `https://github.com/${requested}/releases/tag/v${encodeURIComponent(version)}`,
        },
        200,
        { "Cache-Control": "private, max-age=300" },
      );
    } catch (error) {
      return jsonError(c, error);
    }
  });
}
