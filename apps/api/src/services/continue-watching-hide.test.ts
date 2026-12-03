import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { Media } from "@reclinarr/shared";
import * as schema from "../db/schema.js";
import {
  ContinueWatchingHideStore,
  continueWatchingHideKeys,
} from "./continue-watching-hide.js";

function media(partial: Partial<Media> & { identity: Media["identity"] }): Media {
  return {
    metadata: { title: "Title" },
    availability: [],
    preferredAction: "NONE",
    ...partial,
  };
}

describe("Continue Watching hide store", () => {
  it("persists series-deduped hide keys and filters CW cards", () => {
    const sqlite = new Database(":memory:");
    sqlite.exec(
      `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
    );
    const store = new ContinueWatchingHideStore(drizzle(sqlite, { schema }));
    const episode = media({
      identity: {
        mediaType: "episode",
        tmdbId: 42,
        jellyfinItemId: "ep-1",
        jellyfinSeriesId: "series-1",
        seasonNumber: 1,
        episodeNumber: 2,
      },
    });
    const sibling = media({
      identity: {
        mediaType: "episode",
        tmdbId: 42,
        jellyfinItemId: "ep-2",
        jellyfinSeriesId: "series-1",
        seasonNumber: 1,
        episodeNumber: 3,
      },
    });
    const movie = media({
      identity: { mediaType: "movie", tmdbId: 7, jellyfinItemId: "movie-1" },
    });

    store.hide("user-a", episode);
    expect(store.isHidden("user-a", episode)).toBe(true);
    expect(store.isHidden("user-a", sibling)).toBe(true);
    expect(store.isHidden("user-a", movie)).toBe(false);
    expect(store.isHidden("user-b", episode)).toBe(false);
    expect(store.filterVisible("user-a", [episode, sibling, movie])).toEqual([movie]);

    store.clearForIdentity("user-a", sibling.identity);
    expect(store.isHidden("user-a", episode)).toBe(false);
    expect(store.filterVisible("user-a", [episode, movie])).toEqual([episode, movie]);
    sqlite.close();
  });

  it("includes jellyfin and tmdb aliases for movies", () => {
    const keys = continueWatchingHideKeys(
      media({ identity: { mediaType: "movie", tmdbId: 9, jellyfinItemId: "jf-9" } }),
    );
    expect(keys).toEqual(expect.arrayContaining(["movie:9", "movie:jf-9", "item:jf-9"]));
  });
});
