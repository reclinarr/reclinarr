import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { Media } from "@reclinarr/shared";
import * as schema from "../db/schema.js";
import type { AppContext } from "../context.js";
import { buildTop10Rails, takeRankedTop10 } from "./catalog-rails.js";

function makeDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE dispatcharr_tmdb_index (
      tmdb_id INTEGER NOT NULL,
      media_type TEXT NOT NULL,
      dispatcharr_id INTEGER NOT NULL,
      uuid TEXT NOT NULL,
      stream_id TEXT,
      title TEXT,
      catalogue_language TEXT,
      language_confidence TEXT,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (tmdb_id, media_type)
    );
  `);
  return drizzle(sqlite, { schema });
}

function seerrItem(mediaType: "movie" | "tv", tmdbId: number, title: string): Media {
  return {
    identity: { tmdbId, mediaType },
    metadata: { title },
    availability: [{ provider: "seerr", requestable: true, mediaStatus: "UNKNOWN" }],
    preferredAction: "REQUEST",
  };
}

describe("takeRankedTop10", () => {
  it("prefers primary order and fills from fallback without duplicates", () => {
    const primary = [
      seerrItem("movie", 1, "A"),
      seerrItem("movie", 2, "B"),
      seerrItem("movie", 3, "C"),
    ];
    const fallback = [
      seerrItem("movie", 2, "B-dup"),
      seerrItem("movie", 4, "D"),
      seerrItem("movie", 5, "E"),
      seerrItem("movie", 6, "F"),
      seerrItem("movie", 7, "G"),
      seerrItem("movie", 8, "H"),
      seerrItem("movie", 9, "I"),
      seerrItem("movie", 10, "J"),
      seerrItem("movie", 11, "K"),
    ];
    const ranked = takeRankedTop10(primary, fallback);
    expect(ranked.map((m) => m.identity.tmdbId)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ranked).toHaveLength(10);
  });
});

describe("buildTop10Rails", () => {
  it("builds separate movie and series Top 10 rails from Seerr trending", async () => {
    const movies = Array.from({ length: 12 }, (_, i) =>
      seerrItem("movie", 100 + i, `Movie ${i + 1}`),
    );
    const series = Array.from({ length: 12 }, (_, i) =>
      seerrItem("tv", 200 + i, `Series ${i + 1}`),
    );
    const ctx = {
      db: makeDb(),
      seerr: {
        discoverTrending: async (opts?: { mediaType?: "movie" | "tv" }) => {
          if (opts?.mediaType === "movie") return movies;
          if (opts?.mediaType === "tv") return series;
          return [...movies, ...series];
        },
        discoverMovies: async () => movies.slice(8),
        discoverTv: async () => series.slice(8),
      },
      dispatcharr: {},
    } as unknown as AppContext;

    const rails = await buildTop10Rails(ctx, Promise.resolve(new Set<string>()));
    expect(rails.map((r) => r.id)).toEqual(["top10-movies", "top10-series"]);
    expect(rails[0]?.title).toBe("Top 10 Movies Today");
    expect(rails[1]?.title).toBe("Top 10 Series Today");
    expect(rails[0]?.items).toHaveLength(10);
    expect(rails[1]?.items).toHaveLength(10);
    expect(rails[0]?.items.every((m) => m.identity.mediaType === "movie")).toBe(true);
    expect(rails[1]?.items.every((m) => m.identity.mediaType === "tv")).toBe(true);
  });

  it("fills from popular when trending is short and omits rails under the minimum", async () => {
    const trendingMovies = [
      seerrItem("movie", 1, "A"),
      seerrItem("movie", 2, "B"),
    ];
    const popularMovies = Array.from({ length: 8 }, (_, i) =>
      seerrItem("movie", 10 + i, `P${i + 1}`),
    );
    const ctx = {
      db: makeDb(),
      seerr: {
        discoverTrending: async (opts?: { mediaType?: "movie" | "tv" }) => {
          if (opts?.mediaType === "movie") return trendingMovies;
          return [];
        },
        discoverMovies: async () => popularMovies,
        discoverTv: async () => [],
      },
      dispatcharr: {},
    } as unknown as AppContext;

    const rails = await buildTop10Rails(ctx, Promise.resolve(new Set<string>()));
    expect(rails).toHaveLength(1);
    expect(rails[0]?.id).toBe("top10-movies");
    expect(rails[0]?.items).toHaveLength(10);
    expect(rails[0]?.items[0]?.identity.tmdbId).toBe(1);
  });
});
