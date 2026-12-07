import { describe, expect, it } from "vitest";
import { newPin, type Pin } from "./pin";
import { lookupLinks, progressFor, seriesDefaults, setProgress } from "./sets";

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

describe("lookupLinks", () => {
  const links = lookupLinks("Stitch & Co #1");
  const href = (label: string) => new URL(links.find((link) => link.label === label)!.href);

  it("offers PinPics, Pin Trading Database and eBay sold prices, in that order", () => {
    expect(links.map((link) => link.label)).toEqual(["PinPics", "Pin Trading Database", "eBay sold prices"]);
  });
  it("searches PinPics by the pin's name", () => {
    expect(href("PinPics").origin + href("PinPics").pathname).toBe("https://pinpics.com/pins/");
    expect(href("PinPics").searchParams.get("filter_name")).toBe("Stitch & Co #1");
  });
  it("searches Pin Trading Database by the pin's name", () => {
    expect(href("Pin Trading Database").origin + href("Pin Trading Database").pathname).toBe("https://www.pintradingdb.com/pinList.php");
    expect(href("Pin Trading Database").searchParams.get("txtSearch")).toBe("Stitch & Co #1");
  });
  it("shows only sold, completed eBay listings on ebay.ca, searching for the name as a Disney pin", () => {
    const url = href("eBay sold prices");
    expect(url.origin + url.pathname).toBe("https://www.ebay.ca/sch/i.html");
    expect(url.searchParams.get("_nkw")).toBe("Stitch & Co #1 disney pin");
    expect(url.searchParams.get("LH_Sold")).toBe("1");
    expect(url.searchParams.get("LH_Complete")).toBe("1");
  });
  it("trims the name", () => {
    expect(new URL(lookupLinks("  Dumbo ")[0]!.href).searchParams.get("filter_name")).toBe("Dumbo");
  });
});

describe("progressFor", () => {
  it("finds the set a pin's series belongs to, however it is spelled", () => {
    const pins = [pin("Ghosts", { setSize: 4 }), pin("ghosts ")];
    expect(progressFor(pins, " GHOSTS")).toMatchObject({ name: "Ghosts", size: 4, owned: 2 });
  });
  it("is null for a blank or unknown series", () => {
    expect(progressFor([pin("Ghosts")], "")).toBeNull();
    expect(progressFor([pin("Ghosts")], "Other")).toBeNull();
  });
});
