import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { invalidateSeerrTitle } from "../cache.js";
import type { AppContext } from "../context.js";
import { requireFullAccess } from "../plugins/auth.js";
import { alertMediaKey } from "../services/alerts.js";
import { enrichRequestSummaries } from "../services/request-enrichment.js";
import { resolveMediaByTmdb } from "../services/media-enrichment.js";

async function linkedSeerrUser(ctx: AppContext, jellyfinUserId: string): Promise<number> {
  const seerrUser = await ctx.seerr.seerrUserIdForJellyfin(jellyfinUserId);
  if (seerrUser === null) {
    throw Object.assign(
      new Error("Your account isn't set up in Seerr yet. Ask the server owner to import it in Seerr."),
      { statusCode: 403 },
    );
  }
  return seerrUser;
}

export interface ReadyNotification {
  key: string;
  kind: "ready";
  mediaType: "movie" | "tv";
  tmdbId: number;
  title: string;
  posterUrl?: string;
  createdAt?: string;
  /** True when the user used Remind Me for this title. */
  fromReminder: boolean;
}

export async function registerAlertRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get("/api/notifications", async (req) => {
    const { session, userContext } = await requireFullAccess(ctx, req);
    const state = ctx.alerts.get(session.jellyfinUserId);
    const seen = new Set(state.seenReadyKeys);
    const reminderKeys = new Set(
      state.reminders.map((r) => alertMediaKey(r.mediaType, r.tmdbId)),
    );

    const readyByKey = new Map<string, ReadyNotification>();

    if (ctx.seerr.listRequests) {
      const listed = await ctx.seerr
        .listRequests({
          asUser: await linkedSeerrUser(ctx, session.jellyfinUserId),
          take: 40,
          skip: 0,
          filter: "all",
        })
        .catch(() => ({ items: [], total: 0 }));
      const enriched = await enrichRequestSummaries(ctx, userContext, listed.items);
      for (const item of enriched) {
        if (!item.playable || typeof item.tmdbId !== "number") continue;
        const key = alertMediaKey(item.mediaType, item.tmdbId);
        if (seen.has(key)) continue;
        readyByKey.set(key, {
          key,
          kind: "ready",
          mediaType: item.mediaType,
          tmdbId: item.tmdbId,
          title: item.title,
          ...(item.posterUrl ? { posterUrl: item.posterUrl } : {}),
          ...(item.createdAt ? { createdAt: item.createdAt } : {}),
          fromReminder: reminderKeys.has(key),
        });
      }
    }

    // Reminders that became playable even if they fell off the recent request page.
    for (const reminder of state.reminders) {
      const key = alertMediaKey(reminder.mediaType, reminder.tmdbId);
      if (seen.has(key) || readyByKey.has(key)) continue;
      const media = await ctx.jellyfin
        .findByTmdb(userContext, reminder.tmdbId, reminder.mediaType)
        .catch(() => null);
      const jellyfin = media?.availability.find((a) => a.provider === "jellyfin");
      if (!jellyfin?.canPlay) continue;
      readyByKey.set(key, {
        key,
        kind: "ready",
        mediaType: reminder.mediaType,
        tmdbId: reminder.tmdbId,
        title: reminder.title,
        ...(reminder.posterUrl ? { posterUrl: reminder.posterUrl } : {}),
        createdAt: reminder.createdAt,
        fromReminder: true,
      });
    }

    const items = [...readyByKey.values()].sort((a, b) =>
      (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
    );
    return {
      items,
      unreadCount: items.length,
      reminders: state.reminders,
    };
  });

  app.post("/api/notifications/seen", async (req) => {
    const { session } = await requireFullAccess(ctx, req);
    const body = z
      .object({
        keys: z.array(z.string()).max(100),
      })
      .parse(req.body);
    const state = ctx.alerts.markSeen(session.jellyfinUserId, body.keys);
    return { ok: true as const, seenReadyKeys: state.seenReadyKeys };
  });

  app.get("/api/reminders/has", async (req) => {
    const { session } = await requireFullAccess(ctx, req);
    const query = z
      .object({
        mediaType: z.enum(["movie", "tv"]),
        tmdbId: z.coerce.number().int().positive(),
      })
      .parse(req.query);
    return {
      onList: ctx.alerts.hasReminder(session.jellyfinUserId, query.mediaType, query.tmdbId),
    };
  });

  /**
   * Netflix-like Remind Me: create a Seerr request (when still requestable) and
   * persist a reminder so Ready to play notifications stay tied to Coming Soon.
   */
  app.post("/api/reminders/toggle", async (req) => {
    const { session, userContext } = await requireFullAccess(ctx, req);
    const body = z
      .object({
        mediaType: z.enum(["movie", "tv"]),
        tmdbId: z.number().int().positive(),
        /** When true, only remove the local reminder (does not cancel Seerr). */
        removeOnly: z.boolean().optional(),
      })
      .parse(req.body);

    const { mediaType, tmdbId } = body;
    const already = ctx.alerts.hasReminder(session.jellyfinUserId, mediaType, tmdbId);

    if (already || body.removeOnly) {
      const state = ctx.alerts.removeReminder(session.jellyfinUserId, mediaType, tmdbId);
      return { ok: true as const, onList: false, reminders: state.reminders, media: null };
    }

    const resolved = await resolveMediaByTmdb(ctx, userContext, mediaType, tmdbId);
    const media = resolved?.media ?? null;
    const title = media?.metadata.title ?? `${mediaType === "tv" ? "Series" : "Movie"} ${tmdbId}`;
    const posterUrl = media?.metadata.posterUrl;

    const seerr = media?.availability.find((a) => a.provider === "seerr");
    let requested = false;
    if (seerr?.requestable) {
      try {
        await ctx.seerr.requestMedia(
          { tmdbId, mediaType },
          {
            asUser: await linkedSeerrUser(ctx, session.jellyfinUserId),
            seasons: mediaType === "tv" ? "all" : undefined,
          },
        );
        requested = true;
        invalidateSeerrTitle(ctx.cache, tmdbId);
      } catch {
        // Already requested / quota / Seerr flake — still keep the Remind Me row.
      }
    }

    const state = ctx.alerts.addReminder(session.jellyfinUserId, {
      mediaType,
      tmdbId,
      title,
      ...(posterUrl ? { posterUrl } : {}),
    });

    const refreshed = await resolveMediaByTmdb(ctx, userContext, mediaType, tmdbId).catch(
      () => null,
    );
    return {
      ok: true as const,
      onList: true,
      reminders: state.reminders,
      media: refreshed?.media ?? media,
      requested,
    };
  });
}
