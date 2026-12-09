import { describe, expect, it } from "vitest";
import { newPin } from "../domain/pin";
import { pendingChanges, syncNudge } from "./status";

const at = (iso: string) => ({ updatedAt: iso });

describe("pendingChanges", () => {
  const pins = [newPin(at("2026-12-01T10:00:00.000Z")), newPin(at("2026-12-03T10:00:00.000Z")), newPin(at("2026-12-05T10:00:00.000Z"))];

  it("counts every pin and deletion when never synced", () => {
    const deleted = [{ id: "gone", deletedAt: "2026-12-02T10:00:00.000Z" }];
    expect(pendingChanges(pins, deleted, null)).toBe(4);
  });

  it("counts pins edited after the last sync", () => {
    expect(pendingChanges(pins, [], "2026-12-02T00:00:00.000Z")).toBe(2);
  });

  it("counts deletions after the last sync", () => {
    const deleted = [
      { id: "old", deletedAt: "2026-12-01T12:00:00.000Z" },
      { id: "new", deletedAt: "2026-12-04T12:00:00.000Z" },
    ];
    expect(pendingChanges([], deleted, "2026-12-02T00:00:00.000Z")).toBe(1);
  });

  it("counts nothing when everything is older than the last sync", () => {
    expect(pendingChanges(pins, [], "2026-12-06T00:00:00.000Z")).toBe(0);
  });
});

describe("syncNudge", () => {
  it("is null unless the last sync failed", () => {
    expect(syncNudge({ status: "ok", pending: 3 })).toBeNull();
    expect(syncNudge({ status: "off", pending: 3 })).toBeNull();
    expect(syncNudge({ status: "syncing", pending: 3 })).toBeNull();
  });

  it("asks to open the app with a connection after a failure", () => {
    expect(syncNudge({ status: "failed", pending: 3 })).toBe("Not backed up yet (3 changes). Open the app with a connection to back up.");
    expect(syncNudge({ status: "failed", pending: 1 })).toBe("Not backed up yet (1 change). Open the app with a connection to back up.");
  });

  it("asks to open the app with a connection when the failure was the network", () => {
    expect(syncNudge({ status: "failed", pending: 2, reason: "offline" })).toBe(
      "Not backed up yet (2 changes). Open the app with a connection to back up.",
    );
  });

  it("asks to update the app when the online copy can't be used", () => {
    const update = "Not backed up yet (2 changes). Update this app to keep backing up.";
    expect(syncNudge({ status: "failed", pending: 2, reason: "unsupported" })).toBe(update);
    expect(syncNudge({ status: "failed", pending: 2, reason: "unreadable" })).toBe(update);
  });

  it("points to Backup when the server refused", () => {
    expect(syncNudge({ status: "failed", pending: 1, reason: "server" })).toBe(
      "Not backed up yet (1 change). See Backup for what went wrong.",
    );
  });

  it("stays quiet after a failure when nothing on this device is waiting", () => {
    expect(syncNudge({ status: "failed", pending: 0 })).toBeNull();
  });
});
