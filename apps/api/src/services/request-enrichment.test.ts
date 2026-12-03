import { describe, expect, it, vi } from "vitest";
import type { MediaRequestSummary } from "@reclinarr/providers";
import { enrichRequestSummaries } from "./request-enrichment.js";

function summary(partial: Partial<MediaRequestSummary> & Pick<MediaRequestSummary, "id" | "title">): MediaRequestSummary {
  return {
    mediaType: "movie",
    status: "APPROVED",
    mediaStatus: "PROCESSING",
    tmdbId: 550,
    ...partial,
  };
}

describe("enrichRequestSummaries", () => {
  it("attaches download percent from Seerr details for in-flight rows", async () => {
    const getDetails = vi.fn(async () => ({
      identity: { tmdbId: 550, mediaType: "movie" as const },
      metadata: { title: "Fight Club" },
      availability: [
        {
          provider: "seerr" as const,
          requestable: false,
          mediaStatus: "PROCESSING",
          downloadProgress: { totalBytes: 1000, bytesLeft: 250 },
        },
      ],
      preferredAction: "NONE" as const,
    }));
    const findByTmdb = vi.fn(async () => null);
    const ctx = {
      seerr: { getDetails },
      jellyfin: { findByTmdb },
    } as unknown as Parameters<typeof enrichRequestSummaries>[0];

    const user = {
      jellyfinUserId: "u1",
      jellyfinAccessToken: "t",
      deviceId: "d",
      deviceName: "test",
    };
    const items = await enrichRequestSummaries(ctx, user, [
      summary({ id: 1, title: "Fight Club", status: "APPROVED", mediaStatus: "PROCESSING" }),
    ]);

    expect(getDetails).toHaveBeenCalledWith("movie", 550);
    expect(items[0]?.downloadPercent).toBe(75);
  });

  it("marks titles playable when Jellyfin can play them", async () => {
    const getDetails = vi.fn();
    const findByTmdb = vi.fn(async () => ({
      identity: { tmdbId: 550, mediaType: "movie" as const },
      metadata: { title: "Fight Club" },
      availability: [
        {
          provider: "jellyfin" as const,
          available: true,
          canPlay: true,
          itemId: "jf-1",
        },
      ],
      preferredAction: "PLAY_JELLYFIN" as const,
    }));
    const ctx = {
      seerr: { getDetails },
      jellyfin: { findByTmdb },
    } as unknown as Parameters<typeof enrichRequestSummaries>[0];

    const user = {
      jellyfinUserId: "u1",
      jellyfinAccessToken: "t",
      deviceId: "d",
      deviceName: "test",
    };
    const items = await enrichRequestSummaries(ctx, user, [
      summary({
        id: 2,
        title: "Fight Club",
        status: "COMPLETED",
        mediaStatus: "AVAILABLE",
      }),
    ]);

    expect(getDetails).not.toHaveBeenCalled();
    expect(findByTmdb).toHaveBeenCalled();
    expect(items[0]?.playable).toBe(true);
  });
});
