import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listNotifications, markNotificationsSeen } from "@reclinarr/client";
import { Artwork } from "./Artwork.js";
import { colors } from "./theme.js";
import { isTvFocused, tvFocusHighlight } from "./focus.js";
import { useIsDemoUser } from "./hooks/useMediaRequest.js";

export type NotificationNav = {
  openDetails: (params: { type: "movie" | "tv"; tmdbId: number }) => void;
};

function BellGlyph({ color = "#fff" }: { color?: string }) {
  return (
    <View style={bellStyles.wrap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[bellStyles.body, { borderColor: color }]} />
      <View style={[bellStyles.clapper, { backgroundColor: color }]} />
    </View>
  );
}

const bellStyles = StyleSheet.create({
  wrap: { width: 18, height: 18, alignItems: "center", justifyContent: "flex-end" },
  body: {
    width: 14,
    height: 12,
    borderWidth: 2,
    borderBottomLeftRadius: 7,
    borderBottomRightRadius: 7,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
  },
  clapper: { width: 4, height: 4, borderRadius: 2, marginTop: 1 },
});

/**
 * Netflix-like notifications bell: Ready to play alerts for requested / Remind Me titles.
 * Hidden for demo accounts (no Seerr requests).
 */
export function NotificationsBell({
  nav,
  focusMode = "touch",
}: {
  nav: NotificationNav;
  focusMode?: "touch" | "tv";
}) {
  const demo = useIsDemoUser();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const tv = focusMode === "tv";

  const query = useQuery({
    queryKey: ["notifications"],
    queryFn: () => listNotifications(),
    enabled: !demo,
    refetchInterval: open ? 8_000 : 45_000,
    staleTime: 10_000,
  });

  const markSeen = useMutation({
    mutationFn: (keys: string[]) => markNotificationsSeen(keys),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const items = query.data?.items ?? [];
  const unread = query.data?.unreadCount ?? 0;
  const itemKey = items.map((i) => i.key).join("|");

  useEffect(() => {
    if (!open || !items.length || markSeen.isPending) return;
    const keys = items.map((i) => i.key);
    const t = setTimeout(() => {
      markSeen.mutate(keys);
    }, 1_200);
    return () => clearTimeout(t);
    // Intentionally depend on itemKey so we mark each unread batch once when opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, itemKey]);

  if (demo) return null;

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          unread > 0 ? `Notifications, ${unread} ready to play` : "Notifications"
        }
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={(state) => [styles.bellBtn, tv && isTvFocused(state) && tvFocusHighlight]}
      >
        <BellGlyph />
        {unread > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unread > 9 ? "9+" : String(unread)}</Text>
          </View>
        ) : null}
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={[styles.panel, tv && styles.panelTv]} accessibilityViewIsModal>
          <Text style={styles.heading} accessibilityRole="header">
            Notifications
          </Text>
          {query.isLoading ? (
            <Text style={styles.empty}>Loading…</Text>
          ) : query.isError ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {(query.error as Error).message}
            </Text>
          ) : items.length === 0 ? (
            <Text style={styles.empty}>
              Nothing new. Request or Remind Me on a title and we will tell you when it is ready to
              play.
            </Text>
          ) : (
            <ScrollView style={styles.list}>
              {items.map((item) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title}, ready to play`}
                  onPress={() => {
                    setOpen(false);
                    nav.openDetails({ type: item.mediaType, tmdbId: item.tmdbId });
                  }}
                  style={(state) => [styles.row, tv && isTvFocused(state) && tvFocusHighlight]}
                >
                  <Artwork url={item.posterUrl} maxWidth={120} style={styles.poster} />
                  <View style={styles.rowBody}>
                    <Text style={styles.ready}>Ready to play</Text>
                    <Text style={styles.title} numberOfLines={2}>
                      {item.title}
                    </Text>
                    {item.fromReminder ? (
                      <Text style={styles.meta}>From Remind Me</Text>
                    ) : (
                      <Text style={styles.meta}>Your request</Text>
                    )}
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  bellBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },
  badge: {
    position: "absolute",
    top: 6,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: { color: colors.bg, fontSize: 10, fontWeight: "800" },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  panel: {
    position: "absolute",
    top: 64,
    right: 16,
    width: 320,
    maxHeight: 420,
    backgroundColor: "#181818",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 8,
  },
  panelTv: {
    top: 88,
    right: 48,
    width: 420,
    maxHeight: 520,
  },
  heading: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 4,
  },
  empty: { color: colors.muted, fontSize: 14, lineHeight: 20, paddingVertical: 8 },
  error: { color: "#e87c03", fontSize: 14, paddingVertical: 8 },
  list: { maxHeight: 360 },
  row: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 8,
    alignItems: "center",
  },
  poster: { width: 44, height: 66, borderRadius: 4, backgroundColor: "#333" },
  rowBody: { flex: 1, gap: 2 },
  ready: { color: "#46d369", fontSize: 12, fontWeight: "700" },
  title: { color: colors.text, fontSize: 15, fontWeight: "600" },
  meta: { color: colors.muted, fontSize: 12 },
});
