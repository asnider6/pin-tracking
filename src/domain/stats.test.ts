import { describe, expect, it } from "vitest";
import type { DisplayContext } from "./collection";
import { newPin, type Money, type Pin } from "./pin";
import { collectionStats } from "./stats";

const cad = (cents: number): Money => ({ cents, currency: "CAD" });
const usd = (cents: number): Money => ({ cents, currency: "USD" });
const display: DisplayContext = { currency: "CAD", rate: { cadPerUsd: 1.5, asOf: "" } };
const usdDisplay: DisplayContext = { ...display, currency: "USD" };

describe("collectionStats", () => {
  it("handles an empty collection without errors", () => {
    expect(collectionStats([], display)).toEqual({
      counts: { owned: 0, wanted: 0, forTrade: 0 },
      spent: cad(0),
      worth: cad(0),
      difference: null,
      mostValuable: null,
      mostExpensive: null,
      top: { characters: [], makers: [], sources: [] },
      acquiredPerYear: [],
    });
  });

  it("counts owned, wanted and for-trade pins (for trade only counts pins she owns)", () => {
    const stats = collectionStats(
      [newPin(), newPin({ forTrade: true }), newPin({ isOwned: false }), newPin({ isOwned: false, forTrade: true })],
      display,
    );
    expect(stats.counts).toEqual({ owned: 2, wanted: 2, forTrade: 1 });
  });

  it("totals money for owned pins only, converted to the display currency", () => {
    const pins = [
      newPin({ pricePaid: usd(1000), estimatedValue: cad(4000) }),
      newPin({ pricePaid: cad(500) }),
      newPin({ isOwned: false, pricePaid: cad(99999), estimatedValue: cad(99999) }),
    ];
    expect(collectionStats(pins, display)).toMatchObject({ spent: cad(2000), worth: cad(4000) });
    expect(collectionStats(pins, usdDisplay)).toMatchObject({ spent: usd(1333), worth: usd(2667) });
  });

  it("works out worth minus spent using only pins that have both amounts", () => {
    const pins = [
      newPin({ pricePaid: cad(1000), estimatedValue: cad(4000) }),
      newPin({ pricePaid: cad(5000) }),
      newPin({ estimatedValue: cad(7000) }),
    ];
    expect(collectionStats(pins, display).difference).toEqual(cad(3000));
  });
  it("can be negative, and is null when no pin has both amounts", () => {
    expect(collectionStats([newPin({ pricePaid: cad(5000), estimatedValue: cad(1000) })], display).difference).toEqual(cad(-4000));
    expect(collectionStats([newPin({ pricePaid: cad(5000) })], display).difference).toBeNull();
  });

  it("finds the most valuable and most expensive owned pins by converted amount", () => {
    const cheap = newPin({ name: "Cheap", pricePaid: cad(100), estimatedValue: cad(200) });
    const dear = newPin({ name: "Dear", pricePaid: usd(5000), estimatedValue: cad(100) });
    const gem = newPin({ name: "Gem", pricePaid: cad(300), estimatedValue: usd(9000) });
    const wanted = newPin({ name: "Wanted", isOwned: false, pricePaid: cad(999999), estimatedValue: cad(999999) });
    const stats = collectionStats([cheap, dear, gem, wanted], display);
    expect(stats.mostExpensive?.name).toBe("Dear");
    expect(stats.mostValuable?.name).toBe("Gem");
  });

  it("ranks characters, makers and sources by how many owned pins have them, merging spellings", () => {
    const pins = [
      newPin({ characters: ["Stitch", "Mickey"], manufacturer: "PALM", source: "Epcot" }),
      newPin({ characters: ["stitch"], manufacturer: "palm", source: "Epcot" }),
      newPin({ characters: ["Stitch"], manufacturer: "LoungeFly", source: "  " }),
      newPin({ isOwned: false, characters: ["Ariel"], manufacturer: "Wishmaker", source: "Nowhere" }),
    ];
    const { top } = collectionStats(pins, display);
    expect(top.characters).toEqual([
      { label: "Stitch", count: 3 },
      { label: "Mickey", count: 1 },
    ]);
    expect(top.makers).toEqual([
      { label: "PALM", count: 2 },
      { label: "LoungeFly", count: 1 },
    ]);
    expect(top.sources).toEqual([{ label: "Epcot", count: 2 }]);
  });

  it("keeps only the top five, breaking ties by name", () => {
    const pins = ["G", "F", "E", "D", "C", "B", "A"].map((name) => newPin({ characters: [name] }));
    expect(collectionStats(pins, display).top.characters.map((c) => c.label)).toEqual(["A", "B", "C", "D", "E"]);
  });

  it("counts pins acquired per year, oldest first, ignoring blanks and wanted pins", () => {
    const pins = [
      newPin({ dateAcquired: "2024-05-01" }),
      newPin({ dateAcquired: "2023-12-31" }),
      newPin({ dateAcquired: "2024-01-15" }),
      newPin({ dateAcquired: "" }),
      newPin({ isOwned: false, dateAcquired: "2020-01-01" }),
      newPin({ dateAcquired: "not a date" }),
    ];
    expect(collectionStats(pins, display).acquiredPerYear).toEqual([
      { year: 2023, count: 1 },
      { year: 2024, count: 2 },
    ]);
  });

  it("is recalculated from whatever pins it is given", () => {
    const pin: Pin = newPin({ pricePaid: cad(1000) });
    expect(collectionStats([pin], display).spent).toEqual(cad(1000));
    expect(collectionStats([{ ...pin, pricePaid: cad(2500) }], display).spent).toEqual(cad(2500));
  });
});
