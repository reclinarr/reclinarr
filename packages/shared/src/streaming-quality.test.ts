import { describe, expect, it } from "vitest";
import {
  availableVideoQualities,
  resolveSessionQuality,
  streamingCapsForQuality,
  videoQualityMaxBitrate,
} from "./streaming-quality.js";

describe("availableVideoQualities", () => {
  it("includes Auto and rungs up to the source height", () => {
    const ids = availableVideoQualities({ sourceHeight: 1080 }).map((q) => q.id);
    expect(ids).toEqual(["auto", "1080", "720", "480"]);
  });

  it("caps the ladder by Settings max", () => {
    const ids = availableVideoQualities({
      sourceHeight: 2160,
      settingsMax: "720",
    }).map((q) => q.id);
    expect(ids).toEqual(["auto", "720", "480"]);
  });
});

describe("resolveSessionQuality", () => {
  it("keeps Auto", () => {
    expect(
      resolveSessionQuality({
        requested: "auto",
        settingsMax: "1080",
        sourceHeight: 2160,
      }),
    ).toBe("auto");
  });

  it("never exceeds Settings or media", () => {
    expect(
      resolveSessionQuality({
        requested: "2160",
        settingsMax: "1080",
        sourceHeight: 2160,
      }),
    ).toBe("1080");
    expect(
      resolveSessionQuality({
        requested: "1080",
        settingsMax: "auto",
        sourceHeight: 720,
      }),
    ).toBe("720");
  });
});

describe("streamingCapsForQuality", () => {
  it("uses the probe under the media rung for Auto", () => {
    const caps = streamingCapsForQuality({
      quality: "auto",
      probedBitrate: 5_000_000,
      sourceHeight: 2160,
    });
    expect(caps.maxHeight).toBe(2160);
    expect(caps.maxStreamingBitrate).toBe(5_000_000);
  });

  it("locks a rung bitrate and still respects a slower probe", () => {
    const locked = streamingCapsForQuality({
      quality: "1080",
      probedBitrate: 3_000_000,
      sourceHeight: 2160,
    });
    expect(locked.maxHeight).toBe(1080);
    expect(locked.maxStreamingBitrate).toBe(3_000_000);
    expect(videoQualityMaxBitrate("1080")).toBeGreaterThan(3_000_000);
  });
});
