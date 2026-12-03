import type { PlaybackSkipMarker } from "@reclinarr/shared";

const TICKS_PER_SECOND = 10_000_000;

export type JellyfinMediaSegment = {
  Type?: string | null;
  StartTicks?: number | null;
  EndTicks?: number | null;
};

export type JellyfinChapter = {
  Name?: string | null;
  MarkerType?: string | null;
  StartPositionTicks?: number | null;
};

function ticksToSeconds(ticks: number | null | undefined): number | null {
  if (ticks == null || !Number.isFinite(ticks) || ticks < 0) return null;
  return ticks / TICKS_PER_SECOND;
}

function normalizeSegmentType(raw: string | null | undefined): PlaybackSkipMarker["kind"] | null {
  if (!raw) return null;
  const t = raw.trim().toLowerCase();
  if (t === "intro" || t === "introduction" || t === "opening") return "intro";
  if (t === "recap" || t === "previouslyon" || t === "previously_on") return "recap";
  return null;
}

function chapterNameKind(name: string | null | undefined): PlaybackSkipMarker["kind"] | null {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  if (!n) return null;
  if (
    /\brecap\b/.test(n) ||
    n.includes("previously on") ||
    n.includes("last time") ||
    n === "previously"
  ) {
    return "recap";
  }
  if (
    /\bintro\b/.test(n) ||
    n.includes("opening credit") ||
    n.includes("opening theme") ||
    n === "opening" ||
    n.includes("theme song") ||
    n.includes("main title")
  ) {
    return "intro";
  }
  return null;
}

function pushMarker(
  out: PlaybackSkipMarker[],
  kind: PlaybackSkipMarker["kind"],
  startSeconds: number,
  endSeconds: number,
): void {
  if (!(endSeconds > startSeconds + 0.5)) return;
  // Deduplicate near-identical ranges of the same kind.
  if (
    out.some(
      (m) =>
        m.kind === kind &&
        Math.abs(m.startSeconds - startSeconds) < 0.5 &&
        Math.abs(m.endSeconds - endSeconds) < 0.5,
    )
  ) {
    return;
  }
  out.push({
    kind,
    startSeconds: Math.max(0, startSeconds),
    endSeconds,
  });
}

/** Map Jellyfin MediaSegments (10.10+) into Skip Intro / Skip Recap ranges. */
export function markersFromMediaSegments(
  segments: JellyfinMediaSegment[] | null | undefined,
): PlaybackSkipMarker[] {
  const out: PlaybackSkipMarker[] = [];
  for (const seg of segments ?? []) {
    const kind = normalizeSegmentType(seg.Type ?? undefined);
    if (!kind) continue;
    const start = ticksToSeconds(seg.StartTicks);
    const end = ticksToSeconds(seg.EndTicks);
    if (start == null || end == null) continue;
    pushMarker(out, kind, start, end);
  }
  return out;
}

/**
 * Fallback when MediaSegments are empty: Intro Skipper / chapter MarkerType pairs
 * and well-known chapter names (Intro, Opening, Previously On, …).
 */
export function markersFromChapters(
  chapters: JellyfinChapter[] | null | undefined,
): PlaybackSkipMarker[] {
  const list = chapters ?? [];
  if (!list.length) return [];
  const out: PlaybackSkipMarker[] = [];

  // Explicit IntroStart / IntroEnd (and Recap*) MarkerType pairs.
  let introStart: number | null = null;
  let recapStart: number | null = null;
  for (const ch of list) {
    const marker = (ch.MarkerType ?? "").trim().toLowerCase();
    const at = ticksToSeconds(ch.StartPositionTicks);
    if (at == null) continue;
    if (marker === "introstart") introStart = at;
    else if (marker === "introend" && introStart != null) {
      pushMarker(out, "intro", introStart, at);
      introStart = null;
    } else if (marker === "recapstart") recapStart = at;
    else if (marker === "recapend" && recapStart != null) {
      pushMarker(out, "recap", recapStart, at);
      recapStart = null;
    }
  }

  // Named chapters spanning until the next chapter (or +90s fallback).
  for (let i = 0; i < list.length; i++) {
    const ch = list[i]!;
    const kind = chapterNameKind(ch.Name);
    if (!kind) continue;
    const start = ticksToSeconds(ch.StartPositionTicks);
    if (start == null) continue;
    const next = list[i + 1];
    const nextStart = next ? ticksToSeconds(next.StartPositionTicks) : null;
    const end = nextStart != null && nextStart > start ? nextStart : start + 90;
    pushMarker(out, kind, start, end);
  }

  return out;
}

/** Prefer typed MediaSegments; fall back to chapters when segments are absent. */
export function resolveSkipMarkers(input: {
  segments?: JellyfinMediaSegment[] | null;
  chapters?: JellyfinChapter[] | null;
}): PlaybackSkipMarker[] {
  const fromSegments = markersFromMediaSegments(input.segments);
  if (fromSegments.length) return fromSegments;
  return markersFromChapters(input.chapters);
}
