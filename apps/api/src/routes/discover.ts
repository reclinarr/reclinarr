import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Media } from "@reclinarr/shared";
import type { UserContext } from "@reclinarr/providers";
import type { AppContext } from "../context.js";
import { isDemoSession, requireAuth } from "../plugins/auth.js";
import { libraryKeysFor } from "../services/library-membership.js";
import { applyTmdbArtwork, enrichDiscoveryRow } from "../services/media-enrichment.js";

/** Demo accounts search the Jellyfin library instead of Seerr's TMDb catalogue. */
async function searchLibrary(ctx: AppContext, userContext: UserContext, q: string): Promise<Media[]> {
  const listLibrary = ctx.jellyfin.listLibrary?.bind(ctx.jellyfin);
  if (!listLibrary) return [];
  const results = await Promise.all(
    (["movie", "tv"] as const).map((mediaType) =>
      listLibrary(userContext, { mediaType, search: q, limit: 24 }),
    ),
  );
  return applyTmdbArtwork(ctx, results.flatMap((r) => r.items), userContext);
}

/** Resolve a discovery list and overlay what the user can already play. */
async function enrichForUser(
  ctx: AppContext,
  userContext: UserContext,
  list: Promise<Media[]>,
): Promise<Media[]> {
  const [items, libraryKeys] = await Promise.all([list, libraryKeysFor(ctx, userContext)]);
  return enrichDiscoveryRow(ctx, items, { libraryKeys });
}

export async function registerDiscoverRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get("/api/discover/trending", async (req) => {
    const { session, userContext } = await requireAuth(req);
    if (isDemoSession(ctx, session)) return { items: [] as Media[] };
    const query = z
      .object({
        page: z.coerce.number().int().positive().optional(),
        mediaType: z.enum(["movie", "tv"]).optional(),
      })
      .parse(req.query);

    const list = ctx.seerr.discoverTrending(query);
    return { items: await enrichForUser(ctx, userContext, list) };
  });

  app.get("/api/discover/movies", async (req) => {
    const { session, userContext } = await requireAuth(req);
    if (isDemoSession(ctx, session)) return { items: [] as Media[] };
    const query = z
      .object({
        page: z.coerce.number().int().positive().optional(),
        genreId: z.coerce.number().int().positive().optional(),
      })
      .parse(req.query);

    const list = ctx.seerr.discoverMovies
      ? ctx.seerr.discoverMovies(query)
      : ctx.seerr.discoverTrending({ ...query, mediaType: "movie" });
    return { items: await enrichForUser(ctx, userContext, list) };
  });

  app.get("/api/discover/tv", async (req) => {
    const { session, userContext } = await requireAuth(req);
    if (isDemoSession(ctx, session)) return { items: [] as Media[] };
    const query = z
      .object({
        page: z.coerce.number().int().positive().optional(),
        genreId: z.coerce.number().int().positive().optional(),
      })
      .parse(req.query);

    const list = ctx.seerr.discoverTv
      ? ctx.seerr.discoverTv(query)
      : ctx.seerr.discoverTrending({ ...query, mediaType: "tv" });
    return { items: await enrichForUser(ctx, userContext, list) };
  });

  /** Coming Soon — Seerr upcoming movies + series (merged, movies first). */
  app.get("/api/discover/upcoming", async (req) => {
    const { session, userContext } = await requireAuth(req);
    if (isDemoSession(ctx, session)) return { items: [] as Media[] };
    const query = z
      .object({
        page: z.coerce.number().int().positive().optional(),
      })
      .parse(req.query);
    const page = query.page ?? 1;
    const discovery = ctx.seerr;
    const list = Promise.all([
      discovery.discoverUpcomingMovies
        ? discovery.discoverUpcomingMovies({ page }).catch(() => [] as Media[])
        : Promise.resolve([] as Media[]),
      discovery.discoverUpcomingTv
        ? discovery.discoverUpcomingTv({ page }).catch(() => [] as Media[])
        : Promise.resolve([] as Media[]),
    ]).then(([movies, series]) => {
      const seen = new Set<string>();
      const merged: Media[] = [];
      for (const item of [...movies, ...series]) {
        const tmdbId = item.identity.tmdbId;
        const type = item.identity.mediaType;
        if (tmdbId == null || (type !== "movie" && type !== "tv")) continue;
        const key = `${type}:${tmdbId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
      }
      return merged;
    });
    return { items: await enrichForUser(ctx, userContext, list) };
  });

  app.get("/api/search", async (req) => {
    const { session, userContext } = await requireAuth(req);
    const query = z
      .object({
        q: z.string().min(1),
        page: z.coerce.number().int().positive().optional(),
      })
      .parse(req.query);

    if (isDemoSession(ctx, session)) {
      const items = (query.page ?? 1) > 1 ? [] : await searchLibrary(ctx, userContext, query.q);
      return { items, query: query.q };
    }

    const list = ctx.seerr.search(query.q, { page: query.page });
    return { items: await enrichForUser(ctx, userContext, list), query: query.q };
  });
}
