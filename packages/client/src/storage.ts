export interface KeyValueStorage {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem?(key: string): void | Promise<void>;
}

export const DEVICE_ID_KEY = "reclinarr_device_id";
export const SUBTITLE_PREF_KEY = "reclinarr_subtitle_pref";
export const AUDIO_LANG_PREF_KEY = "reclinarr_audio_lang_pref";
/** Default max streaming quality: `auto` | `2160` | `1080` | `720` | `480`. */
export const QUALITY_PREF_KEY = "reclinarr_video_quality_pref";
/** `"1"` / `"0"` — Live TV / IPTV chrome and routes. Missing key means enabled. */
export const IPTV_ENABLED_KEY = "reclinarr_iptv_enabled";
/** `"1"` / `"0"` — mobile offline downloads of Jellyfin library titles. Default off. */
export const OFFLINE_DOWNLOADS_ENABLED_KEY = "reclinarr_offline_downloads_enabled";
export const BW_PROBE_CACHE_KEY = "reclinarr.bwProbe";

export async function readStorage(storage: KeyValueStorage | undefined, key: string): Promise<string | null> {
  if (!storage) return null;
  return storage.getItem(key);
}

export async function writeStorage(
  storage: KeyValueStorage | undefined,
  key: string,
  value: string,
): Promise<void> {
  if (!storage) return;
  await storage.setItem(key, value);
}

export function memoryStorage(initial?: Record<string, string>): KeyValueStorage {
  const map = new Map(Object.entries(initial ?? {}));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}
