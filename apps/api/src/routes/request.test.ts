import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Media, MediaIdentity } from "@reclinarr/shared";
import { buildApp } from "../app.js";
import { loadConfig } from "../config.js";
import { createAppContext, type AppContext } from "../context.js";
import { SESSION_HEADER } from "../services/session.js";

const INCEPTION = 27205;
const ZOOTOPIA = 269149;

let ctx: AppContext;
let app: Awaited<ReturnType<typeof buildApp>>;
let headers: Record<string, string>;

beforeEach(async () => {
  // The mock request lifecycle (requested → downloading → available) runs on Date.
  vi.useFakeTimers({ toFake: ["Date"] });
  const dir = mkdtempSync(join(tmpdir(), "reclinarr-request-"));
  ctx = createAppContext(loadConfig({ RECLINARR_USE_MOCKS: "true", RECLINARR_DATA_DIR: dir }));
  const session = await ctx.sessions.create({
    jellyfinUserId: "u1",
    jellyfinUsername: "alice",
    jellyfinAccessToken: "tok",
    deviceId: "dev",
    deviceName: "Test",
  });
  headers = { [SESSION_HEADER]: session.id };
  app = await buildApp(ctx, { onSetupSaved: vi.fn() });
});

afterEach(async () => {
  await app.close();
  ctx.close();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);

async function get<T>(url: string): Promise<T> {
  const res = await app.inject({ method: "GET", url, headers });
  expect(res.statusCode).toBe(200);
  return res.json() as T;
}

function requestInception() {
  return app.inject({
    method: "POST",
    url: "/api/request",
    headers,
    payload: { identity: { tmdbId: INCEPTION, mediaType: "movie" } },
  });
}

const seerrOf = (media: Media) => media.availability.find((a) => a.provider === "seerr");

const LIST_URLS = [
  "/api/discover/trending",
  "/api/discover/movies",
  "/api/search?q=in",
  "/api/media/movie/550/similar",
];

/** Every card for a title across Home, Movies, discovery, search and similar. */
async function cards(tmdbId: number): Promise<Media[]> {
  const rows = await Promise.all(
    ["/api/home", "/api/catalog/movie"].map((url) => get<{ rows: Array<{ items: Media[] }> }>(url)),
  );
  const lists = await Promise.all(LIST_URLS.map((url) => get<{ items: Media[] }>(url)));
  return [...rows.flatMap((r) => r.rows), ...lists]
    .flatMap((list) => list.items)
    .filter((m) => m.identity.tmdbId === tmdbId && m.identity.mediaType === "movie");
}

describe("request progress", () => {
  it("shows live state on Details and Requests at every poll", async () => {
    await get(`/api/media/movie/${INCEPTION}`);
    expect((await requestInception()).json().media.availability[0].mediaStatus).toBe("PENDING");

    const percents: number[] = [];
    for (let i = 0; i < 2; i++) {
      advance(4_000);
      const { media } = await get<{ media: Media }>(`/api/media/movie/${INCEPTION}`);
      const progress = seerrOf(media)?.downloadProgress;
      expect(progress).toBeDefined();
      const percent = Math.floor(100 - (progress!.bytesLeft / progress!.totalBytes) * 100);
      percents.push(percent);
      const requests = await get<{ items: Array<{ downloadPercent?: number }> }>("/api/requests");
      expect(requests.items[0]?.downloadPercent).toBe(percent);
    }
    expect(percents[1]).toBeGreaterThan(percents[0]!);

    advance(8_000);
    const { media } = await get<{ media: Media }>(`/api/media/movie/${INCEPTION}`);
    expect(seerrOf(media)?.mediaStatus).toBe("AVAILABLE");
  });

  it("updates every card right after a request", async () => {
    const before = await cards(INCEPTION);
    expect(before.length).toBeGreaterThanOrEqual(6);
    expect(before.every((m) => m.preferredAction === "REQUEST")).toBe(true);

    await requestInception();

    const after = await cards(INCEPTION);
    expect(after).toHaveLength(before.length);
    expect(after.map((m) => seerrOf(m)?.mediaStatus)).toEqual(after.map(() => "PENDING"));
  });

  it("shows the real state after Seerr rejects a duplicate request", async () => {
    await get(`/api/media/movie/${INCEPTION}`);
    const submit = ctx.seerr.requestMedia.bind(ctx.seerr);
    vi.spyOn(ctx.seerr, "requestMedia").mockImplementation(async (identity: MediaIdentity) => {
      await submit(identity, { asUser: 1 });
      throw new Error("already requested");
    });
    expect((await requestInception()).statusCode).toBeGreaterThanOrEqual(400);
    const { media } = await get<{ media: Media }>(`/api/media/movie/${INCEPTION}`);
    expect(seerrOf(media)?.mediaStatus).toBe("PENDING");
  });
});

describe("titles already in Jellyfin", () => {
  const zootopia: Media = {
    identity: { tmdbId: ZOOTOPIA, mediaType: "movie" },
    metadata: { title: "Zootopia" },
    availability: [{ provider: "seerr", requestable: false, mediaStatus: "AVAILABLE" }],
    preferredAction: "NONE",
  };

  function seerrLists() {
    for (const list of ["discoverTrending", "discoverMovies", "getSimilar", "search"] as const) {
      vi.spyOn(ctx.seerr, list).mockResolvedValue([zootopia, zootopia, zootopia]);
    }
  }

  it("are playable on every discovery card, not almost ready", async () => {
    seerrLists();
    const found = await cards(ZOOTOPIA);
    expect(found.length).toBeGreaterThan(LIST_URLS.length);
    expect(found.map((m) => m.preferredAction)).toEqual(found.map(() => "PLAY_JELLYFIN"));
  });

  it("falls back to Seerr's state when Jellyfin is unreachable", async () => {
    seerrLists();
    vi.spyOn(ctx.jellyfin, "listLibraryTitles").mockRejectedValue(new Error("down"));
    const { items } = await get<{ items: Media[] }>("/api/discover/trending");
    expect(items[0]?.preferredAction).toBe("NONE");
  });
});
