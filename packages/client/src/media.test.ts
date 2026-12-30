import { describe, expect, it } from "vitest";
import type { Media } from "@reclinarr/shared";
import {
  actionLabel,
  canPlayMedia,
  cardBadge,
  isUpcomingMedia,
  gateIptvMedia,
  primaryAction,
  requestProgressLabel,
} from "./media.js";
import { saveIptvEnabled } from "./iptv-pref.js";
import { memoryStorage } from "./storage.js";

describe("media actions", () => {
  const media = (preferredAction: Media["preferredAction"]): Media => ({
    identity: { mediaType: "movie", tmdbId: 1 }, metadata: { title: "Movie" }, availability: [], preferredAction,
  });

  it("distinguishes on-demand playback from locally ready playback", async () => {
    await saveIptvEnabled(true, memoryStorage());
    expect(actionLabel(media("PLAY_IPTV"))).toBe("▶ Play on demand");
    expect(cardBadge(media("PLAY_IPTV"))).toBe("On demand");
    expect(cardBadge(media("PLAY_CACHE"))).toBe("Ready to play");
    expect(cardBadge(media("PLAY_JELLYFIN"))).toBe("Ready to play");
  });

  it("walks the primary action from Request through download progress", async () => {
    await saveIptvEnabled(true, memoryStorage());
    const withSeerr = (seerr: Partial<Extract<Media["availability"][number], { provider: "seerr" }>>): Media => ({
      ...media("NONE"),
      availability: [{ provider: "seerr", requestable: false, ...seerr }],
    });
    expect(primaryAction(media("PLAY_IPTV"))).toMatchObject({ kind: "play", label: "Play on demand" });
    expect(primaryAction(media("REQUEST"))).toMatchObject({ kind: "request", label: "Request" });
    expect(primaryAction(withSeerr({ requestStatus: "PENDING", mediaStatus: "PENDING" }))).toMatchObject({
      kind: "requested",
      label: "Requested",
      progress: null,
    });
    expect(primaryAction(withSeerr({ requestStatus: "APPROVED", mediaStatus: "PROCESSING" }))).toMatchObject({
      kind: "requested",
      label: "Queued",
    });
    expect(
      primaryAction(
        withSeerr({ mediaStatus: "PROCESSING", downloadProgress: { totalBytes: 1000, bytesLeft: 580 } }),
      ),
    ).toMatchObject({ kind: "downloading", label: "Downloading 42%", progress: 42 });
    expect(primaryAction(withSeerr({ mediaStatus: "AVAILABLE" }))).toMatchObject({
      kind: "requested",
      label: "Almost ready",
      hint: "Downloaded · Waiting for library",
    });
    expect(cardBadge(withSeerr({ mediaStatus: "AVAILABLE" }))).toBe("Almost ready");
  });

  it("never treats requested or unavailable titles as playable", async () => {
    await saveIptvEnabled(true, memoryStorage());
    expect(canPlayMedia(media("REQUEST"))).toBe(false);
    expect(canPlayMedia(media("NONE"))).toBe(false);
    expect(canPlayMedia(media("PLAY_IPTV"))).toBe(true);
  });

  it("uses Remind Me labels for future-dated titles", () => {
    const upcoming: Media = {
      identity: { mediaType: "movie", tmdbId: 9 },
      metadata: { title: "Future", releaseDate: "2099-01-01" },
      availability: [{ provider: "seerr", requestable: true, mediaStatus: "UNKNOWN" }],
      preferredAction: "REQUEST",
    };
    expect(isUpcomingMedia(upcoming)).toBe(true);
    expect(primaryAction(upcoming)).toMatchObject({ kind: "request", label: "Remind Me" });
    expect(cardBadge(upcoming)).toBe("Remind Me");
    expect(
      primaryAction({
        ...upcoming,
        preferredAction: "NONE",
        availability: [
          { provider: "seerr", requestable: false, requestStatus: "PENDING", mediaStatus: "PENDING" },
        ],
      }),
    ).toMatchObject({ kind: "requested", label: "Reminded" });
  });

  it("labels request-list rows with progress and playable state", () => {
    expect(requestProgressLabel({ status: "PENDING", mediaStatus: "PENDING" })).toBe("Requested");
    expect(requestProgressLabel({ status: "APPROVED", mediaStatus: "PROCESSING" })).toBe("Queued");
    expect(
      requestProgressLabel({ status: "APPROVED", mediaStatus: "PROCESSING", downloadPercent: 42 }),
    ).toBe("Downloading 42%");
    expect(requestProgressLabel({ status: "COMPLETED", mediaStatus: "AVAILABLE" })).toBe(
      "Almost ready",
    );
    expect(
      requestProgressLabel({ status: "COMPLETED", mediaStatus: "AVAILABLE", playable: true }),
    ).toBe("Ready to play");
  });

  it("strips on-demand IPTV when the Settings toggle is off", async () => {
    const storage = memoryStorage();
    await saveIptvEnabled(false, storage);
    const iptvOnly: Media = {
      ...media("PLAY_IPTV"),
      availability: [
        {
          provider: "dispatcharr",
          available: true,
          canPlay: true,
          uuid: "00000000-0000-0000-0000-000000000001",
          candidates: [],
        },
        { provider: "seerr", requestable: true },
      ],
    };
    expect(canPlayMedia(iptvOnly)).toBe(false);
    expect(primaryAction(iptvOnly)).toMatchObject({ kind: "request", label: "Request" });
    expect(cardBadge(iptvOnly)).toBe("Request");
    expect(gateIptvMedia(iptvOnly).preferredAction).toBe("REQUEST");
    await saveIptvEnabled(true, storage);
  });
});
