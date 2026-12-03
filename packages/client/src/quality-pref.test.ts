import { describe, expect, it } from "vitest";
import { loadVideoQualityPref, saveVideoQualityPref } from "./quality-pref.js";
import { memoryStorage } from "./storage.js";

describe("video quality preference", () => {
  it("defaults to auto when unset", async () => {
    const storage = memoryStorage();
    expect(await loadVideoQualityPref(storage)).toBe("auto");
  });

  it("persists a max quality rung", async () => {
    const storage = memoryStorage();
    await saveVideoQualityPref("720", storage);
    expect(await loadVideoQualityPref(storage)).toBe("720");
  });
});
