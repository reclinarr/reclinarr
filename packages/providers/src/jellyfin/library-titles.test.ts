import { expect, it } from "vitest";
import { JellyfinProvider } from "./provider.js";

it("lists the TMDb identity of every playable movie and series in one call", async () => {
  const urls: URL[] = [];
  const provider = new JellyfinProvider({
    baseUrl: "http://jellyfin.test",
    fetchImpl: (async (input: URL | string) => {
      urls.push(new URL(String(input)));
      return Response.json({
        Items: [
          { Id: "a", Type: "Movie", Path: "/m/a.mkv", ProviderIds: { Tmdb: "269149" } },
          { Id: "b", Type: "Series", Path: "/tv/b", ProviderIds: { Tmdb: "62560" } },
          { Id: "c", Type: "Movie", Path: "/m/c.mkv", ProviderIds: {} },
          { Id: "d", Type: "Movie", ProviderIds: { Tmdb: "550" } },
        ],
      });
    }) as typeof fetch,
  });
  const titles = await provider.listLibraryTitles({
    jellyfinUserId: "u1",
    jellyfinAccessToken: "t",
    deviceId: "d",
    deviceName: "test",
  });
  expect(titles).toEqual([
    { mediaType: "movie", tmdbId: 269149 },
    { mediaType: "tv", tmdbId: 62560 },
  ]);
  expect(urls).toHaveLength(1);
  expect(urls[0]!.searchParams.get("userId")).toBe("u1");
  expect(urls[0]!.searchParams.has("Limit")).toBe(false);
});
