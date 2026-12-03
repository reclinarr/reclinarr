import {
  OFFLINE_DOWNLOADS_ENABLED_KEY,
  readStorage,
  writeStorage,
  type KeyValueStorage,
} from "./storage.js";

/** Default off — optional mobile feature. */
let cachedEnabled = false;
const listeners = new Set<() => void>();

function parseEnabled(raw: string | null): boolean {
  return raw === "1" || raw === "true";
}

function notify() {
  for (const listener of listeners) listener();
}

export function getOfflineDownloadsEnabled(): boolean {
  return cachedEnabled;
}

export function subscribeOfflineDownloadsEnabled(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function loadOfflineDownloadsEnabled(
  storage?: KeyValueStorage,
): Promise<boolean> {
  const raw = await readStorage(storage, OFFLINE_DOWNLOADS_ENABLED_KEY);
  cachedEnabled = parseEnabled(raw);
  return cachedEnabled;
}

export async function saveOfflineDownloadsEnabled(
  enabled: boolean,
  storage?: KeyValueStorage,
): Promise<void> {
  cachedEnabled = enabled;
  if (storage) {
    await writeStorage(storage, OFFLINE_DOWNLOADS_ENABLED_KEY, enabled ? "1" : "0");
  }
  notify();
}
