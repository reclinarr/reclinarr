import { useMemo, useRef, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  actionLabel,
  canPlayMedia,
  formatRuntime,
  home,
  removeFromContinueWatching,
} from "@reclinarr/client";
import type { Media } from "@reclinarr/shared";
import { Artwork } from "../Artwork.js";
import { Billboard } from "../Billboard.js";
import { Button } from "../Button.js";
import { Focusable } from "../Focusable.js";
import { MediaRail } from "../MediaRail.js";
import { HomeSkeleton } from "../Skeleton.js";
import { openMedia } from "../media-nav.js";
import { recallRailFocus, rememberRailFocus } from "../railFocusMemory.js";
import { colors } from "../theme.js";
import { usePlayMedia } from "../hooks/usePlayMedia.js";
import { measureAndScrollIntoView } from "../tvScroll.js";
import { FOCUS_ROOM, webBg } from "../webStyle.js";
import type { ScreenChromeProps } from "./types.js";

export function HomeScreen({
  layout,
  nav,
  header,
  focusMode = "touch",
  appearance = "native",
  onScrollOffset,
}: ScreenChromeProps) {
  const qc = useQueryClient();
  const homeQuery = useQuery({ queryKey: ["home"], queryFn: () => home() });
  const { playMedia, bufferStatus } = usePlayMedia(nav);
  const removeContinue = useMutation({
    mutationFn: (media: Media) =>
      removeFromContinueWatching({
        ...media.identity,
        title: media.metadata.title,
        posterUrl: media.metadata.posterUrl,
      }),
    onMutate: async (media) => {
      await qc.cancelQueries({ queryKey: ["home"] });
      const previous = qc.getQueryData<{ rows: Array<{ id: string; items: Media[] }> }>(["home"]);
      if (previous) {
        const sameContinueCard = (item: Media) => {
          if (item === media) return true;
          if (
            item.identity.jellyfinItemId &&
            media.identity.jellyfinItemId &&
            item.identity.jellyfinItemId === media.identity.jellyfinItemId
          ) {
            return true;
          }
          const seriesLike =
            (item.identity.mediaType === "episode" || item.identity.mediaType === "tv") &&
            (media.identity.mediaType === "episode" || media.identity.mediaType === "tv");
          if (
            seriesLike &&
            item.identity.tmdbId != null &&
            media.identity.tmdbId != null &&
            item.identity.tmdbId === media.identity.tmdbId
          ) {
            return true;
          }
          return (
            item.identity.mediaType === "movie" &&
            media.identity.mediaType === "movie" &&
            item.identity.tmdbId != null &&
            media.identity.tmdbId != null &&
            item.identity.tmdbId === media.identity.tmdbId
          );
        };
        qc.setQueryData(["home"], {
          ...previous,
          rows: previous.rows
            .map((row) =>
              row.id !== "continue"
                ? row
                : { ...row, items: row.items.filter((item) => !sameContinueCard(item)) },
            )
            .filter((row) => row.items.length > 0),
        });
      }
      return { previous };
    },
    onError: (_err, _media, ctx) => {
      if (ctx?.previous) qc.setQueryData(["home"], ctx.previous);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["home"] });
    },
  });
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(0);
  const railRefs = useRef<Record<string, ViewInstance | null>>({});
  const focusedRail = useRef<string | null>(null);
  const tv = focusMode === "tv";
  const web = appearance === "web";
  const [restore] = useState(() => (tv ? recallRailFocus("home", homeQuery.data?.rows ?? []) : null));
  const featured = useMemo(() => {
    for (const row of homeQuery.data?.rows ?? []) {
      if (row.items[0]) return row.items[0];
    }
    return null;
  }, [homeQuery.data]);

  function ensureRailVisible(rowId: string) {
    if (!tv) return;
    measureAndScrollIntoView(railRefs.current[rowId], scrollRef, scrollY, layout.height ?? 0, {
      topInset: layout.headerH ?? 0,
      pad: 40,
      bottomExtra: FOCUS_ROOM,
      align: "start",
    });
  }

  function onRailCardFocus(rowId: string) {
    if (focusedRail.current === rowId) return;
    focusedRail.current = rowId;
    ensureRailVisible(rowId);
  }

  function scrollToTop() {
    focusedRail.current = null;
    if (scrollY.current > 0) scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const y = e.nativeEvent.contentOffset.y;
    scrollY.current = y;
    onScrollOffset?.(y);
  }

  const open = (media: Parameters<typeof openMedia>[1]) => openMedia(navAsMediaNav(nav), media);
  const Cta = tv ? Focusable : Button;

  return (
    <View style={[styles.page, web && { backgroundColor: webBg }]}>
      {header}
      <ScrollView
        ref={scrollRef}
        style={[styles.body, web ? styles.bodyWeb : null]}
        contentContainerStyle={[styles.content, web ? styles.contentWeb : null]}
        onScroll={tv || web ? onScroll : undefined}
        scrollEventThrottle={tv || web ? 16 : undefined}
      >
        {homeQuery.isLoading ? <HomeSkeleton layout={layout} rails={2} cards={4} /> : null}
        {web && featured ? (
          <Billboard
            media={featured}
            layout={layout}
            variant="bleed"
            focusMode={focusMode}
            busyLabel={playMedia.isPending ? bufferStatus || "Resolving…" : null}
            bufferStatus={bufferStatus}
            preferFocus={!restore}
            onFocusActions={tv ? scrollToTop : undefined}
            onPlay={(media) => {
              rememberRailFocus("home", null);
              playMedia.mutate(media);
            }}
            onInfo={() => {
              rememberRailFocus("home", null);
              open(featured);
            }}
          />
        ) : null}
        {!web && featured ? (
          <View style={[styles.hero, { height: layout.heroH, marginBottom: layout.railGap }]}>
            <Artwork url={featured.metadata.backdropUrl} maxWidth={1280} style={styles.heroImage} />
            <View style={[styles.heroCopy, { paddingHorizontal: layout.pageX }]}>
              <Text
                style={[
                  styles.heroTitle,
                  tv ? { fontSize: Math.round(layout.heroH * 0.12) } : { fontSize: 26 },
                ]}
                numberOfLines={2}
              >
                {featured.metadata.title}
              </Text>
              <Text style={styles.heroMeta}>
                {[featured.metadata.year, formatRuntime(featured.metadata.runtimeMinutes)]
                  .filter(Boolean)
                  .join("  ·  ")}
              </Text>
              {bufferStatus ? <Text style={styles.buffer}>{bufferStatus}</Text> : null}
              <View style={styles.heroActions}>
                {canPlayMedia(featured) ? (
                  <Cta
                    label={actionLabel(featured).replace(/^▶\s*/, "")}
                    onPress={() => playMedia.mutate(featured)}
                    hasTVPreferredFocus={(tv && !restore) || undefined}
                  />
                ) : null}
                {tv ? (
                  <Focusable label="Details" onPress={() => open(featured)} />
                ) : (
                  <Button label="Details" variant="ghost" onPress={() => open(featured)} />
                )}
              </View>
            </View>
          </View>
        ) : null}
        {(homeQuery.data?.rows ?? []).map((row, rowIndex) => (
          <MediaRail
            key={row.id}
            title={row.title}
            items={row.items}
            layout={layout}
            appearance={appearance}
            showFocusRing={tv}
            railIndex={rowIndex}
            ranked={row.id === "top10" || row.id.startsWith("top10-")}
            onOpen={(media, index) => {
              rememberRailFocus("home", { rowId: row.id, index });
              open(media);
            }}
            onPlay={(media, index) => {
              rememberRailFocus("home", { rowId: row.id, index });
              playMedia.mutate(media);
            }}
            onSeeAll={
              row.id === "mylist" && nav.openMyList
                ? () => {
                    rememberRailFocus("home", null);
                    nav.openMyList?.();
                  }
                : undefined
            }
            onRemoveFromContinueWatching={
              row.id === "continue"
                ? (media) => {
                    removeContinue.mutate(media);
                  }
                : undefined
            }
            onFocusCard={tv ? () => onRailCardFocus(row.id) : undefined}
            preferFirst={tv && rowIndex === 0 && !featured && !restore}
            preferIndex={restore?.rowId === row.id ? restore.index : undefined}
            railRef={tv ? (r) => { railRefs.current[row.id] = r; } : undefined}
          />
        ))}
        {homeQuery.isError ? (
          <View style={{ paddingHorizontal: layout.pageX, gap: 12 }}>
            <Text style={styles.empty}>
              Couldn’t load Home. {(homeQuery.error as Error)?.message || "Check your connection to the Reclinarr API."}
            </Text>
            <Button label="Try again" onPress={() => void homeQuery.refetch()} />
          </View>
        ) : null}
        {!homeQuery.isLoading && !homeQuery.isError && !(homeQuery.data?.rows ?? []).length ? (
          <Text style={[styles.empty, { paddingHorizontal: layout.pageX }]}>Nothing on Home yet.</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

function navAsMediaNav(nav: ScreenChromeProps["nav"]) {
  return { navigate: (_: "Details", params: Parameters<typeof nav.openDetails>[0]) => nav.openDetails(params) };
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
  bodyWeb: { overflow: "visible" },
  content: { paddingBottom: 48 },
  contentWeb: { overflow: "visible" },
  empty: { color: colors.muted, fontSize: 15 },
  hero: { justifyContent: "flex-end" },
  heroImage: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.45 },
  heroCopy: { paddingBottom: 16 },
  heroTitle: { color: colors.text, fontWeight: "800" },
  heroMeta: { color: colors.muted, marginTop: 6, fontSize: 14 },
  buffer: { color: colors.text, marginTop: 8 },
  heroActions: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
});
