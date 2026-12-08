import { describe, expect, it } from "vitest";
import { shouldShowSafetyNotice } from "./safetyNotice";

const base = { pinCount: 1, lastExportedAt: null, seen: false };

describe("shouldShowSafetyNotice", () => {
  it("shows for someone with pins who has never backed up and hasn't seen it", () => {
    expect(shouldShowSafetyNotice(base)).toBe(true);
    expect(shouldShowSafetyNotice({ ...base, pinCount: 300 })).toBe(true);
  });
  it("does not show when there is nothing to lose yet", () => {
    expect(shouldShowSafetyNotice({ ...base, pinCount: 0 })).toBe(false);
  });
  it("does not show once she has made a backup", () => {
    expect(shouldShowSafetyNotice({ ...base, lastExportedAt: "2026-12-01T10:00:00.000Z" })).toBe(false);
  });
  it("does not show again after she has seen it", () => {
    expect(shouldShowSafetyNotice({ ...base, seen: true })).toBe(false);
  });
});
