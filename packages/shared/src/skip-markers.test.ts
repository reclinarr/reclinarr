import { describe, expect, it } from "vitest";
import { activeSkipMarker, skipMarkerLabel } from "./skip-markers.js";

describe("activeSkipMarker", () => {
  const intro = { kind: "intro" as const, startSeconds: 10, endSeconds: 70 };
  const recap = { kind: "recap" as const, startSeconds: 0, endSeconds: 45 };

  it("returns null when markers are missing", () => {
    expect(activeSkipMarker(undefined, 20)).toBeNull();
    expect(activeSkipMarker([], 20)).toBeNull();
  });

  it("matches intro while playhead is inside the range", () => {
    expect(activeSkipMarker([intro], 10)?.kind).toBe("intro");
    expect(activeSkipMarker([intro], 40)?.kind).toBe("intro");
    expect(activeSkipMarker([intro], 69.9)?.kind).toBe("intro");
  });

  it("hides once playhead reaches the end", () => {
    expect(activeSkipMarker([intro], 70)).toBeNull();
    expect(activeSkipMarker([intro], 9.9)).toBeNull();
  });

  it("prefers recap when both overlap", () => {
    expect(activeSkipMarker([intro, recap], 20)?.kind).toBe("recap");
  });
});

describe("skipMarkerLabel", () => {
  it("labels intro and recap", () => {
    expect(skipMarkerLabel("intro")).toBe("Skip Intro");
    expect(skipMarkerLabel("recap")).toBe("Skip Recap");
  });
});
