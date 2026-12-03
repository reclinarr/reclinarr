import AsyncStorage from "@react-native-async-storage/async-storage";
import type { MediaIdentity } from "@reclinarr/shared";
import type { OfflineDownloadItem } from "./types";

const INDEX_KEY = "reclinarr.offlineDownloads.index";

const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function subscribeOfflineDownloads(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function offlineIdFor(identity: MediaIdentity): string {
  if (identity.jellyfinItemId) return `jf:${identity.jellyfinItemId}`;
  if (identity.mediaType === "episode") {
    return `ep:${identity.tmdbId ?? "x"}:${identity.seasonNumber ?? 0}:${identity.episodeNumber ?? 0}`;
  }
  return `${identity.mediaType}:${identity.tmdbId ?? "x"}`;
}

export async function listOfflineDownloads(): Promise<OfflineDownloadItem[]> {
  const raw = await AsyncStorage.getItem(INDEX_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as OfflineDownloadItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeAll(items: OfflineDownloadItem[]): Promise<void> {
  await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(items));
  notify();
}

export async function getOfflineDownload(
  identity: MediaIdentity,
): Promise<OfflineDownloadItem | undefined> {
  const id = offlineIdFor(identity);
  return (await listOfflineDownloads()).find((item) => item.id === id);
}

export async function upsertOfflineDownload(
  item: OfflineDownloadItem,
): Promise<OfflineDownloadItem[]> {
  const items = await listOfflineDownloads();
  const next = items.filter((row) => row.id !== item.id);
  next.unshift(item);
  await writeAll(next);
  return next;
}

export async function removeOfflineDownload(id: string): Promise<OfflineDownloadItem[]> {
  const items = (await listOfflineDownloads()).filter((row) => row.id !== id);
  await writeAll(items);
  return items;
}
