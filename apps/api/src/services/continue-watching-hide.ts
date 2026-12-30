import { eq } from "drizzle-orm";
import type { Media, MediaIdentity } from "@reclinarr/shared";
import type { AppDb } from "../db/client.js";
import { settings } from "../db/schema.js";
import { continueSeriesKey } from "./home-continue.js";

function keyFor(userId: string): string {
  return `cw-hide.${userId}`;
}

function syntheticMedia(identity: MediaIdentity): Media {
  return {
    identity,
    metadata: { title: "" },
    availability: [],
    preferredAction: "NONE",
  };
}

/**
 * Hide keys for a Continue Watching card (series-deduped).
 * Prefer series/movie identity — never pin a single episode item id, or clearing
 * via a sibling episode would leave an orphaned hide key.
 */
export function continueWatchingHideKeys(media: Media): string[] {
  const keys = new Set<string>([continueSeriesKey(media)]);
  const id = media.identity;
  if (id.mediaType === "episode" || id.mediaType === "tv") {
    if (id.tmdbId != null) keys.add(`series:tmdb:${id.tmdbId}`);
    if (id.jellyfinSeriesId) {
      keys.add(`series:jf:${id.jellyfinSeriesId}`);
      keys.add(`item:${id.jellyfinSeriesId}`);
    }
    if (id.mediaType === "tv" && id.jellyfinItemId) {
      keys.add(`series:jf:${id.jellyfinItemId}`);
      keys.add(`item:${id.jellyfinItemId}`);
    }
  } else if (id.mediaType === "movie") {
    if (id.tmdbId != null) keys.add(`movie:${id.tmdbId}`);
    if (id.jellyfinItemId) {
      keys.add(`movie:${id.jellyfinItemId}`);
      keys.add(`item:${id.jellyfinItemId}`);
    }
  }
  return [...keys];
}

export function continueWatchingHideKeysForIdentity(identity: MediaIdentity): string[] {
  return continueWatchingHideKeys(syntheticMedia(identity));
}

export class ContinueWatchingHideStore {
  constructor(private readonly db: AppDb) {}

  list(userId: string): string[] {
    const row = this.db
      .select()
      .from(settings)
      .where(eq(settings.key, keyFor(userId)))
      .all()[0];
    if (!row) return [];
    try {
      const parsed = JSON.parse(row.value) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((x): x is string => typeof x === "string" && x.length > 0);
    } catch {
      return [];
    }
  }

  set(userId: string, keys: string[]): string[] {
    const unique = [...new Set(keys.filter(Boolean))];
    const now = new Date();
    this.db
      .insert(settings)
      .values({
        key: keyFor(userId),
        value: JSON.stringify(unique),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: JSON.stringify(unique), updatedAt: now },
      })
      .run();
    return unique;
  }

  isHidden(userId: string, media: Media): boolean {
    const hidden = new Set(this.list(userId));
    if (hidden.size === 0) return false;
    return continueWatchingHideKeys(media).some((key) => hidden.has(key));
  }

  hide(userId: string, media: Media): { items: string[]; hidden: true } {
    const cur = this.list(userId);
    const next = [...continueWatchingHideKeys(media), ...cur];
    return { items: this.set(userId, next), hidden: true };
  }

  /** Clear hide entries when the user resumes watching the title. */
  clearForIdentity(userId: string, identity: MediaIdentity): string[] {
    const drop = new Set(continueWatchingHideKeysForIdentity(identity));
    if (drop.size === 0) return this.list(userId);
    const next = this.list(userId).filter((key) => !drop.has(key));
    return this.set(userId, next);
  }

  filterVisible(userId: string, items: Media[]): Media[] {
    const hidden = new Set(this.list(userId));
    if (hidden.size === 0) return items;
    return items.filter(
      (item) => !continueWatchingHideKeys(item).some((key) => hidden.has(key)),
    );
  }
}
