import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { MediaIdentitySchema } from "@reclinarr/shared";
import { invalidateSeerrTitle } from "../cache.js";
import type { AppContext } from "../context.js";
import { requireFullAccess } from "../plugins/auth.js";
import { resolveMediaByTmdb } from "../services/media-enrichment.js";
import { enrichRequestSummaries } from "../services/request-enrichment.js";

/** Requests run as the user's own Seerr account, so its permissions, quotas and 4K rights apply. */
async function linkedSeerrUser(ctx: AppContext, jellyfinUserId: string): Promise<number> {
  const seerrUser = await ctx.seerr.seerrUserIdForJellyfin(jellyfinUserId);
  if (seerrUser === null) {
    throw Object.assign(
      new Error("Your account isn't set up in Seerr yet. Ask the server owner to import it in Seerr."),
      { statusCode: 403 },
    );
  }
  return seerrUser;
}

export async function registerRequestRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get("/api/requests", async (req) => {
    const { session, userContext } = await requireFullAccess(ctx, req);
    const query = z
      .object({
        take: z.coerce.number().int().positive().max(100).optional(),
        skip: z.coerce.number().int().nonnegative().optional(),
        filter: z.string().optional(),
        mediaType: z.enum(["movie", "tv", "all"]).optional(),
      })
      .parse(req.query);

    if (!ctx.seerr.listRequests) {
      return { items: [], total: 0 };
    }

    const listed = await ctx.seerr.listRequests({
      asUser: await linkedSeerrUser(ctx, session.jellyfinUserId),
      take: query.take ?? 25,
      skip: query.skip ?? 0,
      filter: query.filter,
      mediaType: query.mediaType,
    });
    const items = await enrichRequestSummaries(ctx, userContext, listed.items);
    return { items, total: listed.total };
  });

  app.post("/api/request", async (req) => {
    const { userContext, session } = await requireFullAccess(ctx, req);
    const body = z
      .object({
        identity: MediaIdentitySchema,
        seasons: z.union([z.array(z.number().int().positive()), z.literal("all")]).optional(),
        is4k: z.boolean().optional(),
      })
      .parse(req.body);

    const { identity } = body;
    if (
      typeof identity.tmdbId !== "number" ||
      (identity.mediaType !== "movie" && identity.mediaType !== "tv")
    ) {
      const err = new Error("Request requires tmdbId and movie/tv mediaType") as Error & {
        statusCode: number;
      };
      err.statusCode = 400;
      throw err;
    }

    const asUser = await linkedSeerrUser(ctx, session.jellyfinUserId);
    try {
      await ctx.seerr.requestMedia(identity, { asUser, seasons: body.seasons, is4k: body.is4k });
    } finally {
      // Also on failure: Seerr rejecting a duplicate request means our cached state is outdated.
      invalidateSeerrTitle(ctx.cache, identity.tmdbId);
    }

    const resolved = await resolveMediaByTmdb(
      ctx,
      userContext,
      identity.mediaType,
      identity.tmdbId,
    );
    return { ok: true as const, media: resolved?.media ?? null };
  });
}
