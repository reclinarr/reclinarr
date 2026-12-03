import { IPTV_ENABLED_KEY, readStorage, writeStorage, type KeyValueStorage } from "./storage.js";

/** In-memory copy so chrome can react without waiting on storage. Default: on. */
let cachedEnabled = true;
const listeners = new Set<() => void>();

function parseEnabled(raw: string | null): boolean {
  if (raw == null || raw === "") return true;
  return raw === "1" || raw === "true";
}

function notify() {
  for (const listener of listeners) listener();
}

/** Current IPTV/Live TV feature flag (defaults to enabled). */
export function getIptvEnabled(): boolean {
  return cachedEnabled;
}

export function subscribeIptvEnabled(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Sync read for web/localStorage; falls back to the cached value for async stores. */
export function loadIptvEnabledSync(storage?: KeyValueStorage): boolean {
  if (!storage) return cachedEnabled;
  const raw = storage.getItem(IPTV_ENABLED_KEY);
  // AsyncStorage returns a Promise — keep the last known value.
  if (typeof raw !== "string" && raw !== null) return cachedEnabled;
  cachedEnabled = parseEnabled(raw);
  return cachedEnabled;
}

export async function loadIptvEnabled(storage?: KeyValueStorage): Promise<boolean> {
  const raw = await readStorage(storage, IPTV_ENABLED_KEY);
  cachedEnabled = parseEnabled(raw);
  return cachedEnabled;
}

export async function saveIptvEnabled(
  enabled: boolean,
  storage?: KeyValueStorage,
): Promise<void> {
  cachedEnabled = enabled;
  if (storage) {
    await writeStorage(storage, IPTV_ENABLED_KEY, enabled ? "1" : "0");
  }
  notify();
}
