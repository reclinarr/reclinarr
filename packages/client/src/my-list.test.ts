import { describe, expect, it } from "vitest";
import type { Media } from "@reclinarr/shared";
import {
  arrangeMyList,
  isMediaStarted,
  matchesMyListFilter,
  mediaListKey,
} from "./my-list.js";

function media(
  partial: Partial<Media> & { identity: Media["identity"]; preferredAction?: Media["preferredAction"] },
): Media {
  return {
    metadata: { title: "Title" },
    availability: [],
    preferredAction: "NONE",
    ...partial,
  };
}

describe("my list helpers", () => {
  it("builds list keys for movies and series", () => {
    expect(mediaListKey(media({ identity: { mediaType: "movie", tmdbId: 10 } }))).toBe("movie:10");
    expect(mediaListKey(media({ identity: { mediaType: "tv", tmdbId: 20 } }))).toBe("tv:20");
    expect(mediaListKey(media({ identity: { mediaType: "episode", tmdbId: 20 } }))).toBe("tv:20");
    expect(mediaListKey(media({ identity: { mediaType: "other" } }))).toBeNull();
  });

  it("detects started titles from watched, played, or resume position", () => {
    expect(isMediaStarted(media({ identity: { mediaType: "movie", tmdbId: 1 } }))).toBe(false);
    expect(
      isMediaStarted(media({ identity: { mediaType: "movie", tmdbId: 1 }, watched: true })),
    ).toBe(true);
    expect(
      isMediaStarted(
        media({
          identity: { mediaType: "movie", tmdbId: 1 },
          availability: [
            {
              provider: "jellyfin",
              available: true,
              canPlay: true,
              played: true,
            },
          ],
        }),
      ),
    ).toBe(true);
    expect(
      isMediaStarted(
        media({
          identity: { mediaType: "movie", tmdbId: 1 },
          availability: [
            {
              provider: "jellyfin",
              available: true,
              canPlay: true,
              positionSeconds: 120,
              durationSeconds: 6000,
            },
          ],
        }),
      ),
    ).toBe(true);
    expect(
      isMediaStarted(
        media({
          identity: { mediaType: "movie", tmdbId: 1 },
          availability: [
            {
              provider: "jellyfin",
              available: true,
              canPlay: true,
              positionSeconds: 10,
              durationSeconds: 6000,
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it("filters by type and not-started", () => {
    const movie = media({ identity: { mediaType: "movie", tmdbId: 1 }, metadata: { title: "M" } });
    const series = media({ identity: { mediaType: "tv", tmdbId: 2 }, metadata: { title: "S" } });
    const started = media({
      identity: { mediaType: "movie", tmdbId: 3 },
      metadata: { title: "Started" },
      watched: true,
    });
    expect(matchesMyListFilter(movie, "movies")).toBe(true);
    expect(matchesMyListFilter(series, "movies")).toBe(false);
    expect(matchesMyListFilter(series, "series")).toBe(true);
    expect(matchesMyListFilter(movie, "not_started")).toBe(true);
    expect(matchesMyListFilter(started, "not_started")).toBe(false);
  });

  it("orders by date added using API key order", () => {
    const a = media({ identity: { mediaType: "movie", tmdbId: 1 }, metadata: { title: "A" } });
    const b = media({ identity: { mediaType: "tv", tmdbId: 2 }, metadata: { title: "B" } });
    const c = media({ identity: { mediaType: "movie", tmdbId: 3 }, metadata: { title: "C" } });
    const keys = ["movie:3", "tv:2", "movie:1"];
    const newest = arrangeMyList([a, b, c], keys, {
      filter: "all",
      sort: "date_added_desc",
    });
    expect(newest.map((m) => m.metadata.title)).toEqual(["C", "B", "A"]);
    const oldest = arrangeMyList([a, b, c], keys, {
      filter: "all",
      sort: "date_added_asc",
    });
    expect(oldest.map((m) => m.metadata.title)).toEqual(["A", "B", "C"]);
    const movies = arrangeMyList([a, b, c], keys, {
      filter: "movies",
      sort: "date_added_desc",
    });
    expect(movies.map((m) => m.metadata.title)).toEqual(["C", "A"]);
  });
});
