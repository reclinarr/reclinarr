import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { resolvePreferredAction, type Media } from "@reclinarr/shared";
import {
  isUpcomingMedia,
  me,
  mediaByTmdb,
  primaryAction,
  requestMedia,
  toggleReminder,
} from "@reclinarr/client";

const DOWNLOAD_POLL_MS = 4_000;
const APPROVAL_POLL_MS = 5_000;
/** Seerr said available but Jellyfin may still be scanning — poll a bit slower. */
const IMPORT_POLL_MS = 8_000;

function shouldTrackRequest(kind: ReturnType<typeof primaryAction>["kind"], label: string): boolean {
  return kind === "requested" || kind === "downloading" || label === "Almost ready";
}

/** Refetch every list that shows a request state, after a request was submitted. */
export function invalidateRequestLists(qc: QueryClient): void {
  for (const queryKey of [["requests"], ["home"], ["catalog"], ["search"], ["media", "similar"]]) {
    void qc.invalidateQueries({ queryKey });
  }
}

/** Demo accounts (store review) can't request titles or start IPTV downloads; the API refuses both. */
export function useIsDemoUser(): boolean {
  const session = useQuery({ queryKey: ["me"], queryFn: () => me() });
  return session.data?.user.demo === true;
}

/** Overlay fresh Seerr/Jellyfin state onto `base` without dropping its IPTV/cache entries. */
function withLiveRequestState(base: Media, live: Media | undefined): Media {
  if (!live) return base;
  const seerr = live.availability.find((a) => a.provider === "seerr");
  const jellyfin = live.availability.find((a) => a.provider === "jellyfin" && a.canPlay);
  const availability = [
    ...base.availability.filter(
      (a) => !(seerr && a.provider === "seerr") && !(jellyfin && a.provider === "jellyfin"),
    ),
    ...(jellyfin ? [jellyfin] : []),
    ...(seerr ? [seerr] : []),
  ];
  return { ...base, availability, preferredAction: resolvePreferredAction(availability) };
}

/**
 * Seerr request flow for one title: `request()` submits it, then the title is polled
 * so the primary button moves Request → Requested → Downloading n% → Almost ready → Play.
 */
export function useMediaRequest(media: Media | null | undefined) {
  const qc = useQueryClient();
  const demo = useIsDemoUser();
  const type = media?.identity.mediaType;
  const tmdbId = media?.identity.tmdbId;
  const target =
    (type === "movie" || type === "tv") && typeof tmdbId === "number" ? { type, tmdbId } : null;
  const [tracking, setTracking] = useState(false);
  const seedAction = media ? primaryAction(media) : null;

  const live = useQuery({
    queryKey: ["media", target?.type, target?.tmdbId],
    queryFn: () => mediaByTmdb(target!.type, target!.tmdbId),
    enabled: Boolean(
      target &&
        (tracking ||
          (seedAction != null && shouldTrackRequest(seedAction.kind, seedAction.label))),
    ),
    refetchInterval: (q) => {
      const liveMedia = q.state.data?.media;
      const action = liveMedia ? primaryAction(liveMedia) : seedAction;
      if (!action) return false;
      if (action.kind === "play") return false;
      if (action.kind === "downloading") return DOWNLOAD_POLL_MS;
      if (action.label === "Almost ready") return IMPORT_POLL_MS;
      if (action.kind === "requested") return APPROVAL_POLL_MS;
      return false;
    },
  });

  const submit = useMutation({
    mutationFn: async () => {
      if (!media || !target) throw new Error("Nothing to request");
      if (isUpcomingMedia(media)) {
        return toggleReminder(target.type, target.tmdbId);
      }
      return requestMedia(media.identity);
    },
    onSuccess: () => {
      setTracking(true);
      if (target) void qc.invalidateQueries({ queryKey: ["media", target.type, target.tmdbId] });
      invalidateRequestLists(qc);
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["reminders"] });
    },
  });

  const effective = useMemo(
    () => (media ? withLiveRequestState(media, live.data?.media) : media),
    [media, live.data?.media],
  );
  const resolved = effective
    ? submit.isPending
      ? {
          ...primaryAction(effective),
          kind: "requested" as const,
          label: isUpcomingMedia(effective) ? "Reminding…" : "Requesting…",
        }
      : primaryAction(effective)
    : null;
  const action =
    demo && effective && resolved?.kind !== "play"
      ? { kind: "none" as const, label: "Not available", progress: null, hint: "" }
      : resolved;

  return {
    media: effective,
    action,
    request: () => {
      if (target && !demo && !submit.isPending) submit.mutate();
    },
    pending: submit.isPending,
    error: submit.error,
  };
}
