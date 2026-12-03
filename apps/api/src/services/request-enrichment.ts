import type { MediaRequestSummary, UserContext } from "@reclinarr/providers";
import type { AppContext } from "../context.js";

const DETAILS_CONCURRENCY = 4;

function downloadPercentFromSeerr(media: {
  availability: Array<{
    provider: string;
    downloadProgress?: { totalBytes: number; bytesLeft: number };
  }>;
}): number | null {
  const seerr = media.availability.find((a) => a.provider === "seerr");
  const progress = seerr?.downloadProgress;
  if (!progress || progress.totalBytes <= 0) return null;
  const done = progress.totalBytes - progress.bytesLeft;
  return Math.max(0, Math.min(99, Math.floor((done / progress.totalBytes) * 100)));
}

function needsDownloadLookup(item: MediaRequestSummary): boolean {
  if (item.playable) return false;
  const media = (item.mediaStatus ?? "").toUpperCase();
  const status = item.status.toUpperCase();
  if (media === "AVAILABLE" || media === "PARTIALLY_AVAILABLE") return false;
  if (status === "DECLINED" || status === "FAILED" || status === "COMPLETED") return false;
  return media === "PROCESSING" || status === "APPROVED" || status === "PENDING";
}

function needsPlayableLookup(item: MediaRequestSummary): boolean {
  if (typeof item.tmdbId !== "number") return false;
  const media = (item.mediaStatus ?? "").toUpperCase();
  const status = item.status.toUpperCase();
  return (
    media === "AVAILABLE" ||
    media === "PARTIALLY_AVAILABLE" ||
    status === "COMPLETED" ||
    // Still downloading — may already be partially in the library.
    media === "PROCESSING"
  );
}

async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  if (!items.length) return [];
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Attach Seerr download % and Jellyfin playable state to a request page.
 * Only hits upstream details for in-flight rows; avoids N+1 on the whole history.
 */
export async function enrichRequestSummaries(
  ctx: AppContext,
  userContext: UserContext,
  items: MediaRequestSummary[],
): Promise<MediaRequestSummary[]> {
  if (!items.length) return items;

  const canFetchDetails = typeof ctx.seerr.getDetails === "function";
  const downloadTargets = canFetchDetails ? items.filter(needsDownloadLookup) : [];
  const playableTargets = items.filter(needsPlayableLookup);

  const [downloadHits, playableHits] = await Promise.all([
    mapPool(downloadTargets, DETAILS_CONCURRENCY, async (item) => {
      if (typeof item.tmdbId !== "number" || !ctx.seerr.getDetails) {
        return { id: item.id, percent: null as number | null };
      }
      const media = await ctx.seerr.getDetails(item.mediaType, item.tmdbId).catch(() => null);
      return { id: item.id, percent: media ? downloadPercentFromSeerr(media) : null };
    }),
    mapPool(playableTargets, DETAILS_CONCURRENCY, async (item) => {
      const media = await ctx.jellyfin
        .findByTmdb(userContext, item.tmdbId!, item.mediaType)
        .catch(() => null);
      const jellyfin = media?.availability.find((a) => a.provider === "jellyfin");
      return {
        id: item.id,
        playable: Boolean(jellyfin && jellyfin.canPlay),
      };
    }),
  ]);

  const percentById = new Map(downloadHits.map((h) => [h.id, h.percent]));
  const playableById = new Map(playableHits.map((h) => [h.id, h.playable]));

  return items.map((item) => {
    const downloadPercent = percentById.has(item.id) ? percentById.get(item.id)! : item.downloadPercent;
    const playable = playableById.has(item.id) ? playableById.get(item.id)! : item.playable;
    return {
      ...item,
      ...(downloadPercent != null ? { downloadPercent } : {}),
      ...(playable != null ? { playable } : {}),
    };
  });
}
