import { describe, expect, it } from "vitest";
import {
  getIptvEnabled,
  loadIptvEnabled,
  saveIptvEnabled,
  subscribeIptvEnabled,
} from "./iptv-pref.js";
import { memoryStorage } from "./storage.js";

describe("iptv preference", () => {
  it("defaults to enabled when unset", async () => {
    const storage = memoryStorage();
    expect(await loadIptvEnabled(storage)).toBe(true);
    expect(getIptvEnabled()).toBe(true);
  });

  it("persists off and notifies subscribers", async () => {
    const storage = memoryStorage();
    let ticks = 0;
    const stop = subscribeIptvEnabled(() => {
      ticks += 1;
    });
    await saveIptvEnabled(false, storage);
    expect(await loadIptvEnabled(storage)).toBe(false);
    expect(getIptvEnabled()).toBe(false);
    expect(ticks).toBe(1);
    await saveIptvEnabled(true, storage);
    expect(await loadIptvEnabled(storage)).toBe(true);
    expect(ticks).toBe(2);
    stop();
  });
});
