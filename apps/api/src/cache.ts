import type { MediaRequestSummary } from "@reclinarr/providers";
import type { Media } from "@reclinarr/shared";

export interface CacheStore {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T, ttlMs: number): void;
  delete(key: string): void;
}

interface Entry {
  value: unknown;
  expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 500;

/** In-memory TTL cache with a size cap and in-flight de-duplication. */
export class MemoryCache implements CacheStore {
  private readonly store = new Map<string, Entry>();
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(private readonly maxEntries = DEFAULT_MAX_ENTRIES) {}

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    this.store.delete(key);
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
    if (this.store.size > this.maxEntries) this.purgeExpired();
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  /** Also detaches a load already running for the key, so its older result is never stored. */
  delete(key: string): void {
    this.store.delete(key);
    this.inflight.delete(key);
  }

  *entries(): IterableIterator<[string, unknown]> {
    for (const [key, entry] of this.store) yield [key, entry.value];
  }

  /** Deletes matching entries. Loads still running are offered with an `undefined` value. */
  deleteWhere(match: (key: string, value: unknown) => boolean): void {
    for (const [key, entry] of this.store) if (match(key, entry.value)) this.store.delete(key);
    for (const key of this.inflight.keys()) if (match(key, undefined)) this.inflight.delete(key);
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }

  purgeExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.store) {
      if (now > entry.expiresAt) this.store.delete(key);
    }
  }

  /** Concurrent callers for one key share a single loader run; a rejected load is not cached. */
  async getOrLoad<T>(
    key: string,
    ttlMs: number | ((value: T) => number),
    loader: () => Promise<T>,
  ): Promise<T> {
    const hit = this.get<T>(key);
    if (hit !== undefined) return hit;
    const pending = this.inflight.get(key) as Promise<T> | undefined;
    if (pending) return pending;
    const run: Promise<T> = loader()
      .then((value) => {
        if (this.inflight.get(key) === run) {
          this.set(key, value, typeof ttlMs === "function" ? ttlMs(value) : ttlMs);
        }
        return value;
      })
      .finally(() => {
        if (this.inflight.get(key) === run) this.inflight.delete(key);
      });
    this.inflight.set(key, run);
    return run;
  }
}

const DISCOVERY_TTL_MS = 15 * 60_000;
const SIMILAR_TTL_MS = 60 * 60_000;
const DETAILS_TTL_MS = 5 * 60_000;

/**
 * TTLs while a request is in flight. Details must stay under the clients' 4 s poll so every poll
 * sees new progress; an episode guide costs one Seerr call per season, so it refreshes less often.
 */
const ACTIVE_DETAILS_TTL_MS = 2_000;
const ACTIVE_EPISODES_TTL_MS = 10_000;
const ACTIVE_LIST_TTL_MS = 30_000;

/** True while Seerr's state for a title can still move without anyone acting in Reclinarr. */
export function isRequestInFlight(media: Pick<Media, "availability">): boolean {
  const seerr = media.availability.find((a) => a.provider === "seerr");
  if (!seerr) return false;
  if (seerr.downloadProgress) return true;
  // Older Seerr versions leave requests APPROVED forever, even once the title is available.
  if (seerr.mediaStatus === "AVAILABLE") return false;
  return [seerr.mediaStatus, seerr.requestStatus].some(
    (status) => status === "PENDING" || status === "PROCESSING" || status === "APPROVED",
  );
}

const ttlFor =
  (idleMs: number, activeMs: number) =>
  (value: Media | Media[] | null): number =>
    mediaIn(value).some(isRequestInFlight) ? Math.min(idleMs, activeMs) : idleMs;

function mediaIn(value: unknown): Media[] {
  if (Array.isArray(value)) return value as Media[];
  return value ? [value as Media] : [];
}

interface CacheableSeerr {
  discoverTrending(opts?: { page?: number; mediaType?: "movie" | "tv" }): Promise<Media[]>;
  discoverMovies?(opts?: { page?: number; genreId?: number }): Promise<Media[]>;
  discoverTv?(opts?: { page?: number; genreId?: number }): Promise<Media[]>;
  discoverUpcomingMovies?(opts?: { page?: number }): Promise<Media[]>;
  discoverUpcomingTv?(opts?: { page?: number }): Promise<Media[]>;
  getSimilar?(mediaType: "movie" | "tv", tmdbId: number): Promise<Media[]>;
  getDetails?(mediaType: "movie" | "tv", tmdbId: number): Promise<Media | null>;
  listTvEpisodes(tmdbId: number): Promise<Media[]>;
  listRequests?(opts: {
    asUser: number;
    take?: number;
    skip?: number;
    filter?: string;
    mediaType?: "movie" | "tv" | "all";
  }): Promise<{ items: MediaRequestSummary[]; total: number }>;
}

/**
 * Seerr authenticates with one API key, so its read responses are the same for every user and
 * safe to share. Callers get a clone because merge helpers build on the returned objects.
 */
export function withSeerrCache<T extends CacheableSeerr>(seerr: T, cache: MemoryCache): T {
  const cached = Object.create(seerr) as T;
  const wrap = <A extends unknown[], R>(
    name: string,
    ttlMs: (value: R) => number,
    original: (...args: A) => Promise<R>,
  ) => {
    return async (...args: A): Promise<R> =>
      structuredClone(
        await cache.getOrLoad(`seerr:${name}:${JSON.stringify(args)}`, ttlMs, () =>
          original.apply(seerr, args),
        ),
      );
  };

  const discoveryTtl = ttlFor(DISCOVERY_TTL_MS, ACTIVE_LIST_TTL_MS);
  const similarTtl = ttlFor(SIMILAR_TTL_MS, ACTIVE_LIST_TTL_MS);
  const detailsTtl = ttlFor(DETAILS_TTL_MS, ACTIVE_DETAILS_TTL_MS);
  const episodesTtl = ttlFor(DETAILS_TTL_MS, ACTIVE_EPISODES_TTL_MS);

  cached.discoverTrending = wrap("trending", discoveryTtl, seerr.discoverTrending);
  if (seerr.discoverMovies) {
    cached.discoverMovies = wrap("movies", discoveryTtl, seerr.discoverMovies);
  }
  if (seerr.discoverTv) cached.discoverTv = wrap("tv", discoveryTtl, seerr.discoverTv);
  if (seerr.discoverUpcomingMovies) {
    cached.discoverUpcomingMovies = wrap("upcoming-movies", discoveryTtl, seerr.discoverUpcomingMovies);
  }
  if (seerr.discoverUpcomingTv) {
    cached.discoverUpcomingTv = wrap("upcoming-tv", discoveryTtl, seerr.discoverUpcomingTv);
  }
  if (seerr.getSimilar) cached.getSimilar = wrap("similar", similarTtl, seerr.getSimilar);
  if (seerr.getDetails) cached.getDetails = wrap("details", detailsTtl, seerr.getDetails);
  cached.listTvEpisodes = wrap("episodes", episodesTtl, seerr.listTvEpisodes);

  const listRequests = seerr.listRequests;
  if (listRequests) {
    cached.listRequests = async (opts) => {
      const page = await listRequests.call(seerr, opts);
      dropOutdatedTitles(cache, page.items);
      return page;
    };
  }
  return cached;
}

/**
 * The request list is never cached, so it is the first to show a request made or approved outside
 * Reclinarr. Drop titles that are still cached as idle while the list says they are in flight.
 */
function dropOutdatedTitles(cache: MemoryCache, requests: MediaRequestSummary[]): void {
  const inFlight = new Set<string>();
  for (const { mediaType, tmdbId, status, mediaStatus, is4k } of requests) {
    // Cached titles only carry the non-4K state.
    if (tmdbId == null || is4k || mediaStatus === "AVAILABLE") continue;
    if (status === "PENDING" || status === "APPROVED") inFlight.add(`${mediaType}:${tmdbId}`);
  }
  if (!inFlight.size) return;

  const outdated = new Set<number>();
  for (const [key, value] of cache.entries()) {
    if (!key.startsWith("seerr:")) continue;
    for (const media of mediaIn(value)) {
      const { mediaType, tmdbId } = media.identity;
      if (tmdbId != null && inFlight.has(`${mediaType}:${tmdbId}`) && !isRequestInFlight(media)) {
        outdated.add(tmdbId);
      }
    }
  }
  for (const tmdbId of outdated) invalidateSeerrTitle(cache, tmdbId);
}

/**
 * Drops everything cached from Seerr that shows this title's request state: its details, its
 * episodes and any discovery or similar list containing it. Other lists stay cached.
 */
export function invalidateSeerrTitle(cache: MemoryCache, tmdbId: number): void {
  const own = new Set([
    `seerr:details:${JSON.stringify(["movie", tmdbId])}`,
    `seerr:details:${JSON.stringify(["tv", tmdbId])}`,
    `seerr:episodes:${JSON.stringify([tmdbId])}`,
  ]);
  cache.deleteWhere((key, value) => {
    if (own.has(key)) return true;
    if (!key.startsWith("seerr:") || /^seerr:(details|episodes):/.test(key)) return false;
    // A list still loading may contain the title in its old state.
    return value === undefined || mediaIn(value).some((m) => m.identity.tmdbId === tmdbId);
  });
}
