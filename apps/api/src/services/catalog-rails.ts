import type { Media } from "@reclinarr/shared";
import type { AppContext } from "../context.js";
import { MOVIE_GENRE_RAILS, TV_GENRE_RAILS } from "./catalog-genres.js";
import { enrichDiscoveryRow } from "./media-enrichment.js";

export interface CatalogRail {
  id: string;
  title: string;
  items: Media[];
}

export { MOVIE_GENRE_RAILS, TV_GENRE_RAILS };

export function enrichAndFilterRail(
  ctx: AppContext,
  id: string,
  title: string,
  items: Media[],
  libraryKeys: Set<string>,
): CatalogRail | null {
  if (!items.length) return null;
  const enriched = enrichDiscoveryRow(ctx, items, { libraryKeys });
  if (!enriched.length) return null;
  return { id, title, items: enriched };
}

const TOP10_MAX = 10;
const TOP10_MIN = 5;

function discoveryKey(item: Media): string | null {
  const tmdbId = item.identity.tmdbId;
  const mediaType = item.identity.mediaType;
  if (!tmdbId || (mediaType !== "movie" && mediaType !== "tv")) return null;
  return `${mediaType}:${tmdbId}`;
}

/** Prefer trending order, then fill from popular until Top 10. */
export function takeRankedTop10(primary: Media[], fallback: Media[] = []): Media[] {
  const out: Media[] = [];
  const seen = new Set<string>();
  for (const item of [...primary, ...fallback]) {
    const key = discoveryKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= TOP10_MAX) break;
  }
  return out;
}

/**
 * Netflix-style ranked Home rails — separate Movies and Series Top 10 from
 * Seerr trending (popular as fill when trending is short).
 */
export async function buildTop10Rails(
  ctx: AppContext,
  libraryKeysLoad: Promise<Set<string>>,
): Promise<CatalogRail[]> {
  const [libraryKeys, trendingMovies, trendingSeries, popularMovies, popularSeries] =
    await Promise.all([
      libraryKeysLoad,
      ctx.seerr.discoverTrending({ page: 1, mediaType: "movie" }).catch(() => [] as Media[]),
      ctx.seerr.discoverTrending({ page: 1, mediaType: "tv" }).catch(() => [] as Media[]),
      ctx.seerr.discoverMovies
        ? ctx.seerr.discoverMovies({ page: 1 }).catch(() => [] as Media[])
        : Promise.resolve([] as Media[]),
      ctx.seerr.discoverTv
        ? ctx.seerr.discoverTv({ page: 1 }).catch(() => [] as Media[])
        : Promise.resolve([] as Media[]),
    ]);

  const specs: Array<{ id: string; title: string; items: Media[] }> = [
    {
      id: "top10-movies",
      title: "Top 10 Movies Today",
      items: takeRankedTop10(trendingMovies, popularMovies),
    },
    {
      id: "top10-series",
      title: "Top 10 Series Today",
      items: takeRankedTop10(trendingSeries, popularSeries),
    },
  ];

  return specs
    .map((spec) =>
      enrichAndFilterRail(ctx, spec.id, spec.title, spec.items.slice(0, TOP10_MAX), libraryKeys),
    )
    .filter((r): r is CatalogRail => r != null && r.items.length >= TOP10_MIN)
    .map((r) => ({ ...r, items: r.items.slice(0, TOP10_MAX) }));
}

/** Discovery rails for Home (after personal rows). */
export async function buildHomeDiscoveryRails(
  ctx: AppContext,
  libraryKeysLoad: Promise<Set<string>>,
): Promise<CatalogRail[]> {
  const [libraryKeys, trending, popularMovies, popularSeries, upcomingMovies, upcomingSeries] =
    await Promise.all([
      libraryKeysLoad,
      ctx.seerr.discoverTrending({ page: 1 }).catch(() => [] as Media[]),
      ctx.seerr.discoverMovies
        ? ctx.seerr.discoverMovies({ page: 1 }).catch(() => [] as Media[])
        : Promise.resolve([] as Media[]),
      ctx.seerr.discoverTv
        ? ctx.seerr.discoverTv({ page: 1 }).catch(() => [] as Media[])
        : Promise.resolve([] as Media[]),
      ctx.seerr.discoverUpcomingMovies
        ? ctx.seerr.discoverUpcomingMovies({ page: 1 }).catch(() => [] as Media[])
        : Promise.resolve([] as Media[]),
      ctx.seerr.discoverUpcomingTv
        ? ctx.seerr.discoverUpcomingTv({ page: 1 }).catch(() => [] as Media[])
        : Promise.resolve([] as Media[]),
    ]);

  const upcomingSeen = new Set<string>();
  const upcoming: Media[] = [];
  for (const item of [...upcomingMovies, ...upcomingSeries]) {
    const tmdbId = item.identity.tmdbId;
    const type = item.identity.mediaType;
    if (tmdbId == null || (type !== "movie" && type !== "tv")) continue;
    const key = `${type}:${tmdbId}`;
    if (upcomingSeen.has(key)) continue;
    upcomingSeen.add(key);
    upcoming.push(item);
  }

  return [
    enrichAndFilterRail(ctx, "trending", "Trending", trending, libraryKeys),
    enrichAndFilterRail(ctx, "coming-soon", "Coming Soon", upcoming, libraryKeys),
    enrichAndFilterRail(ctx, "popular-movies", "Popular Movies", popularMovies, libraryKeys),
    enrichAndFilterRail(ctx, "popular-series", "Popular Series", popularSeries, libraryKeys),
  ].filter((r): r is CatalogRail => r != null);
}

/** Discovery rails for Movies / Series pages (library is attached by the route). */
export async function buildCatalogDiscoveryRails(
  ctx: AppContext,
  mediaType: "movie" | "tv",
  libraryKeys: Set<string>,
): Promise<CatalogRail[]> {
  const genres = mediaType === "movie" ? MOVIE_GENRE_RAILS : TV_GENRE_RAILS;

  const trendingPromise = ctx.seerr
    .discoverTrending({ page: 1, mediaType })
    .catch(() => [] as Media[]);
  const popularPromise =
    mediaType === "movie"
      ? ctx.seerr.discoverMovies
        ? ctx.seerr.discoverMovies({ page: 1 }).catch(() => [] as Media[])
        : Promise.resolve([] as Media[])
      : ctx.seerr.discoverTv
        ? ctx.seerr.discoverTv({ page: 1 }).catch(() => [] as Media[])
        : Promise.resolve([] as Media[]);

  const genrePromises = genres.map((g) => {
    if (mediaType === "movie" && ctx.seerr.discoverMovies) {
      return ctx.seerr.discoverMovies({ page: 1, genreId: g.genreId }).catch(() => [] as Media[]);
    }
    if (mediaType === "tv" && ctx.seerr.discoverTv) {
      return ctx.seerr.discoverTv({ page: 1, genreId: g.genreId }).catch(() => [] as Media[]);
    }
    return Promise.resolve([] as Media[]);
  });

  const [trending, popular, ...genreResults] = await Promise.all([
    trendingPromise,
    popularPromise,
    ...genrePromises,
  ]);

  const rails: Array<CatalogRail | null> = [
    enrichAndFilterRail(ctx, "trending", "Trending", trending, libraryKeys),
    enrichAndFilterRail(ctx, "popular", "Popular", popular, libraryKeys),
    ...genres.map((g, i) =>
      enrichAndFilterRail(ctx, g.id, g.title, genreResults[i] ?? [], libraryKeys),
    ),
  ];

  return rails.filter((r): r is CatalogRail => r != null);
}
