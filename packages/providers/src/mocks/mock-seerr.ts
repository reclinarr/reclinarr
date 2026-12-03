import type { Media, MediaIdentity, ProviderHealth } from "@reclinarr/shared";
import { resolvePreferredAction } from "@reclinarr/shared";
import type { DiscoveryProvider, MediaRequestSummary, RequestProvider } from "../types.js";
import { SEERR_CAPABILITIES } from "../types.js";
import { requestableMovie } from "./fixtures.js";

const trendingTv: Media = {
  identity: { tmdbId: 1396, mediaType: "tv" },
  metadata: {
    title: "Breaking Bad",
    year: 2008,
    overview: "A chemistry teacher turned meth cook.",
  },
  availability: [{ provider: "seerr", requestable: true, mediaStatus: "UNKNOWN" }],
  preferredAction: "REQUEST",
};

const popularMovie: Media = {
  identity: { tmdbId: 27205, mediaType: "movie" },
  metadata: {
    title: "Inception",
    year: 2010,
    overview: "A thief who steals corporate secrets through dream-sharing.",
  },
  availability: [{ provider: "seerr", requestable: true, mediaStatus: "UNKNOWN" }],
  preferredAction: "REQUEST",
};

type MockRequestState = {
  requestedAt: number;
  /** Simulated download percent once processing starts. */
  percent: number;
};

function withAction(media: Media): Media {
  return { ...media, preferredAction: resolvePreferredAction(media.availability) };
}

type SeerrAvail = Extract<Media["availability"][number], { provider: "seerr" }>;

/** Advance mock request lifecycle from Pending → Downloading n% → Almost ready. */
function mockSeerrAvailability(state: MockRequestState | undefined): SeerrAvail {
  if (!state) {
    return { provider: "seerr", requestable: true, mediaStatus: "UNKNOWN" };
  }
  const elapsed = Date.now() - state.requestedAt;
  if (elapsed < 2_000) {
    return {
      provider: "seerr",
      requestable: false,
      mediaStatus: "PENDING",
      requestStatus: "PENDING",
    };
  }
  if (elapsed < 12_000) {
    const percent = Math.min(95, Math.max(5, state.percent + Math.floor(elapsed / 200)));
    const totalBytes = 1_000_000;
    const bytesLeft = Math.round(totalBytes * (1 - percent / 100));
    return {
      provider: "seerr",
      requestable: false,
      mediaStatus: "PROCESSING",
      requestStatus: "APPROVED",
      downloadProgress: { totalBytes, bytesLeft },
    };
  }
  return {
    provider: "seerr",
    requestable: false,
    mediaStatus: "AVAILABLE",
    requestStatus: "COMPLETED",
  };
}

export class MockSeerrProvider implements DiscoveryProvider, RequestProvider {
  readonly id = "seerr";
  private requested = new Map<string, MockRequestState>();

  capabilities() {
    return SEERR_CAPABILITIES;
  }

  async health(): Promise<ProviderHealth> {
    return { id: this.id, status: "ok", message: "mock", capabilities: this.capabilities() };
  }

  async discoverTrending(opts?: { mediaType?: "movie" | "tv" }): Promise<Media[]> {
    if (opts?.mediaType === "tv") return [withAction(trendingTv)];
    if (opts?.mediaType === "movie") return [withAction(requestableMovie), withAction(popularMovie)];
    return [withAction(requestableMovie), withAction(trendingTv), withAction(popularMovie)];
  }

  async discoverMovies(opts?: { page?: number; genreId?: number }): Promise<Media[]> {
    void opts;
    return [withAction(popularMovie), withAction(requestableMovie)];
  }

  async discoverTv(opts?: { page?: number; genreId?: number }): Promise<Media[]> {
    void opts;
    return [withAction(trendingTv)];
  }

  async search(query: string): Promise<Media[]> {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return [requestableMovie, popularMovie, trendingTv]
      .map(withAction)
      .filter((m) => m.metadata.title.toLowerCase().includes(q) || q.length < 2);
  }

  async listTvEpisodes(tmdbId: number): Promise<Media[]> {
    const key = `tv:${tmdbId}`;
    const state = this.requested.get(key);
    return [1, 2].map((episodeNumber) => {
      let seerr: SeerrAvail = { provider: "seerr", requestable: true, mediaStatus: "UNKNOWN" };
      if (state) {
        const elapsed = Date.now() - state.requestedAt;
        if (elapsed < 2_000) {
          seerr = {
            provider: "seerr",
            requestable: false,
            mediaStatus: "PENDING",
            requestStatus: "PENDING",
          };
        } else if (elapsed < 12_000) {
          // Stagger episode progress so S1E1 leads S1E2 (Seerr/Sonarr-like).
          const lead = episodeNumber === 1 ? 0 : 1_500;
          const percent = Math.min(
            95,
            Math.max(5, state.percent + Math.floor(Math.max(0, elapsed - lead) / 200)),
          );
          const totalBytes = 1_000_000;
          const bytesLeft = Math.round(totalBytes * (1 - percent / 100));
          seerr = {
            provider: "seerr",
            requestable: false,
            mediaStatus: "PROCESSING",
            requestStatus: "APPROVED",
            downloadProgress: { totalBytes, bytesLeft },
          };
        } else {
          seerr = {
            provider: "seerr",
            requestable: false,
            mediaStatus: "AVAILABLE",
            requestStatus: "COMPLETED",
          };
        }
      }
      return withAction({
        identity: { tmdbId, mediaType: "episode", seasonNumber: 1, episodeNumber },
        metadata: {
          title: `Episode ${episodeNumber}`,
          overview: "Mock Seerr episode",
        },
        availability: [seerr],
        preferredAction: "NONE",
      });
    });
  }

  async getSimilar(mediaType: "movie" | "tv", _tmdbId: number): Promise<Media[]> {
    const pool = [requestableMovie, popularMovie, trendingTv].map(withAction);
    return pool.filter((m) => m.identity.mediaType === mediaType).slice(0, 8);
  }

  async getDetails(mediaType: "movie" | "tv", tmdbId: number): Promise<Media | null> {
    const all = [requestableMovie, popularMovie, trendingTv].map(withAction);
    const found = all.find(
      (m) => m.identity.tmdbId === tmdbId && m.identity.mediaType === mediaType,
    );
    const key = `${mediaType}:${tmdbId}`;
    const state = this.requested.get(key);
    const seerr = mockSeerrAvailability(state);
    if (!found) {
      return withAction({
        identity: { tmdbId, mediaType },
        metadata: {
          title: mediaType === "movie" ? `Movie ${tmdbId}` : `Series ${tmdbId}`,
          overview: "Mock Seerr details",
        },
        availability: [seerr],
        preferredAction: "NONE",
      });
    }
    return withAction({
      ...found,
      availability: [seerr],
    });
  }

  async getRequestAvailability(identity: MediaIdentity) {
    if (!identity.tmdbId || (identity.mediaType !== "movie" && identity.mediaType !== "tv")) {
      return null;
    }
    const details = await this.getDetails(identity.mediaType, identity.tmdbId);
    return details?.availability.find((a) => a.provider === "seerr") ?? null;
  }

  async seerrUserIdForJellyfin(): Promise<number | null> {
    return 1;
  }

  async requestMedia(identity: MediaIdentity, _opts: { asUser: number }): Promise<void> {
    if (!identity.tmdbId || (identity.mediaType !== "movie" && identity.mediaType !== "tv")) {
      throw new Error("Mock Seerr requires tmdbId");
    }
    const key = `${identity.mediaType}:${identity.tmdbId}`;
    if (!this.requested.has(key)) {
      this.requested.set(key, { requestedAt: Date.now(), percent: 8 });
    }
  }

  async listRequests(opts?: {
    asUser: number;
    take?: number;
    skip?: number;
    mediaType?: "movie" | "tv" | "all";
  }): Promise<{ items: MediaRequestSummary[]; total: number }> {
    const items: MediaRequestSummary[] = [...this.requested.entries()].map(([key, state], i) => {
      const [mediaType, tmdbId] = key.split(":");
      const media = [requestableMovie, popularMovie, trendingTv].find(
        (m) => String(m.identity.tmdbId) === tmdbId,
      );
      const seerr = mockSeerrAvailability(state);
      const downloadPercent = seerr.downloadProgress
        ? Math.max(
            0,
            Math.min(
              99,
              Math.floor(
                ((seerr.downloadProgress.totalBytes - seerr.downloadProgress.bytesLeft) /
                  seerr.downloadProgress.totalBytes) *
                  100,
              ),
            ),
          )
        : null;
      return {
        id: i + 1,
        mediaType: (mediaType === "tv" ? "tv" : "movie") as "movie" | "tv",
        tmdbId: Number(tmdbId),
        title: media?.metadata.title ?? `Request ${tmdbId}`,
        year: media?.metadata.year,
        posterUrl: media?.metadata.posterUrl,
        status: seerr.requestStatus ?? "PENDING",
        mediaStatus: seerr.mediaStatus,
        createdAt: new Date(state.requestedAt).toISOString(),
        ...(downloadPercent != null ? { downloadPercent } : {}),
        playable: false,
      };
    });
    const filtered =
      opts?.mediaType && opts.mediaType !== "all"
        ? items.filter((i) => i.mediaType === opts.mediaType)
        : items;
    const skip = opts?.skip ?? 0;
    const take = opts?.take ?? 50;
    return { items: filtered.slice(skip, skip + take), total: filtered.length };
  }
}
