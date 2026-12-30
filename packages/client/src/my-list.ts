import type { Media } from "@reclinarr/shared";

export type MyListFilter = "all" | "movies" | "series" | "not_started";
export type MyListSort = "date_added_desc" | "date_added_asc";

/** List key used by `/api/mylist` (`movie:123` / `tv:456`). */
export function mediaListKey(media: Media): string | null {
  const tmdbId = media.identity.tmdbId;
  if (tmdbId == null) return null;
  if (media.identity.mediaType === "movie") return `movie:${tmdbId}`;
  if (media.identity.mediaType === "tv" || media.identity.mediaType === "episode") {
    return `tv:${tmdbId}`;
  }
  return null;
}

/** True when the user has started (or finished) watching this title. */
export function isMediaStarted(media: Media): boolean {
  if (media.watched) return true;
  for (const entry of media.availability) {
    if (entry.provider === "jellyfin" && entry.played) return true;
    if (
      "positionSeconds" in entry &&
      typeof entry.positionSeconds === "number" &&
      entry.positionSeconds > 30
    ) {
      return true;
    }
  }
  return false;
}

export function matchesMyListFilter(media: Media, filter: MyListFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "movies":
      return media.identity.mediaType === "movie";
    case "series":
      return media.identity.mediaType === "tv" || media.identity.mediaType === "episode";
    case "not_started":
      return !isMediaStarted(media);
  }
}

/**
 * Filter + sort My List items. `keys` is the API order (newest-added first).
 * Items without a matching key keep their relative order at the end.
 */
export function arrangeMyList(
  items: Media[],
  keys: string[],
  opts: { filter: MyListFilter; sort: MyListSort },
): Media[] {
  const byKey = new Map<string, Media>();
  const unmatched: Media[] = [];
  for (const item of items) {
    const key = mediaListKey(item);
    if (key && !byKey.has(key)) byKey.set(key, item);
    else unmatched.push(item);
  }

  const ordered: Media[] = [];
  for (const key of keys) {
    const item = byKey.get(key);
    if (item) {
      ordered.push(item);
      byKey.delete(key);
    }
  }
  for (const item of byKey.values()) ordered.push(item);
  ordered.push(...unmatched);

  const filtered = ordered.filter((item) => matchesMyListFilter(item, opts.filter));
  if (opts.sort === "date_added_asc") return [...filtered].reverse();
  return filtered;
}
