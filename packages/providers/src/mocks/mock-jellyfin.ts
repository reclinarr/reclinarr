import type {
  Media,
  MediaIdentity,
  PlaybackSource,
  ProviderHealth,
  WatchProfile,
} from "@reclinarr/shared";
import { availableVideoQualities, resolvePreferredAction } from "@reclinarr/shared";
import type { LibraryProvider, PlaybackProvider, UserContext } from "../types.js";
import { JELLYFIN_CAPABILITIES } from "../types.js";
import { createHash } from "node:crypto";

const library: Media[] = [
  {
    identity: { jellyfinItemId: "jf-zootopia", tmdbId: 269149, mediaType: "movie" },
    metadata: {
      title: "Zootopia",
      year: 2016,
      overview: "In a city of anthropomorphic animals...",
      posterUrl: undefined,
    },
    availability: [
      {
        provider: "jellyfin",
        available: true,
        itemId: "jf-zootopia",
        canPlay: true,
        qualityLabel: "1080p",
        // Keep resume near the start so short mock samples don't seek past EOF.
        positionSeconds: 12,
        durationSeconds: 6500,
      },
    ],
    preferredAction: "PLAY_JELLYFIN",
  },
  {
    identity: { jellyfinItemId: "jf-home-video", mediaType: "other" },
    metadata: {
      title: "Family Vacation 2019",
      overview: "Unidentified home video — no TMDb id.",
    },
    availability: [
      {
        provider: "jellyfin",
        available: true,
        itemId: "jf-home-video",
        canPlay: true,
      },
    ],
    preferredAction: "PLAY_JELLYFIN",
  },
  {
    identity: {
      jellyfinItemId: "jf-mrrobot-s01e01",
      tmdbId: 62560,
      mediaType: "episode",
      seasonNumber: 1,
      episodeNumber: 1,
    },
    metadata: {
      title: "Mr. Robot S1E1",
      year: 2015,
      overview: "eps1.0_hellofriend.mov",
    },
    availability: [
      {
        provider: "jellyfin",
        available: true,
        itemId: "jf-mrrobot-s01e01",
        canPlay: true,
        positionSeconds: 18,
        durationSeconds: 3600,
      },
    ],
    preferredAction: "PLAY_JELLYFIN",
  },
  {
    identity: {
      jellyfinItemId: "jf-mrrobot-s01e02",
      tmdbId: 62560,
      mediaType: "episode",
      seasonNumber: 1,
      episodeNumber: 2,
    },
    metadata: {
      title: "Mr. Robot S1E2",
      year: 2015,
      overview: "eps1.1_ones-and-zer0es.mpeg",
    },
    availability: [
      {
        provider: "jellyfin",
        available: true,
        itemId: "jf-mrrobot-s01e02",
        canPlay: true,
        positionSeconds: 0,
        durationSeconds: 3600,
      },
    ],
    preferredAction: "PLAY_JELLYFIN",
  },
];

for (const m of library) {
  m.preferredAction = resolvePreferredAction(m.availability);
}

export class MockJellyfinProvider implements LibraryProvider, PlaybackProvider {
  readonly id = "jellyfin";

  capabilities() {
    return JELLYFIN_CAPABILITIES;
  }

  async health(): Promise<ProviderHealth> {
    return { id: this.id, status: "ok", message: "mock", capabilities: this.capabilities() };
  }

  async isAdministrator(): Promise<boolean> {
    return false;
  }

  async isTokenValid(): Promise<boolean> {
    return true;
  }

  async logout(): Promise<void> {}

  async listPublicUsers(): Promise<WatchProfile[]> {
    return [
      { id: "mock-demo", name: "Demo", hasPassword: true, kids: false },
      { id: "mock-alex", name: "Alex", hasPassword: true, kids: false },
      { id: "mock-kids", name: "Kids", hasPassword: false, kids: true },
    ];
  }

  async authenticate(input?: { username?: string }) {
    const username = (input?.username ?? "Demo").trim() || "Demo";
    const userId = `mock-${createHash("sha256").update(username.toLowerCase()).digest("hex").slice(0, 12)}`;
    return {
      userId,
      username,
      accessToken: `mock-token-${userId}`,
      serverId: "mock-server",
    };
  }

  async getContinueWatching(_ctx: UserContext): Promise<Media[]> {
    return library.filter((m) =>
      m.availability.some(
        (a) => a.provider === "jellyfin" && (a.positionSeconds ?? 0) > 0,
      ),
    );
  }

  async getNextUp(_ctx: UserContext): Promise<Media[]> {
    return [];
  }

  async getRecentlyAdded(_ctx: UserContext): Promise<Media[]> {
    return library;
  }

  async listLibrary(
    _ctx: UserContext,
    opts: {
      mediaType: "movie" | "tv";
      startIndex?: number;
      limit?: number;
      search?: string;
    },
  ): Promise<{ items: Media[]; total: number }> {
    let items = library.filter((m) =>
      opts.mediaType === "movie"
        ? m.identity.mediaType === "movie"
        : m.identity.mediaType === "tv" || m.identity.mediaType === "episode",
    );
    if (opts.search?.trim()) {
      const q = opts.search.trim().toLowerCase();
      items = items.filter((m) => m.metadata.title.toLowerCase().includes(q));
    }
    const start = opts.startIndex ?? 0;
    const limit = opts.limit ?? 48;
    return { items: items.slice(start, start + limit), total: items.length };
  }

  async listLibraryTitles(_ctx: UserContext) {
    return library.flatMap(({ identity: { mediaType, tmdbId } }) => {
      if (tmdbId == null || mediaType === "other") return [];
      // Mock episodes carry their series' TMDb id.
      return [{ mediaType: mediaType === "movie" ? ("movie" as const) : ("tv" as const), tmdbId }];
    });
  }

  async getByJellyfinItemId(_ctx: UserContext, itemId: string): Promise<Media | null> {
    return library.find((m) => m.identity.jellyfinItemId === itemId) ?? null;
  }

  async findByTmdb(_ctx: UserContext, tmdbId: number): Promise<Media | null> {
    return library.find((m) => m.identity.tmdbId === tmdbId) ?? null;
  }

  async listEpisodesForSeries(_ctx: UserContext, seriesItemId: string): Promise<Media[]> {
    const seed = library.find((m) => m.identity.jellyfinItemId === seriesItemId);
    const tmdbId = seed?.identity.tmdbId;
    return library.filter(
      (m) =>
        m.identity.mediaType === "episode" &&
        (m.identity.jellyfinItemId === seriesItemId ||
          (tmdbId != null && m.identity.tmdbId === tmdbId) ||
          m.metadata.title.toLowerCase().includes("episode")),
    );
  }

  async resolvePlayback(
    _ctx: UserContext,
    identity: MediaIdentity,
    opts?: {
      startPositionSeconds?: number;
      audioStreamIndex?: number;
      preferredAudioLanguage?: string;
      maxStreamingBitrate?: number;
      maxHeight?: number | null;
      videoQuality?: "auto" | "2160" | "1080" | "720" | "480";
      settingsMaxQuality?: "auto" | "2160" | "1080" | "720" | "480";
      deviceProfile?: "web" | "ios" | "android";
    },
  ): Promise<PlaybackSource | null> {
    if (!identity.jellyfinItemId) return null;
    const media = library.find((m) => m.identity.jellyfinItemId === identity.jellyfinItemId);
    if (!media) return null;
    const saved =
      media.availability.find((a) => a.provider === "jellyfin")?.positionSeconds ?? 0;
    const durationSeconds =
      media.availability.find((a) => a.provider === "jellyfin")?.durationSeconds ?? 120;
    const audioTracks = [
      { index: 1, language: "en", label: "English" },
      { index: 2, language: "it", label: "Italian" },
    ];
    const preferred =
      opts?.audioStreamIndex ??
      (opts?.preferredAudioLanguage === "it"
        ? 2
        : opts?.preferredAudioLanguage === "en"
          ? 1
          : 1);
    const audioStreamIndex = audioTracks.some((track) => track.index === preferred)
      ? preferred
      : 1;
    const sourceHeight = 1080;
    const settingsMax = opts?.settingsMaxQuality ?? "auto";
    const selectedQuality = opts?.videoQuality ?? "auto";
    return {
      provider: "jellyfin",
      delivery: {
        mode: "direct",
        // Public sample asset so clients can exercise player chrome in mock mode.
        // audioStreamIndex is echoed so the player language picker can highlight selection.
        url: `https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4?audioStreamIndex=${audioStreamIndex}`,
      },
      directPlay: true,
      playMethod: "DirectPlay",
      hls: false,
      mimeType: "video/mp4",
      itemId: identity.jellyfinItemId,
      mediaSourceId: "mock",
      playSessionId: "mock-session",
      durationSeconds,
      startPositionSeconds:
        opts?.startPositionSeconds != null && opts.startPositionSeconds > 0
          ? opts.startPositionSeconds
          : saved,
      audioTracks,
      subtitles: [
        {
          index: 0,
          language: "en",
          label: "English",
          url: "/api/playback/bazarr/subtitle/mock-en",
        },
        {
          index: 1,
          language: "it",
          label: "Italian",
          url: "/api/playback/bazarr/subtitle/mock-it",
        },
      ],
      // Episodes get Skip Intro / Skip Recap markers so mock mode can exercise the chrome.
      ...(media.identity.mediaType === "episode"
        ? {
            skipMarkers: [
              { kind: "recap" as const, startSeconds: 0, endSeconds: 8 },
              { kind: "intro" as const, startSeconds: 8, endSeconds: 25 },
            ],
          }
        : {}),
      sourceHeight,
      selectedQuality,
      availableQualities: availableVideoQualities({ sourceHeight, settingsMax }),
    };
  }

  async reportProgress(): Promise<void> {
    // no-op
  }

  async hideFromContinueWatching(): Promise<boolean> {
    return true;
  }

  async refreshLibrary(): Promise<void> {
    // no-op
  }

  async notifyLibraryPathsUpdated(): Promise<void> {
    // no-op
  }
}
