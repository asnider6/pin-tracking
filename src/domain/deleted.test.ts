import { describe, expect, it } from "vitest";
import { daysLeft, DELETED_KEEP_DAYS, purgeBefore, restoredAt } from "./deleted";

describe("deleted", () => {
  it("keeps deleted pins for 30 days", () => {
    expect(DELETED_KEEP_DAYS).toBe(30);
  });

  it("purges what was deleted before 30 days ago", () => {
    expect(purgeBefore(new Date("2026-12-31T00:00:00Z"))).toBe("2026-12-01T00:00:00.000Z");
  });

  it("counts whole days left, never below 0", () => {
    const deletedAt = "2026-12-01T00:00:00.000Z";
    expect(daysLeft(deletedAt, new Date("2026-12-01T00:00:01Z"))).toBe(30);
    expect(daysLeft(deletedAt, new Date("2026-12-30T12:00:00Z"))).toBe(1);
    expect(daysLeft(deletedAt, new Date("2026-12-31T00:00:00Z"))).toBe(0);
    expect(daysLeft(deletedAt, new Date("2027-02-01T00:00:00Z"))).toBe(0);
  });

  it("stamps a restore with now when the deletion is in the past or unknown", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    expect(restoredAt(now, "2026-12-08T11:00:00.000Z")).toBe("2026-12-08T12:00:00.000Z");
    expect(restoredAt(now, null)).toBe("2026-12-08T12:00:00.000Z");
  });

  it("stamps a restore one millisecond after a deletion dated in the future", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    expect(restoredAt(now, "2026-12-09T00:00:00.000Z")).toBe("2026-12-09T00:00:00.001Z");
  });
});
