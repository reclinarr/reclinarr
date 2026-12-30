import type {
  EpgProgramme,
  LiveChannel,
  LiveChannelGroup,
  LiveNowNext,
  Media,
  MediaIdentity,
  MediaType,
  PlaybackSource,
  ProviderCapabilities,
  ProviderHealth,
  TmdbLanguageReference,
} from "@reclinarr/shared";

export interface MediaProvider {
  id: string;
  capabilities(): ProviderCapabilities;
  health(): Promise<ProviderHealth>;
}

export interface LibraryProvider extends MediaProvider {
  getContinueWatching(userContext: UserContext): Promise<Media[]>;
  getNextUp(userContext: UserContext): Promise<Media[]>;
  getRecentlyAdded(userContext: UserContext): Promise<Media[]>;
  getByJellyfinItemId(userContext: UserContext, itemId: string): Promise<Media | null>;
  findByTmdb(
    userContext: UserContext,
    tmdbId: number,
    mediaType: MediaType,
  ): Promise<Media | null>;
  /** Episode rows for a Jellyfin series item id (SxxExx). */
  listEpisodesForSeries?(userContext: UserContext, seriesItemId: string): Promise<Media[]>;
  /** TMDb identity of every playable movie and series the user can see. */
  listLibraryTitles(
    userContext: UserContext,
  ): Promise<Array<{ mediaType: "movie" | "tv"; tmdbId: number }>>;
  /** Browse library movies/series (paginated). */
  listLibrary?(
    userContext: UserContext,
    opts: {
      mediaType: "movie" | "tv";
      startIndex?: number;
      limit?: number;
      search?: string;
      sortBy?: string;
    },
  ): Promise<{ items: Media[]; total: number }>;
}

export interface PlaybackProvider extends MediaProvider {
  resolvePlayback(
    userContext: UserContext,
    identity: MediaIdentity,
    opts?: {
      /** Resume / scrub offset — passed to Jellyfin as StartTimeTicks for HLS transcode. */
      startPositionSeconds?: number;
      audioStreamIndex?: number;
      /** ISO language to select when the file has a matching audio stream. */
      preferredAudioLanguage?: string;
      /** Optional client-measured throughput cap (bits/s). */
      maxStreamingBitrate?: number;
      /** Cap transcode/DirectPlay height (quality ladder). */
      maxHeight?: number | null;
      /** Session quality for ladder metadata on the PlaybackSource. */
      videoQuality?: "auto" | "2160" | "1080" | "720" | "480";
      /** Settings default max — caps availableQualities. */
      settingsMaxQuality?: "auto" | "2160" | "1080" | "720" | "480";
      /**
       * Client capability profile. `ios`/`android` prefer DirectPlay/DirectStream
       * (single URL) so native players are not stuck on HLS segment auth.
       */
      deviceProfile?: "web" | "ios" | "android";
      /**
       * Prefer a single progressive file URL (DirectPlay / DirectStream) for
       * device offline downloads — never HLS playlists.
       */
      forOfflineDownload?: boolean;
    },
  ): Promise<PlaybackSource | null>;
  reportProgress(
    userContext: UserContext,
    input: {
      itemId: string;
      positionSeconds: number;
      isPaused?: boolean;
      playSessionId?: string;
      mediaSourceId?: string;
      playMethod?: "DirectPlay" | "DirectStream" | "Transcode";
      event: "start" | "progress" | "stopped";
    },
  ): Promise<void>;
}

export interface DiscoveryProvider extends MediaProvider {
  discoverTrending(opts?: { page?: number; mediaType?: "movie" | "tv" }): Promise<Media[]>;
  discoverMovies?(opts?: { page?: number; genreId?: number }): Promise<Media[]>;
  discoverTv?(opts?: { page?: number; genreId?: number }): Promise<Media[]>;
  /** Seerr `/discover/movies/upcoming` — Coming Soon movies. */
  discoverUpcomingMovies?(opts?: { page?: number }): Promise<Media[]>;
  /** Seerr `/discover/tv/upcoming` — Coming Soon series. */
  discoverUpcomingTv?(opts?: { page?: number }): Promise<Media[]>;
  search(query: string, opts?: { page?: number }): Promise<Media[]>;
  getDetails?(mediaType: "movie" | "tv", tmdbId: number): Promise<Media | null>;
  /** Similar / related titles (More Like This). */
  getSimilar?(mediaType: "movie" | "tv", tmdbId: number, opts?: { page?: number }): Promise<Media[]>;
}

export interface MediaRequestSummary {
  id: number;
  mediaType: "movie" | "tv";
  tmdbId?: number;
  title: string;
  year?: number;
  posterUrl?: string;
  status: string;
  mediaStatus?: string;
  createdAt?: string;
  is4k?: boolean;
  /**
   * Seerr Radarr/Sonarr queue percent when known (0–99).
   * Filled by API enrichment for in-flight requests.
   */
  downloadPercent?: number | null;
  /** True when Jellyfin can already play this title in Reclinarr. */
  playable?: boolean;
}

export interface RequestProvider extends MediaProvider {
  getRequestAvailability(identity: MediaIdentity): Promise<Media["availability"][number] | null>;
  /** The Seerr account imported for this Jellyfin user, or null when there is none. */
  seerrUserIdForJellyfin(jellyfinUserId: string): Promise<number | null>;
  /** Runs as `asUser`, so that Seerr account's permissions, quotas and 4K rights apply. */
  requestMedia(
    identity: MediaIdentity,
    opts: { asUser: number; seasons?: number[] | "all"; is4k?: boolean },
  ): Promise<void>;
  listRequests?(opts: {
    asUser: number;
    take?: number;
    skip?: number;
    filter?: string;
    mediaType?: "movie" | "tv" | "all";
  }): Promise<{ items: MediaRequestSummary[]; total: number }>;
}

export interface VodLookupOptions {
  titleHint?: string;
  yearHint?: number;
  /** Known Dispatcharr row id (SQLite index) — skips catalogue search when still valid. */
  dispatcharrId?: number;
  preferredLanguages?: string[];
  /**
   * TMDb title + original language. Required for untagged IPTV copies to be
   * offered at all; without it only explicitly tagged copies qualify.
   */
  reference?: TmdbLanguageReference;
}

export interface VodProvider extends MediaProvider {
  findVodByTmdb(
    tmdbId: number,
    mediaType: "movie" | "tv",
    opts?: VodLookupOptions,
  ): Promise<Media | null>;
  listEpisodesForSeries?(
    seriesId: number,
    opts?: { seriesTmdbId?: number },
  ): Promise<Media[]>;
  resolveVodPlayback?(identity: MediaIdentity): Promise<PlaybackSource | null>;
}

export interface LiveTvProvider extends MediaProvider {
  listChannelGroups(): Promise<LiveChannelGroup[]>;
  listChannels(opts?: {
    groupId?: string;
    search?: string;
    page?: number;
    pageSize?: number;
    favouritesOnly?: boolean;
    favouriteUuids?: string[];
    /** Default: number then name. */
    sort?: "number" | "name" | "name_desc";
  }): Promise<{ items: LiveChannel[]; total: number }>;
  getChannel?(uuid: string): Promise<LiveChannel | null>;
  getNowNext(channelUuids: string[]): Promise<LiveNowNext[]>;
  getGuideWindow(opts: {
    start: string;
    end: string;
  }): Promise<EpgProgramme[]>;
  resolveLivePlayback(channelUuid: string): Promise<PlaybackSource | null>;
}

// Phase 5 — resolve AcquisitionSource from identity
export type AcquisitionSourceProvider = MediaProvider;

export interface UserContext {
  jellyfinUserId: string;
  jellyfinAccessToken: string;
  deviceId: string;
  deviceName: string;
}

export const JELLYFIN_CAPABILITIES: ProviderCapabilities = {
  library: true,
  playback: true,
  progress: true,
  transcoding: true,
  discovery: false,
  request: false,
  vod: false,
  liveTv: false,
  epg: false,
  acquisitionSource: false,
};

export const SEERR_CAPABILITIES: ProviderCapabilities = {
  library: false,
  playback: false,
  progress: false,
  transcoding: false,
  discovery: true,
  request: true,
  vod: false,
  liveTv: false,
  epg: false,
  acquisitionSource: false,
};

export const BAZARR_CAPABILITIES: ProviderCapabilities = {
  library: false,
  playback: false,
  progress: false,
  transcoding: false,
  discovery: false,
  request: false,
  vod: false,
  liveTv: false,
  epg: false,
  acquisitionSource: false,
};

export const DISPATCHARR_CAPABILITIES: ProviderCapabilities = {
  library: false,
  playback: true,
  progress: false,
  transcoding: false,
  discovery: false,
  request: false,
  vod: true,
  liveTv: true,
  epg: true,
  acquisitionSource: true,
};
