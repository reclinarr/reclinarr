import type { PlaybackSource } from "@reclinarr/shared";
import type { OfflineDownloadItem } from "./types";

/** Build a player source that reads a completed device download. */
export function offlinePlaybackSource(item: OfflineDownloadItem): PlaybackSource {
  if (!item.localUri) {
    throw new Error("Offline title has no local file");
  }
  return {
    provider: "jellyfin",
    delivery: { mode: "direct", url: item.localUri },
    directPlay: true,
    playMethod: "DirectPlay",
    hls: false,
    mimeType: "video/mp4",
    downloadComplete: true,
    resolvedIdentity: item.identity,
    itemId: item.identity.jellyfinItemId,
  };
}
