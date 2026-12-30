import type { MediaIdentity } from "@reclinarr/shared";

export type OfflineDownloadStatus = "queued" | "downloading" | "ready" | "failed";

export type OfflineDownloadItem = {
  id: string;
  identity: MediaIdentity;
  title: string;
  posterUrl?: string;
  status: OfflineDownloadStatus;
  localUri?: string;
  bytesDownloaded: number;
  totalBytes?: number;
  error?: string;
  updatedAt: string;
};
