import { resolvePreferredAction, type Media } from "@reclinarr/shared";
import { getIptvEnabled } from "./iptv-pref.js";

type IptvGatable = {
  availability: Media["availability"];
  preferredAction: Media["preferredAction"];
};

/** Strip Dispatcharr/IPTV availability and recompute preferredAction. */
export function withoutIptvAvailability<T extends IptvGatable>(item: T): T {
  const availability = item.availability.filter((a) => a.provider !== "dispatcharr");
  if (availability.length === item.availability.length) {
    if (item.preferredAction !== "PLAY_IPTV") return item;
    return { ...item, preferredAction: resolvePreferredAction(availability) };
  }
  return {
    ...item,
    availability,
    preferredAction: resolvePreferredAction(availability),
  };
}

/** Apply the Settings Live TV / IPTV toggle to a media or episode row. */
export function gateIptvMedia<T extends IptvGatable>(item: T): T {
  return getIptvEnabled() ? item : withoutIptvAvailability(item);
}

export function mediaHref(media: Media): string | null {
  const { jellyfinItemId, jellyfinSeriesId, tmdbId, mediaType } = media.identity;
  // Netflix-style: episode cards link to the series details page.
  if (mediaType === "episode") {
    if (jellyfinSeriesId) {
      return `/media/jellyfin/${encodeURIComponent(jellyfinSeriesId)}`;
    }
    if (tmdbId) return `/media/tv/${tmdbId}`;
    if (jellyfinItemId) {
      return `/media/jellyfin/${encodeURIComponent(jellyfinItemId)}`;
    }
    return null;
  }
  if (tmdbId && (mediaType === "movie" || mediaType === "tv")) {
    return `/media/${mediaType}/${tmdbId}`;
  }
  if (jellyfinItemId) {
    return `/media/jellyfin/${encodeURIComponent(jellyfinItemId)}`;
  }
  return null;
}

function playableAction(action: Media["preferredAction"]): boolean {
  if (action === "PLAY_JELLYFIN" || action === "PLAY_CACHE") return true;
  return getIptvEnabled() && action === "PLAY_IPTV";
}

export function canPlayMedia(
  media: Pick<Media, "preferredAction"> & Partial<Pick<Media, "availability">>,
): boolean {
  if (!getIptvEnabled()) {
    if (media.availability) {
      return playableAction(
        withoutIptvAvailability({
          availability: media.availability,
          preferredAction: media.preferredAction,
        }).preferredAction,
      );
    }
    return media.preferredAction === "PLAY_JELLYFIN" || media.preferredAction === "PLAY_CACHE";
  }
  return playableAction(media.preferredAction);
}

/** YYYY-MM-DD (or ISO datetime) → calendar day in UTC for upcoming comparisons. */
function calendarDayUtc(iso: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(iso.trim());
  return m?.[1] ?? null;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * True when TMDb release / first-air date is strictly after today (UTC date).
 * Used for Coming Soon rails and Netflix-like "Remind Me" labeling.
 */
export function isUpcomingMedia(media: Pick<Media, "metadata">): boolean {
  const raw = media.metadata.releaseDate || media.metadata.airDate;
  if (!raw) return false;
  const day = calendarDayUtc(raw);
  return Boolean(day && day > todayUtc());
}

export function formatRuntime(minutes?: number): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h <= 0) return `${m}m`;
  if (m <= 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function resumePositionSeconds(media: Media): number | undefined {
  for (const a of media.availability) {
    if (
      (a.provider === "jellyfin" || a.provider === "dispatcharr" || a.provider === "cache") &&
      "positionSeconds" in a &&
      typeof a.positionSeconds === "number" &&
      a.positionSeconds > 30
    ) {
      return a.positionSeconds;
    }
  }
  return undefined;
}

/** Percent from Seerr queue byte totals. */
export function downloadPercentFromBytes(
  progress: { totalBytes: number; bytesLeft: number } | null | undefined,
): number | null {
  if (!progress || progress.totalBytes <= 0) return null;
  const done = progress.totalBytes - progress.bytesLeft;
  return Math.max(0, Math.min(99, Math.floor((done / progress.totalBytes) * 100)));
}

/** Percent of the Seerr (Radarr/Sonarr) download that has landed, or null when nothing is queued. */
export function requestDownloadPercent(media: Pick<Media, "availability">): number | null {
  const seerr = media.availability.find((a) => a.provider === "seerr");
  const progress = seerr?.provider === "seerr" ? seerr.downloadProgress : undefined;
  return downloadPercentFromBytes(progress);
}

export type PrimaryActionKind = "play" | "request" | "requested" | "downloading" | "none";

export interface PrimaryAction {
  kind: PrimaryActionKind;
  /** Button label without the ▶ glyph. */
  label: string;
  /** Download percent for `downloading` (null while the size is unknown). */
  progress: number | null;
  /** One-line explanation of where playback/download comes from. */
  hint: string;
}

/**
 * Single source of truth for the hero/details primary button:
 * library/cache → Play, IPTV → Play on demand, otherwise Request via Seerr,
 * then Requested → Downloading n% until the library picks it up.
 */
export function primaryAction(media: Media): PrimaryAction {
  media = gateIptvMedia(media);
  const resume = resumePositionSeconds(media) != null;
  switch (media.preferredAction) {
    case "PLAY_JELLYFIN":
    case "PLAY_CACHE":
      return { kind: "play", label: resume ? "Resume" : "Play", progress: null, hint: "Ready to play" };
    case "PLAY_IPTV": {
      const percent = requestDownloadPercent(media);
      return {
        kind: "play",
        label: resume ? "Resume on demand" : "Play on demand",
        progress: null,
        hint: percent != null ? `Library copy ${percent}% downloaded` : "",
      };
    }
    case "REQUEST": {
      const upcoming = isUpcomingMedia(media);
      return {
        kind: "request",
        label: upcoming ? "Remind Me" : "Request",
        progress: null,
        hint: upcoming
          ? "Coming soon · We'll notify you when it's ready to play"
          : "Not available on demand · Request it for download",
      };
    }
  }
  const seerr = media.availability.find((a) => a.provider === "seerr");
  if (seerr?.provider === "seerr") {
    const upcoming = isUpcomingMedia(media);
    const percent = requestDownloadPercent(media);
    if (percent != null) {
      return { kind: "downloading", label: `Downloading ${percent}%`, progress: percent, hint: "Requested · Downloading" };
    }
    if (seerr.requestStatus === "PENDING" || (seerr.mediaStatus === "PENDING" && seerr.requestStatus !== "APPROVED")) {
      return {
        kind: "requested",
        label: upcoming ? "Reminded" : "Requested",
        progress: null,
        hint: upcoming
          ? "Remind Me · Waiting for release"
          : "Requested · Waiting for approval",
      };
    }
    if (seerr.mediaStatus === "PROCESSING" || seerr.requestStatus === "APPROVED") {
      return {
        kind: "requested",
        label: upcoming ? "Reminded" : "Queued",
        progress: null,
        hint: upcoming
          ? "Remind Me · Looking for a release"
          : "Requested · Looking for a release",
      };
    }
    // Seerr already marked the title available, but Jellyfin hasn't indexed it yet —
    // keep this as an in-flight request so details/home keep polling until Play appears.
    if (seerr.mediaStatus === "AVAILABLE" || seerr.mediaStatus === "PARTIALLY_AVAILABLE") {
      return {
        kind: "requested",
        label: "Almost ready",
        progress: null,
        hint: "Downloaded · Waiting for library",
      };
    }
  }
  return { kind: "none", label: actionLabel(media), progress: null, hint: "" };
}

export function actionLabel(media: Media): string {
  media = gateIptvMedia(media);
  switch (media.preferredAction) {
    case "PLAY_JELLYFIN":
    case "PLAY_CACHE": {
      return resumePositionSeconds(media) != null ? "▶ Resume" : "▶ Play";
    }
    case "PLAY_IPTV": {
      if (resumePositionSeconds(media) != null) {
        return "▶ Resume on demand";
      }
      return "▶ Play on demand";
    }
    case "REQUEST":
      return isUpcomingMedia(media) ? "＋ Remind Me" : "＋ Request";
    default: {
      const iptv = media.availability.find((a) => a.provider === "dispatcharr");
      if (iptv?.available && !iptv.canPlay) {
        return "On IPTV";
      }
      const percent = requestDownloadPercent(media);
      if (percent != null) return `Downloading ${percent}%`;
      const seerr = media.availability.find((a) => a.provider === "seerr");
      if (seerr?.mediaStatus === "PENDING" || seerr?.requestStatus === "PENDING") {
        return isUpcomingMedia(media) ? "Reminded" : "Requested";
      }
      if (seerr?.mediaStatus === "PROCESSING" || seerr?.requestStatus === "APPROVED") {
        return "Processing";
      }
      if (seerr?.mediaStatus === "AVAILABLE" || seerr?.mediaStatus === "PARTIALLY_AVAILABLE") {
        return "Almost ready";
      }
      return "Unavailable";
    }
  }
}

/** Poster chip for discovery rails — Request when requestable and not on IPTV. */
export function cardBadge(media: Media): string | undefined {
  media = gateIptvMedia(media);
  if (media.preferredAction === "PLAY_JELLYFIN" || media.preferredAction === "PLAY_CACHE") return "Ready to play";
  if (media.preferredAction === "PLAY_IPTV") return "On demand";
  const percent = requestDownloadPercent(media);
  if (percent != null) return `Downloading ${percent}%`;
  const seerr = media.availability.find((a) => a.provider === "seerr");
  const upcoming = isUpcomingMedia(media);
  if (seerr?.mediaStatus === "PENDING" || seerr?.requestStatus === "PENDING") {
    return upcoming ? "Reminded" : "Requested";
  }
  if (seerr?.mediaStatus === "PROCESSING" || seerr?.requestStatus === "APPROVED") {
    return upcoming ? "Reminded" : "Processing";
  }
  if (seerr?.mediaStatus === "AVAILABLE" || seerr?.mediaStatus === "PARTIALLY_AVAILABLE") {
    return "Almost ready";
  }
  const onIptv = media.availability.some((a) => a.provider === "dispatcharr" && a.available);
  if (media.preferredAction === "REQUEST" && !onIptv) {
    return upcoming ? "Remind Me" : "Request";
  }
  return undefined;
}

/** Friendly request-list / rail label from Seerr request + media status (+ optional %). */
export function requestProgressLabel(opts: {
  status: string;
  mediaStatus?: string;
  downloadPercent?: number | null;
  playable?: boolean;
}): string {
  if (opts.playable) return "Ready to play";
  if (opts.downloadPercent != null) return `Downloading ${opts.downloadPercent}%`;
  const status = opts.status.toUpperCase();
  const media = (opts.mediaStatus ?? "").toUpperCase();
  if (status === "DECLINED") return "Declined";
  if (status === "FAILED") return "Failed";
  if (media === "AVAILABLE" || media === "PARTIALLY_AVAILABLE" || status === "COMPLETED") {
    return "Almost ready";
  }
  if (media === "PROCESSING" || status === "APPROVED") return "Queued";
  if (media === "PENDING" || status === "PENDING") return "Requested";
  return opts.mediaStatus || opts.status;
}

