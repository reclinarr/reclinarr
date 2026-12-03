import { eq } from "drizzle-orm";
import type { AppDb } from "../db/client.js";
import { settings } from "../db/schema.js";

export type AlertMediaType = "movie" | "tv";

export interface ReminderEntry {
  mediaType: AlertMediaType;
  tmdbId: number;
  title: string;
  posterUrl?: string;
  createdAt: string;
}

export interface AlertStoreState {
  /** Keys the user has dismissed for ready-to-play alerts (`movie:123`, `tv:456`). */
  seenReadyKeys: string[];
  reminders: ReminderEntry[];
}

export function alertMediaKey(mediaType: AlertMediaType, tmdbId: number): string {
  return `${mediaType}:${tmdbId}`;
}

function storageKey(userId: string): string {
  return `alerts.${userId}`;
}

function emptyState(): AlertStoreState {
  return { seenReadyKeys: [], reminders: [] };
}

function parseState(raw: string | undefined): AlertStoreState {
  if (!raw) return emptyState();
  try {
    const parsed = JSON.parse(raw) as Partial<AlertStoreState>;
    const seenReadyKeys = Array.isArray(parsed.seenReadyKeys)
      ? parsed.seenReadyKeys.filter((k): k is string => typeof k === "string")
      : [];
    const reminders = Array.isArray(parsed.reminders)
      ? parsed.reminders.filter((r): r is ReminderEntry => {
          return (
            r != null &&
            typeof r === "object" &&
            (r.mediaType === "movie" || r.mediaType === "tv") &&
            typeof r.tmdbId === "number" &&
            typeof r.title === "string" &&
            typeof r.createdAt === "string"
          );
        })
      : [];
    return { seenReadyKeys, reminders };
  } catch {
    return emptyState();
  }
}

/** Persistent Remind Me list + dismissed ready-to-play notification keys. */
export class AlertsStore {
  constructor(private readonly db: AppDb) {}

  get(userId: string): AlertStoreState {
    const row = this.db
      .select()
      .from(settings)
      .where(eq(settings.key, storageKey(userId)))
      .all()[0];
    return parseState(row?.value);
  }

  private save(userId: string, state: AlertStoreState): AlertStoreState {
    const next: AlertStoreState = {
      seenReadyKeys: [...new Set(state.seenReadyKeys)].slice(0, 500),
      reminders: state.reminders.slice(0, 200),
    };
    const now = new Date();
    this.db
      .insert(settings)
      .values({
        key: storageKey(userId),
        value: JSON.stringify(next),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: JSON.stringify(next), updatedAt: now },
      })
      .run();
    return next;
  }

  hasReminder(userId: string, mediaType: AlertMediaType, tmdbId: number): boolean {
    const key = alertMediaKey(mediaType, tmdbId);
    return this.get(userId).reminders.some((r) => alertMediaKey(r.mediaType, r.tmdbId) === key);
  }

  addReminder(
    userId: string,
    entry: Omit<ReminderEntry, "createdAt"> & { createdAt?: string },
  ): AlertStoreState {
    const state = this.get(userId);
    const key = alertMediaKey(entry.mediaType, entry.tmdbId);
    const without = state.reminders.filter((r) => alertMediaKey(r.mediaType, r.tmdbId) !== key);
    return this.save(userId, {
      ...state,
      reminders: [
        {
          mediaType: entry.mediaType,
          tmdbId: entry.tmdbId,
          title: entry.title,
          ...(entry.posterUrl ? { posterUrl: entry.posterUrl } : {}),
          createdAt: entry.createdAt ?? new Date().toISOString(),
        },
        ...without,
      ],
    });
  }

  removeReminder(userId: string, mediaType: AlertMediaType, tmdbId: number): AlertStoreState {
    const state = this.get(userId);
    const key = alertMediaKey(mediaType, tmdbId);
    return this.save(userId, {
      ...state,
      reminders: state.reminders.filter((r) => alertMediaKey(r.mediaType, r.tmdbId) !== key),
    });
  }

  markSeen(userId: string, keys: string[]): AlertStoreState {
    const state = this.get(userId);
    const valid = keys.filter((k) => /^(movie|tv):\d+$/.test(k));
    if (!valid.length) return state;
    return this.save(userId, {
      ...state,
      seenReadyKeys: [...state.seenReadyKeys, ...valid],
    });
  }
}
