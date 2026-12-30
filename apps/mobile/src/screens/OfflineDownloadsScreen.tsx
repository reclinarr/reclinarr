import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Artwork } from "@reclinarr/native-ui";
import { Button } from "../components/Button";
import { ScreenHeader } from "../components/ScreenHeader";
import { deleteOfflineDownload } from "../offline/manager";
import { offlinePlaybackSource } from "../offline/playback";
import { listOfflineDownloads, subscribeOfflineDownloads } from "../offline/store";
import type { OfflineDownloadItem } from "../offline/types";
import { useOfflineDownloadsEnabled } from "../offline/OfflineDownloadsSettings";
import { colors } from "../theme";
import type { Nav } from "../nav";

export function OfflineDownloadsScreen() {
  const navigation = useNavigation<Nav>();
  const enabled = useOfflineDownloadsEnabled();
  const [items, setItems] = useState<OfflineDownloadItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      void listOfflineDownloads().then((next) => {
        if (!cancelled) setItems(next);
      });
    };
    refresh();
    const stop = subscribeOfflineDownloads(refresh);
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  return (
    <View style={styles.page}>
      <ScreenHeader title="Downloads" showBack />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body}>
        {!enabled ? (
          <Text style={styles.copy}>
            Offline downloads are off. Enable them in Profile, then save a playable Jellyfin title
            from Details.
          </Text>
        ) : null}
        {enabled && items.length === 0 ? (
          <Text style={styles.copy}>
            No offline titles yet. Open a playable Jellyfin movie or episode and tap Download.
          </Text>
        ) : null}
        {items.map((item) => {
          const percent =
            item.totalBytes && item.totalBytes > 0
              ? Math.min(100, Math.round((item.bytesDownloaded / item.totalBytes) * 100))
              : item.status === "ready"
                ? 100
                : null;
          const status =
            item.status === "ready"
              ? "Ready offline"
              : item.status === "downloading"
                ? `Downloading${percent != null ? ` ${percent}%` : "…"}`
                : item.status === "failed"
                  ? item.error || "Failed"
                  : "Queued";
          return (
            <View key={item.id} style={styles.row}>
              <Pressable
                accessibilityRole="button"
                style={styles.main}
                onPress={() => {
                  const { identity } = item;
                  if (
                    identity.tmdbId &&
                    (identity.mediaType === "movie" || identity.mediaType === "tv")
                  ) {
                    navigation.navigate("Details", {
                      type: identity.mediaType,
                      tmdbId: identity.tmdbId,
                    });
                  } else if (identity.jellyfinItemId) {
                    navigation.navigate("Details", { jellyfinItemId: identity.jellyfinItemId });
                  }
                }}
              >
                <Artwork url={item.posterUrl} maxWidth={120} style={styles.art} />
                <View style={styles.meta}>
                  <Text style={styles.title} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={styles.status}>{status}</Text>
                </View>
              </Pressable>
              <View style={styles.actions}>
                {item.status === "ready" ? (
                  <Button
                    label="Play"
                    onPress={() =>
                      navigation.navigate("Player", {
                        source: offlinePlaybackSource(item),
                        title: item.title,
                        identity: item.identity,
                      })
                    }
                  />
                ) : null}
                <Button
                  label={item.status === "ready" ? "Remove" : "Cancel"}
                  variant="ghost"
                  onPress={() => void deleteOfflineDownload(item.id)}
                />
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40, gap: 16 },
  copy: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  row: {
    gap: 8,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.12)",
  },
  main: { flexDirection: "row", gap: 12, alignItems: "center" },
  art: { width: 72, height: 108, borderRadius: 4, backgroundColor: colors.bg2 },
  meta: { flex: 1, gap: 6 },
  title: { color: colors.text, fontSize: 16, fontWeight: "700" },
  status: { color: colors.muted, fontSize: 13 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
