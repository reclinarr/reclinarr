import type { PlaybackSkipMarker } from "./playback.js";

/** Prefer Recap over Intro when both overlap the playhead (Netflix order). */
const KIND_PRIORITY: Record<PlaybackSkipMarker["kind"], number> = {
  recap: 0,
  intro: 1,
};

/**
 * Active Skip Intro / Skip Recap marker for the current playhead.
 * Requires a positive-length range and playhead strictly before `endSeconds`.
 */
export function activeSkipMarker(
  markers: PlaybackSkipMarker[] | undefined,
  positionSeconds: number,
): PlaybackSkipMarker | null {
  if (!markers?.length || !Number.isFinite(positionSeconds)) return null;
  const pos = Math.max(0, positionSeconds);
  const hits = markers.filter(
    (m) =>
      m.endSeconds > m.startSeconds &&
      pos >= m.startSeconds &&
      pos < m.endSeconds - 0.05,
  );
  if (!hits.length) return null;
  hits.sort((a, b) => {
    const byKind = KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
    if (byKind !== 0) return byKind;
    return a.startSeconds - b.startSeconds;
  });
  return hits[0] ?? null;
}

export function skipMarkerLabel(kind: PlaybackSkipMarker["kind"]): string {
  return kind === "recap" ? "Skip Recap" : "Skip Intro";
}
