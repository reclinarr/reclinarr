import { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  arrangeMyList,
  mediaListKey,
  myList,
  toggleMyList,
  type MyListFilter,
  type MyListSort,
} from "@reclinarr/client";
import type { Media } from "@reclinarr/shared";
import { Button } from "../Button.js";
import { CatalogSkeleton } from "../Skeleton.js";
import { PosterCard } from "../PosterCard.js";
import { isTvFocused, tvFocusHighlight } from "../focus.js";
import { openMedia } from "../media-nav.js";
import { colors } from "../theme.js";
import { webBg } from "../webStyle.js";
import type { ScreenChromeProps } from "./types.js";

const FILTERS: Array<{ id: MyListFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "movies", label: "Movies" },
  { id: "series", label: "Series" },
  { id: "not_started", label: "Not started" },
];

function listIdentity(media: Media): { type: "movie" | "tv"; tmdbId: number } | null {
  const tmdbId = media.identity.tmdbId;
  if (tmdbId == null) return null;
  if (media.identity.mediaType === "movie") return { type: "movie", tmdbId };
  if (media.identity.mediaType === "tv" || media.identity.mediaType === "episode") {
    return { type: "tv", tmdbId };
  }
  return null;
}

function FilterChip({
  label,
  active,
  onPress,
  showFocusRing,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  showFocusRing: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => [
        styles.chip,
        active && styles.chipOn,
        showFocusRing && isTvFocused(state) && tvFocusHighlight,
      ]}
    >
      <Text style={[styles.chipText, active && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function MyListScreen({
  layout,
  nav,
  header,
  focusMode = "touch",
  appearance = "native",
}: ScreenChromeProps) {
  const tv = focusMode === "tv";
  const web = appearance === "web";
  const cols = layout.gridColumns ?? 2;
  const qc = useQueryClient();
  const [filter, setFilter] = useState<MyListFilter>("all");
  const [sort, setSort] = useState<MyListSort>("date_added_desc");
  const [managing, setManaging] = useState(false);

  const query = useQuery({
    queryKey: ["mylist"],
    queryFn: () => myList(),
  });

  const remove = useMutation({
    mutationFn: (media: Media) => {
      const id = listIdentity(media);
      if (!id) throw new Error("Cannot remove this title from My List");
      return toggleMyList(id.type, id.tmdbId);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["mylist"] });
      void qc.invalidateQueries({ queryKey: ["home"] });
    },
  });

  const items = useMemo(
    () =>
      arrangeMyList(query.data?.items ?? [], query.data?.keys ?? [], {
        filter,
        sort,
      }),
    [query.data?.items, query.data?.keys, filter, sort],
  );

  const open = (item: Media) =>
    openMedia({ navigate: (_n, params) => nav.openDetails(params) }, item);

  const emptyCopy =
    filter === "all"
      ? "Nothing on your list yet. Add titles with + My List."
      : filter === "not_started"
        ? "Everything on your list has been started."
        : `No ${filter === "movies" ? "movies" : "series"} on your list.`;

  return (
    <View style={[styles.page, web && { backgroundColor: webBg }]}>
      {header}
      <View
        style={[
          styles.body,
          {
            paddingHorizontal: layout.pageX,
            paddingTop: header ? 8 : web ? (layout.headerH ?? 68) + 28 : 16,
          },
        ]}
      >
        {web && !header ? <Text style={styles.heading}>My List</Text> : null}
        <View style={styles.toolbar}>
          <View style={styles.chips}>
            {FILTERS.map((entry) => (
              <FilterChip
                key={entry.id}
                label={entry.label}
                active={filter === entry.id}
                showFocusRing={tv}
                onPress={() => setFilter(entry.id)}
              />
            ))}
          </View>
          <View style={styles.tools}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                sort === "date_added_desc"
                  ? "Sort by date added, newest first"
                  : "Sort by date added, oldest first"
              }
              onPress={() =>
                setSort((cur: MyListSort) =>
                  cur === "date_added_desc" ? "date_added_asc" : "date_added_desc",
                )
              }
              style={(state) => [
                styles.sortBtn,
                tv && isTvFocused(state) && tvFocusHighlight,
              ]}
            >
              <Text style={styles.sortText}>
                Date added · {sort === "date_added_desc" ? "Newest" : "Oldest"}
              </Text>
            </Pressable>
            <Button
              label={managing ? "Done" : "Manage"}
              variant={managing ? "primary" : "ghost"}
              showFocusRing={tv}
              onPress={() => setManaging((v) => !v)}
              style={styles.manageBtn}
            />
          </View>
        </View>

        {query.isLoading ? (
          <View style={{ marginHorizontal: -layout.pageX }}>
            <CatalogSkeleton layout={layout} cards={cols * 3} />
          </View>
        ) : null}
        {query.isError ? (
          <View style={styles.message}>
            <Text accessibilityRole="alert" style={styles.error}>
              {(query.error as Error).message}
            </Text>
            <Button label="Try again" onPress={() => void query.refetch()} showFocusRing={tv} />
          </View>
        ) : null}
        {query.isSuccess ? (
          <FlatList
            data={items}
            numColumns={cols}
            key={`${cols}-${managing ? "m" : "b"}`}
            columnWrapperStyle={{ gap: layout.cardGap }}
            contentContainerStyle={{ paddingBottom: 48, gap: 12 }}
            keyExtractor={(item, i) => mediaListKey(item) ?? `${item.metadata.title}-${i}`}
            ListEmptyComponent={<Text style={styles.empty}>{emptyCopy}</Text>}
            renderItem={({ item }) => {
              const id = listIdentity(item);
              return (
                <View style={styles.cardWrap}>
                  <PosterCard
                    media={item}
                    layout={layout}
                    variant={web && tv ? "focus" : web ? "hover" : "caption"}
                    showFocusRing={tv}
                    borderRadius={web || tv ? 8 : 6}
                    onPress={() => open(item)}
                  />
                  {managing && id ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.metadata.title} from My List`}
                      disabled={remove.isPending}
                      onPress={() => remove.mutate(item)}
                      style={(state) => [
                        styles.removeBtn,
                        tv && isTvFocused(state) && styles.removeBtnFocused,
                      ]}
                    >
                      <Text style={styles.removeMark}>×</Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            }}
          />
        ) : null}
        {remove.error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {(remove.error as Error).message}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
  heading: {
    color: "#fff",
    fontSize: 32,
    fontWeight: "700",
    letterSpacing: -0.4,
    marginBottom: 16,
  },
  toolbar: {
    gap: 12,
    marginBottom: 16,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    backgroundColor: "transparent",
  },
  chipOn: {
    backgroundColor: "#fff",
    borderColor: "#fff",
  },
  chipText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  chipTextOn: { color: "#000" },
  tools: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
  },
  sortBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: colors.bg2,
  },
  sortText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  manageBtn: { minWidth: 110 },
  cardWrap: { position: "relative", marginBottom: 4 },
  removeBtn: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.78)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.55)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 4,
  },
  removeBtnFocused: {
    borderColor: colors.focus,
    backgroundColor: "rgba(0,0,0,0.92)",
    transform: [{ scale: 1.08 }],
  },
  removeMark: { color: "#fff", fontSize: 22, lineHeight: 24, fontWeight: "600", marginTop: -1 },
  message: { gap: 12, marginTop: 8 },
  empty: { color: colors.muted, fontSize: 15, marginTop: 8 },
  error: { color: colors.danger, marginVertical: 8 },
});
