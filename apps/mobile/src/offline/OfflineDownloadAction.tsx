import { useEffect, useState } from "react";
import { Text } from "react-native";
import type { Media } from "@reclinarr/shared";
import { trackFeature } from "@reclinarr/client";
import { Button } from "../components/Button";
import { cancelOfflineDownload, startOfflineDownload } from "./manager";
import { getOfflineDownload, subscribeOfflineDownloads } from "./store";
import type { OfflineDownloadItem } from "./types";
import { useOfflineDownloadsEnabled } from "./OfflineDownloadsSettings";

function labelFor(item: OfflineDownloadItem | null): string {
  if (!item) return "Download";
  if (item.status === "ready") return "Downloaded";
  if (item.status === "downloading") {
    if (item.totalBytes && item.totalBytes > 0) {
      return `Downloading ${Math.min(99, Math.round((item.bytesDownloaded / item.totalBytes) * 100))}%`;
    }
    return "Downloading…";
  }
  if (item.status === "failed") return "Retry download";
  return "Queued…";
}

/** Secondary Details action for device offline downloads (not IPTV Cache). */
export function OfflineDownloadAction({ media }: { media: Media }) {
  const enabled = useOfflineDownloadsEnabled();
  const [item, setItem] = useState<OfflineDownloadItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave =
    media.preferredAction === "PLAY_JELLYFIN" || Boolean(media.identity.jellyfinItemId);

  useEffect(() => {
    if (!enabled || !canSave) {
      setItem(null);
      return;
    }
    let cancelled = false;
    const refresh = () => {
      void getOfflineDownload(media.identity).then((next) => {
        if (!cancelled) setItem(next ?? null);
      });
    };
    refresh();
    const stop = subscribeOfflineDownloads(refresh);
    return () => {
      cancelled = true;
      stop();
    };
  }, [enabled, canSave, media.identity]);

  if (!enabled || !canSave) return null;

  async function onPress() {
    setError(null);
    setBusy(true);
    try {
      if (item?.status === "ready" || item?.status === "downloading" || item?.status === "queued") {
        await cancelOfflineDownload(item.id);
        return;
      }
      trackFeature("offline_download");
      await startOfflineDownload(media);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const progress =
    item?.status === "downloading" && item.totalBytes && item.totalBytes > 0
      ? Math.min(99, Math.round((item.bytesDownloaded / item.totalBytes) * 100))
      : undefined;

  return (
    <>
      <Button
        label={busy ? "…" : labelFor(item)}
        variant="ghost"
        busy={busy || item?.status === "downloading" || item?.status === "queued"}
        progress={progress}
        onPress={() => void onPress()}
      />
      {error ? <Text style={{ color: "#e87c03", fontSize: 13 }}>{error}</Text> : null}
    </>
  );
}
