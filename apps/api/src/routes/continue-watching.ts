import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { MediaIdentitySchema, type Media } from "@reclinarr/shared";
import type { AppContext } from "../context.js";
import { requireAuth } from "../plugins/auth.js";

const removeBodySchema = MediaIdentitySchema.extend({
  title: z.string().optional(),
  posterUrl: z.string().optional(),
}).refine(
  (body) => Boolean(body.jellyfinItemId || body.tmdbId || body.jellyfinSeriesId),
  { message: "jellyfinItemId, jellyfinSeriesId, or tmdbId is required" },
);

export async function registerContinueWatchingRoutes(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  app.post("/api/continue-watching/remove", async (req) => {
    const { session, userContext } = await requireAuth(req);
    const body = removeBodySchema.parse(req.body);
    const media: Media = {
      identity: {
        mediaType: body.mediaType,
        ...(body.jellyfinItemId ? { jellyfinItemId: body.jellyfinItemId } : {}),
        ...(body.jellyfinSeriesId ? { jellyfinSeriesId: body.jellyfinSeriesId } : {}),
        ...(body.tmdbId != null ? { tmdbId: body.tmdbId } : {}),
        ...(body.tvdbId != null ? { tvdbId: body.tvdbId } : {}),
        ...(body.seasonNumber != null ? { seasonNumber: body.seasonNumber } : {}),
        ...(body.episodeNumber != null ? { episodeNumber: body.episodeNumber } : {}),
      },
      metadata: {
        title: body.title?.trim() || "Untitled",
        ...(body.posterUrl ? { posterUrl: body.posterUrl } : {}),
      },
      availability: [],
      preferredAction: "NONE",
    };

    const result = ctx.continueWatchingHide.hide(session.jellyfinUserId, media);

    // Best-effort Jellyfin hide — denylist remains source of truth for Reclinarr CW.
    const jellyfinItemId = body.jellyfinItemId;
    if (jellyfinItemId) {
      void Promise.resolve()
        .then(() => ctx.jellyfin.hideFromContinueWatching(userContext, jellyfinItemId))
        .catch((err) => {
          req.log.debug({ err }, "jellyfin hide-from-continue failed");
        });
    }

    return { ok: true as const, hidden: true as const, items: result.items };
  });
}
