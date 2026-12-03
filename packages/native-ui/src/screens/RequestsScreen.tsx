import { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { listRequests, requestProgressLabel } from "@reclinarr/client";
import { Artwork } from "../Artwork.js";
import { AccentFill } from "../AccentFill.js";
import { isTvFocused, tvFocusHighlight } from "../focus.js";
import { RequestListSkeleton } from "../Skeleton.js";
import { colors } from "../theme.js";
import { webBg } from "../webStyle.js";
import { Button } from "../Button.js";
import { measureAndScrollIntoView } from "../tvScroll.js";
import type { ScreenChromeProps } from "./types.js";

function requestNeedsPoll(items: Array<{ downloadPercent?: number | null; playable?: boolean; status: string; mediaStatus?: string }>): boolean {
  return items.some((item) => {
    if (item.playable) return false;
    if (item.downloadPercent != null) return true;
    const status = item.status.toUpperCase();
    const media = (item.mediaStatus ?? "").toUpperCase();
    return (
      status === "PENDING" ||
      status === "APPROVED" ||
      media === "PENDING" ||
      media === "PROCESSING" ||
      media === "AVAILABLE" ||
      media === "PARTIALLY_AVAILABLE" ||
      status === "COMPLETED"
    );
  });
}

export function RequestsScreen({
  nav,
  header,
  focusMode = "touch",
}: Pick<ScreenChromeProps, "nav" | "header" | "focusMode">) {
  const tv = focusMode === "tv";
  const [page, setPage] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const rows = useRef<Record<number, ViewInstance | null>>({});
  const { height } = useWindowDimensions();
  const pageSize = 25;
  const query = useQuery({
    queryKey: ["requests", page],
    queryFn: () => listRequests({ take: pageSize, skip: page * pageSize }),
    refetchInterval: (q) => {
      const items = q.state.data?.items ?? [];
      if (!items.length) return false;
      if (items.some((item) => item.downloadPercent != null)) return 4_000;
      if (requestNeedsPoll(items)) return 8_000;
      return 30_000;
    },
  });

  return (
    <View style={styles.page}>
      {header}
      <ScrollView
        ref={scroll}
        style={styles.body}
        contentContainerStyle={{ paddingBottom: 48 }}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
      >
        {query.isLoading ? <RequestListSkeleton rows={6} /> : null}
        {query.error ? (
          <>
            <Text accessibilityRole="alert" style={{ color: colors.danger }}>
              {query.error.message}
            </Text>
            <Button label="Try again" onPress={() => void query.refetch()} showFocusRing={tv} />
          </>
        ) : null}
        {(query.data?.items ?? []).length === 0 && query.isSuccess ? (
          <Text style={styles.empty}>No requests yet.</Text>
        ) : null}
        {(query.data?.items ?? []).map((item) => {
          const label = requestProgressLabel({
            status: item.status,
            mediaStatus: item.mediaStatus,
            downloadPercent: item.downloadPercent,
            playable: item.playable,
          });
          const progress =
            item.playable
              ? 100
              : item.downloadPercent != null
                ? Math.max(0, Math.min(99, Math.round(item.downloadPercent)))
                : null;
          const kind = item.mediaType === "tv" ? "Series" : "Movie";
          const a11y = `${item.title}${item.year ? ` (${item.year})` : ""}, ${label}`;
          return (
            <Pressable
              key={item.id}
              ref={(view) => {
                rows.current[item.id] = view;
              }}
              accessibilityRole="button"
              accessibilityLabel={a11y}
              onFocus={() => {
                if (tv) measureAndScrollIntoView(rows.current[item.id], scroll, offset, height);
              }}
              onPress={() => {
                if (item.tmdbId != null) {
                  nav.openDetails({ type: item.mediaType, tmdbId: item.tmdbId });
                }
              }}
              style={(state) => [
                styles.row,
                state.pressed && styles.rowPressed,
                tv && isTvFocused(state) && tvFocusHighlight,
              ]}
            >
              <View style={styles.poster}>
                {item.posterUrl ? (
                  <Artwork url={item.posterUrl} maxWidth={160} style={styles.posterArt} />
                ) : (
                  <View style={styles.posterFallback}>
                    <Text style={styles.posterFallbackText} numberOfLines={3}>
                      {item.title}
                    </Text>
                  </View>
                )}
              </View>
              <View style={styles.copy}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                  {item.year ? ` (${item.year})` : ""}
                </Text>
                <Text style={styles.meta}>
                  {kind}
                  {item.is4k ? " · 4K" : ""}
                </Text>
                <View style={styles.statusRow}>
                  <Text
                    style={[
                      styles.status,
                      item.playable ? styles.statusReady : null,
                      progress != null && !item.playable ? styles.statusProgress : null,
                    ]}
                  >
                    {label}
                  </Text>
                </View>
                {progress != null ? (
                  <View
                    style={styles.track}
                    accessibilityRole="progressbar"
                    accessibilityValue={{ min: 0, max: 100, now: progress }}
                  >
                    <View style={[styles.fill, { width: `${progress}%` }]}>
                      <AccentFill />
                    </View>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
        {(query.data?.total ?? 0) > pageSize ? (
          <View style={styles.pager}>
            <Button
              label="Previous"
              variant="ghost"
              disabled={page <= 0}
              style={page <= 0 ? styles.disabledBtn : undefined}
              showFocusRing={tv}
              onPress={() => {
                setPage(Math.max(0, page - 1));
                scroll.current?.scrollTo({ y: 0 });
              }}
            />
            <Text style={styles.pageLabel}>
              {page + 1} / {Math.max(1, Math.ceil((query.data?.total ?? 0) / pageSize))}
            </Text>
            <Button
              label="Next"
              variant="ghost"
              disabled={(query.data?.total ?? 0) <= (page + 1) * pageSize}
              style={
                (query.data?.total ?? 0) <= (page + 1) * pageSize ? styles.disabledBtn : undefined
              }
              showFocusRing={tv}
              onPress={() => {
                setPage(page + 1);
                scroll.current?.scrollTo({ y: 0 });
              }}
            />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: webBg },
  body: { flex: 1, paddingHorizontal: 16 },
  empty: { color: colors.muted, marginTop: 12 },
  row: {
    flexDirection: "row",
    gap: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.bg2,
    borderWidth: 2,
    borderColor: "transparent",
    borderRadius: 8,
  },
  rowPressed: { backgroundColor: colors.bg1 },
  poster: {
    width: 64,
    height: 96,
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: colors.bg2,
  },
  posterArt: { width: 64, height: 96 },
  posterFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 6,
  },
  posterFallbackText: { color: colors.muted, fontSize: 11, textAlign: "center" },
  copy: { flex: 1, minWidth: 0, justifyContent: "center" },
  title: { color: colors.text, fontSize: 16, fontWeight: "700" },
  meta: { color: colors.muted, marginTop: 4, fontSize: 13 },
  statusRow: { marginTop: 8, flexDirection: "row", alignItems: "center" },
  status: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  statusReady: { color: "#46d369" },
  statusProgress: { color: colors.text },
  track: {
    marginTop: 8,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.18)",
    overflow: "hidden",
  },
  fill: { height: 3, overflow: "hidden" },
  pager: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    marginTop: 16,
  },
  pageLabel: { color: colors.text, fontSize: 15 },
  disabledBtn: { opacity: 0.45 },
});
