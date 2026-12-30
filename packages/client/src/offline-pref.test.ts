import { describe, expect, it } from "vitest";
import {
  getOfflineDownloadsEnabled,
  loadOfflineDownloadsEnabled,
  saveOfflineDownloadsEnabled,
  subscribeOfflineDownloadsEnabled,
} from "./offline-pref.js";
import { memoryStorage } from "./storage.js";

describe("offline downloads preference", () => {
  it("defaults to disabled when unset", async () => {
    const storage = memoryStorage();
    expect(await loadOfflineDownloadsEnabled(storage)).toBe(false);
    expect(getOfflineDownloadsEnabled()).toBe(false);
  });

  it("persists on and notifies subscribers", async () => {
    const storage = memoryStorage();
    let ticks = 0;
    const stop = subscribeOfflineDownloadsEnabled(() => {
      ticks += 1;
    });
    await saveOfflineDownloadsEnabled(true, storage);
    expect(await loadOfflineDownloadsEnabled(storage)).toBe(true);
    expect(getOfflineDownloadsEnabled()).toBe(true);
    expect(ticks).toBe(1);
    await saveOfflineDownloadsEnabled(false, storage);
    expect(await loadOfflineDownloadsEnabled(storage)).toBe(false);
    expect(ticks).toBe(2);
    stop();
  });
});
