import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import type { Media, MediaIdentity } from "@reclinarr/shared";
import {
  absoluteUrl,
  getClient,
  getOfflineDownloadsEnabled,
  resolveOfflineDownload,
} from "@reclinarr/client";
import {
  getOfflineDownload,
  listOfflineDownloads,
  offlineIdFor,
  removeOfflineDownload,
  upsertOfflineDownload,
} from "./store";
import type { OfflineDownloadItem } from "./types";

type DownloadTask = {
  cancel: () => void;
};

const active = new Map<string, DownloadTask>();

function offlineDir(): string {
  const root = FileSystem.documentDirectory;
  if (!root) throw new Error("Device storage is unavailable");
  return `${root}offline/`;
}

async function ensureDir(): Promise<string> {
  const dir = offlineDir();
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

function extensionFor(sourceMime?: string, url?: string): string {
  if (sourceMime?.includes("mp4")) return "mp4";
  if (url?.includes("stream.mp4")) return "mp4";
  if (url?.includes(".mkv")) return "mkv";
  return "mp4";
}

export async function findReadyOfflineSource(
  identity: MediaIdentity,
): Promise<{ localUri: string; item: OfflineDownloadItem } | null> {
  const item = await getOfflineDownload(identity);
  if (!item || item.status !== "ready" || !item.localUri) return null;
  const info = await FileSystem.getInfoAsync(item.localUri);
  if (!info.exists) return null;
  return { localUri: item.localUri, item };
}

export async function startOfflineDownload(media: Media): Promise<OfflineDownloadItem> {
  if (!getOfflineDownloadsEnabled()) {
    throw new Error("Turn on Offline downloads in Profile first");
  }
  const canSave =
    media.preferredAction === "PLAY_JELLYFIN" || Boolean(media.identity.jellyfinItemId);
  if (!canSave) {
    throw new Error("Only playable Jellyfin library titles can be saved offline");
  }

  const id = offlineIdFor(media.identity);
  if (active.has(id)) {
    const existing = await getOfflineDownload(media.identity);
    if (existing) return existing;
  }

  const draft: OfflineDownloadItem = {
    id,
    identity: media.identity,
    title: media.metadata.title,
    posterUrl: media.metadata.posterUrl,
    status: "queued",
    bytesDownloaded: 0,
    updatedAt: new Date().toISOString(),
  };
  await upsertOfflineDownload(draft);

  const deviceProfile = Platform.OS === "ios" ? "ios" : "android";
  const source = await resolveOfflineDownload(media.identity, { deviceProfile });
  const origin = getClient().baseUrl || "";
  const url = absoluteUrl(source.delivery.url, origin);
  const headers: Record<string, string> = {
    ...(source.delivery.mode === "direct" ? source.delivery.headers ?? {} : {}),
    ...(await getClient().sessionHeaders()),
  };

  const dir = await ensureDir();
  const ext = extensionFor(source.mimeType, source.delivery.url);
  const localUri = `${dir}${encodeURIComponent(id)}.${ext}`;

  await upsertOfflineDownload({
    ...draft,
    status: "downloading",
    localUri,
    updatedAt: new Date().toISOString(),
  });

  const task = FileSystem.createDownloadResumable(
    url,
    localUri,
    { headers },
    (progress) => {
      const total = progress.totalBytesExpectedToWrite;
      const written = progress.totalBytesWritten;
      void upsertOfflineDownload({
        ...draft,
        status: "downloading",
        localUri,
        bytesDownloaded: written,
        totalBytes: total > 0 ? total : undefined,
        updatedAt: new Date().toISOString(),
      });
    },
  );

  active.set(id, {
    cancel: () => {
      void task.pauseAsync().catch(() => undefined);
    },
  });

  try {
    const result = await task.downloadAsync();
    active.delete(id);
    if (!result?.uri) throw new Error("Download did not finish");
    const contentLength = result.headers?.["Content-Length"] ?? result.headers?.["content-length"];
    const size = contentLength ? Number(contentLength) : undefined;
    const ready: OfflineDownloadItem = {
      ...draft,
      status: "ready",
      localUri: result.uri,
      bytesDownloaded: size ?? draft.bytesDownloaded,
      totalBytes: size,
      updatedAt: new Date().toISOString(),
    };
    await upsertOfflineDownload(ready);
    return ready;
  } catch (err) {
    active.delete(id);
    const failed: OfflineDownloadItem = {
      ...draft,
      status: "failed",
      localUri,
      error: err instanceof Error ? err.message : String(err),
      updatedAt: new Date().toISOString(),
    };
    await upsertOfflineDownload(failed);
    throw err;
  }
}

export async function cancelOfflineDownload(id: string): Promise<void> {
  active.get(id)?.cancel();
  active.delete(id);
  const items = await listOfflineDownloads();
  const item = items.find((row) => row.id === id);
  if (item?.localUri) {
    await FileSystem.deleteAsync(item.localUri, { idempotent: true }).catch(() => undefined);
  }
  await removeOfflineDownload(id);
}

export async function deleteOfflineDownload(id: string): Promise<void> {
  await cancelOfflineDownload(id);
}
