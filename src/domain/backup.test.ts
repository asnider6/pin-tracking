import { describe, expect, it } from "vitest";
import { backupNudge, needsBackup } from "./backup";
import { newPin } from "./pin";

const at = (iso: string) => newPin({ name: "A" }, new Date(iso));

describe("needsBackup", () => {
  it("is false when there is nothing to back up", () => {
    expect(needsBackup([], null)).toBe(false);
  });
  it("is true when there are pins and no export yet", () => {
    expect(needsBackup([at("2026-01-01T00:00:00Z")], null)).toBe(true);
  });
  it("is false right after an export and true after a later edit", () => {
    const pin = at("2026-01-01T00:00:00Z");
    expect(needsBackup([pin], "2026-01-02T00:00:00Z")).toBe(false);
    expect(needsBackup([pin, at("2026-01-03T00:00:00Z")], "2026-01-02T00:00:00Z")).toBe(true);
  });
});

describe("backupNudge", () => {
  const pin = at("2026-01-01T00:00:00Z");
  const now = new Date("2026-03-01T00:00:00Z");

  it("says nothing when there are no pins", () => {
    expect(backupNudge([], null, now)).toBeNull();
  });
  it("says nothing right after a backup with no changes since", () => {
    expect(backupNudge([pin], "2026-02-20T00:00:00Z", now)).toBeNull();
  });
  it("mentions changes made since the last backup", () => {
    expect(backupNudge([pin], "2025-12-31T00:00:00Z", new Date("2026-01-05T00:00:00Z"))).toBe(
      "You've changed things since your last backup.",
    );
  });
  it("asks for a backup when the last one is over 30 days old, even with no changes", () => {
    expect(backupNudge([pin], "2026-01-15T00:00:00Z", now)).toBe("It's been a while since your last backup. Tap Backup to save a copy.");
  });
  it("does not nag at exactly 30 days", () => {
    expect(backupNudge([pin], "2026-01-30T00:00:00Z", now)).toBeNull();
  });
});

describe("backupNudge with online backup", () => {
  const pin = at("2026-01-01T00:00:00Z");
  const now = new Date("2026-03-01T00:00:00Z");

  it("says nothing when online backup is working, even with no backup file", () => {
    expect(backupNudge([pin], null, now, { status: "ok", pending: 0 })).toBeNull();
    expect(backupNudge([pin], null, now, { status: "syncing", pending: 2 })).toBeNull();
  });
  it("says what isn't backed up when online backup is failing", () => {
    expect(backupNudge([pin], null, now, { status: "failed", pending: 3 })).toBe(
      "Not backed up yet (3 changes). Open the app with a connection to back up.",
    );
  });
  it("passes the failure reason on to the nudge", () => {
    expect(backupNudge([pin], null, now, { status: "failed", pending: 1, reason: "unreadable" })).toBe(
      "Not backed up yet (1 change). Update this app to keep backing up.",
    );
  });
  it("keeps today's rules when online backup is off", () => {
    expect(backupNudge([pin], null, now, { status: "off", pending: 0 })).toBe("You've changed things since your last backup.");
  });
});
