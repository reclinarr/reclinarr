import { z } from "zod";

/** User-facing max quality preference (Settings default + in-player override). */
export const VideoQualitySchema = z.enum(["auto", "2160", "1080", "720", "480"]);
export type VideoQuality = z.infer<typeof VideoQualitySchema>;

export const VIDEO_QUALITY_OPTIONS: readonly VideoQuality[] = [
  "auto",
  "2160",
  "1080",
  "720",
  "480",
] as const;

/** Fixed rungs excluding Auto — highest first. */
export const VIDEO_QUALITY_RUNGS: readonly Exclude<VideoQuality, "auto">[] = [
  "2160",
  "1080",
  "720",
  "480",
] as const;

export const VideoQualityOptionSchema = z.object({
  id: VideoQualitySchema,
  label: z.string(),
  /** Max output height Jellyfin may emit for this rung. Null for Auto. */
  maxHeight: z.number().int().positive().nullable(),
  /** Target MaxStreamingBitrate (bits/s). Null for Auto (uses bandwidth probe). */
  maxBitrate: z.number().int().positive().nullable(),
});
export type VideoQualityOption = z.infer<typeof VideoQualityOptionSchema>;

/** Bitrate targets aligned with typical Jellyfin / streaming ladders. */
const QUALITY_BITRATE: Record<Exclude<VideoQuality, "auto">, number> = {
  2160: 35_000_000,
  1080: 12_000_000,
  720: 6_000_000,
  480: 2_500_000,
};

const QUALITY_HEIGHT: Record<Exclude<VideoQuality, "auto">, number> = {
  2160: 2160,
  1080: 1080,
  720: 720,
  480: 480,
};

const QUALITY_LABEL: Record<VideoQuality, string> = {
  auto: "Auto",
  2160: "4K (2160p)",
  1080: "Full HD (1080p)",
  720: "HD (720p)",
  480: "SD (480p)",
};

export function videoQualityLabel(quality: VideoQuality): string {
  return QUALITY_LABEL[quality];
}

export function videoQualityMaxHeight(quality: VideoQuality): number | null {
  if (quality === "auto") return null;
  return QUALITY_HEIGHT[quality];
}

export function videoQualityMaxBitrate(quality: VideoQuality): number | null {
  if (quality === "auto") return null;
  return QUALITY_BITRATE[quality];
}

export function videoQualityOption(quality: VideoQuality): VideoQualityOption {
  return {
    id: quality,
    label: videoQualityLabel(quality),
    maxHeight: videoQualityMaxHeight(quality),
    maxBitrate: videoQualityMaxBitrate(quality),
  };
}

/** Map a source height to the highest rung that does not exceed it. */
export function qualityFromHeight(height: number | null | undefined): Exclude<VideoQuality, "auto"> {
  if (height == null || !Number.isFinite(height) || height <= 0) return "1080";
  if (height >= 2160) return "2160";
  if (height >= 1080) return "1080";
  if (height >= 720) return "720";
  return "480";
}

export function qualityHeightValue(quality: Exclude<VideoQuality, "auto">): number {
  return QUALITY_HEIGHT[quality];
}

/**
 * Ladder offered in the player: Auto plus rungs at or below both the media
 * source height and the user's Settings max (when that max is not Auto).
 */
export function availableVideoQualities(opts: {
  sourceHeight?: number | null;
  /** Settings default — caps the menu when not Auto. */
  settingsMax?: VideoQuality | null;
}): VideoQualityOption[] {
  const mediaCap = qualityFromHeight(opts.sourceHeight);
  const settings = opts.settingsMax ?? "auto";
  const settingsCap =
    settings === "auto" ? mediaCap : settings;
  const maxHeight = Math.min(qualityHeightValue(mediaCap), qualityHeightValue(settingsCap));

  const rungs = VIDEO_QUALITY_RUNGS.filter((q) => qualityHeightValue(q) <= maxHeight).map(
    videoQualityOption,
  );
  return [videoQualityOption("auto"), ...rungs];
}

/**
 * Effective cap for a playback session: never above Settings max or media height.
 * Locked rungs stay locked; Auto stays Auto (ABR) but bitrate/height caps still apply.
 */
export function resolveSessionQuality(opts: {
  requested: VideoQuality;
  settingsMax: VideoQuality;
  sourceHeight?: number | null;
}): VideoQuality {
  const mediaCap = qualityFromHeight(opts.sourceHeight);
  const settingsCap = opts.settingsMax === "auto" ? mediaCap : opts.settingsMax;
  const ceilingHeight = Math.min(qualityHeightValue(mediaCap), qualityHeightValue(settingsCap));

  if (opts.requested === "auto") return "auto";
  if (qualityHeightValue(opts.requested) <= ceilingHeight) return opts.requested;
  // Drop to the highest allowed rung.
  for (const rung of VIDEO_QUALITY_RUNGS) {
    if (qualityHeightValue(rung) <= ceilingHeight) return rung;
  }
  return "480";
}

/**
 * Combine bandwidth probe, Settings/session quality, and media limits into
 * the MaxStreamingBitrate (+ optional MaxHeight) sent to Jellyfin.
 */
export function streamingCapsForQuality(opts: {
  quality: VideoQuality;
  probedBitrate?: number | null;
  sourceHeight?: number | null;
  sourceBitrate?: number | null;
}): { maxStreamingBitrate: number; maxHeight: number | null } {
  const mediaHeight = opts.sourceHeight ?? null;
  const mediaBitrate =
    opts.sourceBitrate != null && opts.sourceBitrate > 0 ? opts.sourceBitrate : null;
  const probed =
    opts.probedBitrate != null && opts.probedBitrate > 0 ? opts.probedBitrate : null;

  if (opts.quality === "auto") {
    const heightCap = mediaHeight;
    const qualityBitrate = videoQualityMaxBitrate(qualityFromHeight(mediaHeight));
    let maxStreamingBitrate = probed ?? qualityBitrate ?? 8_000_000;
    if (qualityBitrate != null) maxStreamingBitrate = Math.min(maxStreamingBitrate, qualityBitrate);
    if (mediaBitrate != null) maxStreamingBitrate = Math.min(maxStreamingBitrate, mediaBitrate);
    return { maxStreamingBitrate, maxHeight: heightCap };
  }

  const rungBitrate = videoQualityMaxBitrate(opts.quality)!;
  const rungHeight = videoQualityMaxHeight(opts.quality)!;
  let maxStreamingBitrate = rungBitrate;
  // When locking a rung, still respect a slower connection so playback starts.
  if (probed != null) maxStreamingBitrate = Math.min(maxStreamingBitrate, probed);
  if (mediaBitrate != null) maxStreamingBitrate = Math.min(maxStreamingBitrate, mediaBitrate);
  const maxHeight =
    mediaHeight != null ? Math.min(rungHeight, mediaHeight) : rungHeight;
  return { maxStreamingBitrate, maxHeight };
}
