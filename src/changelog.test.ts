import { describe, expect, it } from "vitest";
import pkg from "../package.json";
import { APP_VERSION, changelog } from "./changelog";

describe("changelog", () => {
  it("lists the running version first, and it matches package.json so a release can't forget to log it", () => {
    expect(changelog[0]?.version).toBe(pkg.version);
    expect(APP_VERSION).toBe(pkg.version);
  });

  it("has dated, versioned entries with at least one change each", () => {
    expect(changelog.length).toBeGreaterThan(0);
    changelog.forEach((entry) => {
      expect(entry.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.changes.length).toBeGreaterThan(0);
    });
  });

  it("has no repeated versions", () => {
    expect(new Set(changelog.map((e) => e.version)).size).toBe(changelog.length);
  });
});
