import { afterEach, describe, expect, it, vi } from "vitest";
import type { Media } from "@reclinarr/shared";
import { MemoryCache, invalidateSeerrTitle, isRequestInFlight, withSeerrCache } from "./cache.js";

afterEach(() => vi.useRealTimers());

describe("MemoryCache", () => {
  it("expires entries after the ttl", () => {
    vi.useFakeTimers();
    const cache = new MemoryCache();
    cache.set("a", 1, 1000);
    expect(cache.get("a")).toBe(1);
    vi.advanceTimersByTime(1001);
    expect(cache.get("a")).toBeUndefined();
  });

  it("evicts the oldest entry past the cap", () => {
    const cache = new MemoryCache(2);
    cache.set("a", 1, 1000);
    cache.set("b", 2, 1000);
    cache.set("c", 3, 1000);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe(2);
    expect(cache.get("c")).toBe(3);
  });

  it("drops expired entries before evicting live ones", () => {
    vi.useFakeTimers();
    const cache = new MemoryCache(2);
    cache.set("old", 1, 10);
    cache.set("live", 2, 1000);
    vi.advanceTimersByTime(11);
    cache.set("new", 3, 1000);
    expect(cache.get("live")).toBe(2);
    expect(cache.get("new")).toBe(3);
  });

  it("shares one loader run between concurrent callers", async () => {
    const cache = new MemoryCache();
    const loader = vi.fn(async () => "value");
    const [a, b] = await Promise.all([
      cache.getOrLoad("k", 1000, loader),
      cache.getOrLoad("k", 1000, loader),
    ]);
    expect([a, b]).toEqual(["value", "value"]);
    await cache.getOrLoad("k", 1000, loader);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("does not cache a failed load", async () => {
    const cache = new MemoryCache();
    const loader = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("ok");
    await expect(cache.getOrLoad("k", 1000, loader)).rejects.toThrow("boom");
    await expect(cache.getOrLoad("k", 1000, loader)).resolves.toBe("ok");
    expect(loader).toHaveBeenCalledTimes(2);
  });
});

describe("MemoryCache invalidation", () => {
  it("does not store a load that was invalidated while running", async () => {
    const cache = new MemoryCache();
    let finish!: (value: string) => void;
    const stale = cache.getOrLoad("k", 1000, () => new Promise<string>((resolve) => (finish = resolve)));
    cache.delete("k");
    await expect(cache.getOrLoad("k", 1000, async () => "fresh")).resolves.toBe("fresh");
    finish("stale");
    await expect(stale).resolves.toBe("stale");
    expect(cache.get("k")).toBe("fresh");
  });
});

function media(title: string): Media {
  return { identity: {}, metadata: { title }, availability: [] } as unknown as Media;
}

function fakeSeerr() {
  return {
    discoverTrending: vi.fn(async () => [media("t")]),
    discoverMovies: vi.fn(async (_opts?: { page?: number; genreId?: number }) => [media("m")]),
    getDetails: vi.fn(async (_type: "movie" | "tv", _id: number) => media("d")),
    listTvEpisodes: vi.fn(async (_id: number) => [media("e")]),
    async getRequestAvailability(type: "movie" | "tv", id: number) {
      return this.getDetails(type, id);
    },
  };
}

describe("withSeerrCache", () => {
  it("serves repeat calls from the cache and keys by arguments", async () => {
    const seerr = fakeSeerr();
    const cached = withSeerrCache(seerr, new MemoryCache());
    await cached.discoverMovies({ page: 1, genreId: 1 });
    await cached.discoverMovies({ page: 1, genreId: 1 });
    await cached.discoverMovies({ page: 1, genreId: 2 });
    expect(seerr.discoverMovies).toHaveBeenCalledTimes(2);
  });

  it("returns clones so callers cannot corrupt cached data", async () => {
    const cached = withSeerrCache(fakeSeerr(), new MemoryCache());
    const first = await cached.discoverTrending();
    first[0]!.metadata.title = "mutated";
    const second = await cached.discoverTrending();
    expect(second[0]!.metadata.title).toBe("t");
  });

  it("routes internal provider calls through the cache", async () => {
    const seerr = fakeSeerr();
    const cached = withSeerrCache(seerr, new MemoryCache());
    await cached.getDetails("movie", 1);
    await cached.getRequestAvailability("movie", 1);
    expect(seerr.getDetails).toHaveBeenCalledTimes(1);
  });

  it("refetches a title after invalidation", async () => {
    const seerr = fakeSeerr();
    const cache = new MemoryCache();
    const cached = withSeerrCache(seerr, cache);
    await cached.getDetails("movie", 7);
    await cached.getDetails("tv", 7);
    await cached.listTvEpisodes(7);
    await cached.getDetails("movie", 8);
    invalidateSeerrTitle(cache, 7);
    await cached.getDetails("movie", 7);
    await cached.getDetails("tv", 7);
    await cached.listTvEpisodes(7);
    await cached.getDetails("movie", 8);
    expect(seerr.getDetails).toHaveBeenCalledTimes(5);
    expect(seerr.listTvEpisodes).toHaveBeenCalledTimes(2);
  });
});

type SeerrState = Extract<Media["availability"][number], { provider: "seerr" }>;

const IDLE: Partial<SeerrState> = { requestable: true, mediaStatus: "UNKNOWN" };
const PENDING: Partial<SeerrState> = { mediaStatus: "PENDING", requestStatus: "PENDING" };

function title(tmdbId: number, state: Partial<SeerrState>): Media {
  return {
    identity: { tmdbId, mediaType: "movie" },
    metadata: { title: `Movie ${tmdbId}` },
    availability: [{ provider: "seerr", requestable: false, ...state }],
    preferredAction: "NONE",
  };
}

describe("isRequestInFlight", () => {
  it.each([
    ["pending approval", PENDING, true],
    ["approved, no release yet", { mediaStatus: "PROCESSING", requestStatus: "APPROVED" }, true],
    ["downloading", { mediaStatus: "PARTIALLY_AVAILABLE", downloadProgress: { totalBytes: 2, bytesLeft: 1 } }, true],
    ["never requested", IDLE, false],
    ["available with a request left at approved", { mediaStatus: "AVAILABLE", requestStatus: "APPROVED" }, false],
    ["declined", { mediaStatus: "UNKNOWN", requestStatus: "DECLINED" }, false],
  ] as const)("%s", (_name, state, expected) => {
    expect(isRequestInFlight(title(1, state as Partial<SeerrState>))).toBe(expected);
  });
});

describe("Seerr request state in the cache", () => {
  function setup(states: Record<number, Partial<SeerrState>>) {
    vi.useFakeTimers();
    const seerr = {
      discoverTrending: vi.fn(async () => [title(1, states[1]!)]),
      discoverMovies: vi.fn(async () => [title(2, states[2]!)]),
      getSimilar: vi.fn(async (_type: "movie" | "tv", _id: number) => [title(1, states[1]!)]),
      getDetails: vi.fn(async (_type: "movie" | "tv", id: number) => title(id, states[id]!)),
      listTvEpisodes: vi.fn(async (_id: number) => [] as Media[]),
      listRequests: vi.fn(async (_opts: { asUser: number }) => ({
        items: [
          { id: 1, mediaType: "movie" as const, tmdbId: 1, title: "", status: "APPROVED", mediaStatus: "PROCESSING" },
        ],
        total: 1,
      })),
    };
    const cache = new MemoryCache();
    return { seerr, cache, cached: withSeerrCache(seerr, cache) };
  }

  it("refreshes details on every client poll while a request is in flight, then settles", async () => {
    const states = { 1: PENDING };
    const { seerr, cached } = setup(states);
    await cached.getDetails("movie", 1);
    states[1] = { mediaStatus: "PROCESSING", downloadProgress: { totalBytes: 100, bytesLeft: 60 } };
    vi.advanceTimersByTime(4_000);
    const polled = await cached.getDetails("movie", 1);
    expect(polled!.availability[0]).toMatchObject({ downloadProgress: { bytesLeft: 60 } });

    states[1] = { mediaStatus: "AVAILABLE", requestStatus: "COMPLETED" };
    vi.advanceTimersByTime(4_000);
    await cached.getDetails("movie", 1);
    vi.advanceTimersByTime(60_000);
    await cached.getDetails("movie", 1);
    expect(seerr.getDetails).toHaveBeenCalledTimes(3);
  });

  it("keeps lists without an active request for the full ttl", async () => {
    const { seerr, cached } = setup({ 1: PENDING, 2: IDLE });
    await cached.discoverTrending();
    await cached.discoverMovies();
    vi.advanceTimersByTime(60_000);
    await cached.discoverTrending();
    await cached.discoverMovies();
    expect(seerr.discoverTrending).toHaveBeenCalledTimes(2);
    expect(seerr.discoverMovies).toHaveBeenCalledTimes(1);
  });

  it("invalidates only the lists that contain the title", async () => {
    const { seerr, cache, cached } = setup({ 1: IDLE, 2: IDLE });
    const loadAll = async () => {
      await cached.discoverTrending();
      await cached.discoverMovies();
      await cached.getSimilar("movie", 9);
    };
    await loadAll();
    invalidateSeerrTitle(cache, 1);
    await loadAll();
    expect(seerr.discoverTrending).toHaveBeenCalledTimes(2);
    expect(seerr.getSimilar).toHaveBeenCalledTimes(2);
    expect(seerr.discoverMovies).toHaveBeenCalledTimes(1);
  });

  it("drops a title cached as idle once the request list shows it in flight", async () => {
    const states = { 1: IDLE, 2: IDLE };
    const { seerr, cached } = setup(states);
    await cached.getDetails("movie", 1);
    await cached.getDetails("movie", 2);
    states[1] = PENDING;
    await cached.listRequests({ asUser: 1 });
    expect((await cached.getDetails("movie", 1))!.availability[0]).toMatchObject(PENDING);
    await cached.getDetails("movie", 2);
    expect(seerr.getDetails).toHaveBeenCalledTimes(3);
  });
});
