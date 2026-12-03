import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createDb } from "../db/client.js";
import { AlertsStore, alertMediaKey } from "./alerts.js";

function makeStore() {
  return new AlertsStore(createDb(mkdtempSync(join(tmpdir(), "reclinarr-alerts-"))));
}

describe("AlertsStore", () => {
  it("tracks reminders and seen ready keys per user", () => {
    const alerts = makeStore();
    expect(alerts.hasReminder("u1", "movie", 1)).toBe(false);

    alerts.addReminder("u1", {
      mediaType: "movie",
      tmdbId: 1,
      title: "Soon",
      posterUrl: "https://example.com/p.jpg",
    });
    expect(alerts.hasReminder("u1", "movie", 1)).toBe(true);
    expect(alerts.get("u1").reminders[0]?.title).toBe("Soon");
    expect(alerts.hasReminder("u2", "movie", 1)).toBe(false);

    alerts.markSeen("u1", [alertMediaKey("movie", 1), "bogus"]);
    expect(alerts.get("u1").seenReadyKeys).toEqual(["movie:1"]);

    alerts.removeReminder("u1", "movie", 1);
    expect(alerts.hasReminder("u1", "movie", 1)).toBe(false);
    expect(alerts.get("u1").seenReadyKeys).toEqual(["movie:1"]);
  });
});
