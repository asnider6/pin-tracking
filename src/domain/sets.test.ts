import { describe, expect, it } from "vitest";
import { newPin, type Pin } from "./pin";
import { lookupUrl, seriesDefaults, setProgress } from "./sets";

const pin = (series: string, extra: Partial<Pin> = {}) => newPin({ name: "P", series, ...extra });
const find = (pins: readonly Pin[], name: string) => setProgress(pins).find((s) => s.name === name);

describe("setProgress", () => {
  it("treats series spelled with different case or spacing as one set", () => {
    const sets = setProgress([pin("Haunted Mansion"), pin("haunted mansion "), pin("HAUNTED  MANSION")]);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.pins).toHaveLength(3);
  });
  it("uses the first spelling by date added as the display name", () => {
    const early = pin("Haunted Mansion", { dateAdded: "2026-01-01T00:00:00.000Z" });
    const late = pin("haunted mansion", { dateAdded: "2026-02-01T00:00:00.000Z" });
    expect(setProgress([late, early])[0]?.name).toBe("Haunted Mansion");
  });
  it("takes the largest set size entered", () => {
    expect(find([pin("A", { setSize: 5 }), pin("A", { setSize: 6 }), pin("A")], "A")?.size).toBe(6);
  });
  it("counts owned and wanted pins and what is left to find", () => {
    const set = find([pin("A", { setSize: 5 }), pin("A"), pin("A", { isOwned: false })], "A");
    expect(set).toMatchObject({ owned: 2, wanted: 1, toFind: 3, complete: false });
  });
  it("leaves out pins with no series", () => {
    expect(setProgress([pin(""), pin("   ")])).toEqual([]);
  });
  it("is complete, with nothing left to find, when she owns as many as the size or more", () => {
    const set = find([pin("A", { setSize: 2 }), pin("A"), pin("A")], "A");
    expect(set).toMatchObject({ owned: 3, toFind: 0, complete: true });
  });
  it("has no size or count to find when no pin recorded a size", () => {
    expect(find([pin("A")], "A")).toMatchObject({ size: null, toFind: null, complete: false });
  });
  it("is recalculated from whatever pins it is given, so edits and deletes show up straight away", () => {
    const a = pin("A", { setSize: 3 });
    const b = pin("A");
    expect(find([a, b], "A")).toMatchObject({ owned: 2, toFind: 1 });
    expect(find([a], "A")).toMatchObject({ owned: 1, toFind: 2 });
    expect(find([{ ...a, setSize: 4 }, b], "A")).toMatchObject({ size: 4, toFind: 2 });
    expect(find([{ ...a, setSize: null }, b], "A")).toMatchObject({ size: null, toFind: null });
    expect(find([a, b, pin("A")], "A")).toMatchObject({ owned: 3, toFind: 0, complete: true });
  });
  it("lists unfinished sets first, then finished, then sets without a size, each by name", () => {
    const sets = setProgress([
      pin("Zed", { setSize: 3 }),
      pin("Mid", { setSize: 2 }),
      pin("Mid"),
      pin("Alpha", { setSize: 4 }),
      pin("Bare"),
      pin("Apple"),
    ]);
    expect(sets.map((set) => set.name)).toEqual(["Alpha", "Zed", "Mid", "Apple", "Bare"]);
  });
});

describe("seriesDefaults", () => {
  it("is null when no pin has that series", () => {
    expect(seriesDefaults([pin("Other")], "New")).toBeNull();
    expect(seriesDefaults([pin("Other")], "  ")).toBeNull();
  });
  it("gives the largest size and the most common maker and year, ignoring blanks and spelling differences", () => {
    const pins = [
      pin("Ghosts", { setSize: 4, manufacturer: "PALM", releaseYear: 2024 }),
      pin("ghosts ", { setSize: 5, manufacturer: "PALM", releaseYear: 2024 }),
      pin("Ghosts", { manufacturer: "LoungeFly", releaseYear: 2023 }),
      pin("Ghosts"),
    ];
    expect(seriesDefaults(pins, "GHOSTS")).toEqual({ setSize: 5, manufacturer: "PALM", releaseYear: 2024 });
  });
  it("uses null and blank where the other pins have nothing", () => {
    expect(seriesDefaults([pin("Ghosts")], "Ghosts")).toEqual({ setSize: null, manufacturer: "", releaseYear: null });
  });
});

describe("lookupUrl", () => {
  it("searches the web for the pin by name and encodes it safely", () => {
    const url = new URL(lookupUrl("Stitch & Co #1"));
    expect(url.origin).toBe("https://www.google.com");
    expect(url.searchParams.get("q")).toBe("Stitch & Co #1 disney pin");
  });
});
