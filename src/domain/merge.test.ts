import { describe, expect, it } from "vitest";
import { mergeImport } from "./merge";
import { EPOCH_ISO, newPin, type Pin } from "./pin";

const at = (iso: string, partial: Partial<Pin> = {}): Pin => newPin({ ...partial, updatedAt: iso, dateAdded: iso });
const t1 = "2026-01-01T00:00:00.000Z";
const t2 = "2026-02-01T00:00:00.000Z";
const t3 = "2026-03-01T00:00:00.000Z";
const now = new Date("2026-12-07T09:00:00.000Z");

describe("mergeImport", () => {
  it("adds unknown ids, updates newer rows, leaves the rest, and summarizes", () => {
    const stale = at(t1, { name: "Stale" });
    const same = at(t2, { name: "Same" });
    const existing = [stale, same];
    const incoming = [{ ...stale, name: "Fresh", updatedAt: t3 }, same, at(t1, { name: "New" })];
    const { pins, summary } = mergeImport(existing, incoming);
    expect(summary).toEqual({ added: 1, updated: 1, unchanged: 1 });
    expect(pins.map((p) => p.name).toSorted()).toEqual(["Fresh", "New", "Same"]);
  });

  it("stamps added and replaced pins with now, and leaves an older incoming pin alone", () => {
    const stale = at(t2, { name: "Stale" });
    const newer = at(t3, { name: "Newer" });
    const { pins, summary } = mergeImport(
      [stale, newer],
      [{ ...stale, name: "Fresh", updatedAt: t3 }, { ...newer, name: "Older", updatedAt: t1 }, at(t1, { name: "New" })],
      now,
    );
    expect(summary).toEqual({ added: 1, updated: 1, unchanged: 1 });
    const stamp = (name: string) => pins.find((p) => p.name === name)?.updatedAt;
    expect(stamp("Fresh")).toBe(now.toISOString());
    expect(stamp("New")).toBe(now.toISOString());
    expect(stamp("Newer")).toBe(t3);
  });

  it("is idempotent: importing the same list twice changes nothing the second time", () => {
    const incoming = [at(t1, { name: "A" }), at(t2, { name: "B" })];
    const first = mergeImport([], incoming);
    const second = mergeImport(first.pins, incoming, now);
    expect(first.summary).toEqual({ added: 2, updated: 0, unchanged: 0 });
    expect(second.summary).toEqual({ added: 0, updated: 0, unchanged: 2 });
    expect(second.pins).toEqual(first.pins);
  });

  it("does not let an older import overwrite newer edits", () => {
    const current = at(t3, { name: "Edited" });
    const { pins, summary } = mergeImport([current], [{ ...current, name: "Old", updatedAt: t1 }]);
    expect(summary.unchanged).toBe(1);
    expect(pins[0]?.name).toBe("Edited");
  });

  it("keeps the existing photo when the update has none", () => {
    const photo = new Blob(["x"]);
    const current = at(t1, { name: "A", photo });
    const { pins } = mergeImport([current], [{ ...current, name: "B", photo: null, updatedAt: t2 }]);
    expect(pins[0]).toMatchObject({ name: "B" });
    expect(pins[0]?.photo).toBe(photo);
  });

  it("keeps the current photo hash too when the replacement has no photo", () => {
    const current = at(t1, { name: "A", photo: new Blob(["x"]), photoHash: "hash-of-x" });
    const { pins } = mergeImport([current], [{ ...current, name: "B", photo: null, photoHash: null, updatedAt: t2 }], now);
    expect(pins[0]?.photoHash).toBe("hash-of-x");
  });

  it("never deletes pins missing from the import", () => {
    const keep = at(t1, { name: "Keep" });
    expect(mergeImport([keep], []).pins).toEqual([keep]);
  });

  it("collapses duplicate ids inside the import, newest wins, counted once", () => {
    const a = at(t1, { name: "Old" });
    const { pins, summary } = mergeImport([], [a, { ...a, name: "Newest", updatedAt: t3 }, { ...a, name: "Mid", updatedAt: t2 }]);
    expect(summary).toEqual({ added: 1, updated: 0, unchanged: 0 });
    expect(pins.map((p) => p.name)).toEqual(["Newest"]);
  });

  it("stamps new pins that have no real timestamp with now, so they count as unsaved changes", () => {
    const now = new Date("2026-12-06T12:00:00.000Z");
    const handMade = at(EPOCH_ISO, { name: "From a spreadsheet" });
    const { pins } = mergeImport([], [handMade], now);
    expect(pins[0]?.updatedAt).toBe("2026-12-06T12:00:00.000Z");
  });

  it("re-importing a hand-made file changes nothing and never overwrites a later edit", () => {
    const now = new Date("2026-12-06T12:00:00.000Z");
    const handMade = at(EPOCH_ISO, { name: "Sheet row" });
    const first = mergeImport([], [handMade], now);
    const edited = first.pins.map((p) => ({ ...p, name: "Edited on phone", updatedAt: "2026-12-07T00:00:00.000Z" }));
    const second = mergeImport(edited, [handMade], new Date("2026-12-08T00:00:00.000Z"));
    expect(second.summary).toEqual({ added: 0, updated: 0, unchanged: 1 });
    expect(second.pins[0]?.name).toBe("Edited on phone");
  });
});
