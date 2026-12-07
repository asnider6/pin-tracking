import { describe, expect, it } from "vitest";
import { needsBackup } from "./backup";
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
