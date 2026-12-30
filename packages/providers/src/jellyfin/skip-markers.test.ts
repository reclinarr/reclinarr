import { describe, expect, it } from "vitest";
import {
  markersFromChapters,
  markersFromMediaSegments,
  resolveSkipMarkers,
} from "./skip-markers.js";

const TICKS = 10_000_000;

describe("markersFromMediaSegments", () => {
  it("maps Intro and Recap segments", () => {
    const markers = markersFromMediaSegments([
      { Type: "Recap", StartTicks: 0, EndTicks: 40 * TICKS },
      { Type: "Intro", StartTicks: 40 * TICKS, EndTicks: 100 * TICKS },
      { Type: "Outro", StartTicks: 1400 * TICKS, EndTicks: 1500 * TICKS },
    ]);
    expect(markers).toEqual([
      { kind: "recap", startSeconds: 0, endSeconds: 40 },
      { kind: "intro", startSeconds: 40, endSeconds: 100 },
    ]);
  });

  it("accepts Introduction alias", () => {
    expect(
      markersFromMediaSegments([{ Type: "Introduction", StartTicks: 0, EndTicks: 30 * TICKS }]),
    ).toEqual([{ kind: "intro", startSeconds: 0, endSeconds: 30 }]);
  });
});

describe("markersFromChapters", () => {
  it("uses IntroStart/IntroEnd pairs", () => {
    expect(
      markersFromChapters([
        { MarkerType: "IntroStart", StartPositionTicks: 5 * TICKS },
        { MarkerType: "IntroEnd", StartPositionTicks: 65 * TICKS },
      ]),
    ).toEqual([{ kind: "intro", startSeconds: 5, endSeconds: 65 }]);
  });

  it("uses named Previously On / Opening chapters", () => {
    const markers = markersFromChapters([
      { Name: "Previously On", StartPositionTicks: 0 },
      { Name: "Opening Credits", StartPositionTicks: 35 * TICKS },
      { Name: "Act 1", StartPositionTicks: 95 * TICKS },
    ]);
    expect(markers).toEqual([
      { kind: "recap", startSeconds: 0, endSeconds: 35 },
      { kind: "intro", startSeconds: 35, endSeconds: 95 },
    ]);
  });
});

describe("resolveSkipMarkers", () => {
  it("prefers media segments over chapters", () => {
    expect(
      resolveSkipMarkers({
        segments: [{ Type: "Intro", StartTicks: 0, EndTicks: 20 * TICKS }],
        chapters: [{ Name: "Intro", StartPositionTicks: 0 }],
      }),
    ).toEqual([{ kind: "intro", startSeconds: 0, endSeconds: 20 }]);
  });

  it("falls back to chapters when segments are empty", () => {
    expect(
      resolveSkipMarkers({
        segments: [],
        chapters: [
          { MarkerType: "IntroStart", StartPositionTicks: 0 },
          { MarkerType: "IntroEnd", StartPositionTicks: 50 * TICKS },
        ],
      }),
    ).toEqual([{ kind: "intro", startSeconds: 0, endSeconds: 50 }]);
  });
});
