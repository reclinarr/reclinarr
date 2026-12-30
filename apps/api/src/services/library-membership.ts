import type { UserContext } from "@reclinarr/providers";
import type { AppContext } from "../context.js";

/** Short, so a title Jellyfin just imported stops showing as "Almost ready" on cards. */
const LIBRARY_KEYS_TTL_MS = 30_000;

/**
 * `movie:<tmdbId>` / `tv:<tmdbId>` for every title this user can play from Jellyfin. Cached per
 * user because library access differs. Falls back to an empty set when Jellyfin is unreachable.
 */
export async function libraryKeysFor(
  ctx: Pick<AppContext, "cache" | "jellyfin">,
  userContext: UserContext,
): Promise<Set<string>> {
  return ctx.cache
    .getOrLoad(`jellyfin:library-keys:${userContext.jellyfinUserId}`, LIBRARY_KEYS_TTL_MS, async () => {
      const titles = await ctx.jellyfin.listLibraryTitles(userContext);
      return new Set(titles.map((t) => `${t.mediaType}:${t.tmdbId}`));
    })
    .catch(() => new Set<string>());
}
