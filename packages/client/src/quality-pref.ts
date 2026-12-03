import { VideoQualitySchema, type VideoQuality } from "@reclinarr/shared";
import { QUALITY_PREF_KEY, readStorage, writeStorage, type KeyValueStorage } from "./storage.js";

function parseQuality(raw: string | null): VideoQuality {
  const parsed = VideoQualitySchema.safeParse(raw);
  return parsed.success ? parsed.data : "auto";
}

export function loadVideoQualityPrefSync(storage?: KeyValueStorage): VideoQuality {
  if (!storage) return "auto";
  const raw = storage.getItem(QUALITY_PREF_KEY);
  if (typeof raw !== "string") return "auto";
  return parseQuality(raw);
}

export async function loadVideoQualityPref(storage?: KeyValueStorage): Promise<VideoQuality> {
  return parseQuality(await readStorage(storage, QUALITY_PREF_KEY));
}

export async function saveVideoQualityPref(
  quality: VideoQuality,
  storage?: KeyValueStorage,
): Promise<void> {
  if (!storage) return;
  const next = VideoQualitySchema.parse(quality);
  await writeStorage(storage, QUALITY_PREF_KEY, next);
}
