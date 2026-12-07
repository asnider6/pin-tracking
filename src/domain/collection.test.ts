import { describe, expect, it } from "vitest";
import { emptyFilter, facetValues, filterPins, sortPins, totals, type DisplayContext } from "./collection";
import { newPin, type Pin } from "./pin";

const cad = (cents: number) => ({ cents, currency: "CAD" as const });
const usd = (cents: number) => ({ cents, currency: "USD" as const });
const display: DisplayContext = { currency: "CAD", rate: { cadPerUsd: 1.5, asOf: "" } };

const mickey = newPin({
  name: "Mickey 50th",
  category: "Anniversary",
  manufacturer: "PALM",
  characters: ["Mickey", "Minnie"],
  pricePaid: usd(1000),
});
const stitch = newPin({
  name: "Stitch Pirate",
  isOwned: false,
  series: "Fairy Tale Moments",
  manufacturer: "LoungeFly",
  characters: ["Stitch"],
  forTrade: true,
  editionType: "limited",
  source: "Trade at Epcot",
  pricePaid: cad(2000),
  estimatedValue: cad(3000),
});
const plain = newPin({ name: "Plain", notes: "Boxed set", category: "anniversary" });
const pins: readonly Pin[] = [mickey, stitch, plain];
const names = (list: readonly Pin[]) => list.map((p) => p.name);

describe("filterPins", () => {
  it("matches the query case-insensitively across text fields", () => {
    const find = (query: string) => names(filterPins(pins, { ...emptyFilter, query }));
    expect(find("EPCOT")).toEqual(["Stitch Pirate"]);
    expect(find("boxed")).toEqual(["Plain"]);
    expect(find("fairy tale")).toEqual(["Stitch Pirate"]);
    expect(find("palm")).toEqual(["Mickey 50th"]);
    expect(find("minnie")).toEqual(["Mickey 50th"]);
  });
  it("filters by ownership", () => {
    expect(names(filterPins(pins, { ...emptyFilter, ownership: "want" }))).toEqual(["Stitch Pirate"]);
    expect(names(filterPins(pins, { ...emptyFilter, ownership: "own" }))).toEqual(["Mickey 50th", "Plain"]);
  });
  it("filters by character, manufacturer, edition and for-trade", () => {
    expect(names(filterPins(pins, { ...emptyFilter, character: "Stitch" }))).toEqual(["Stitch Pirate"]);
    expect(names(filterPins(pins, { ...emptyFilter, manufacturer: "PALM" }))).toEqual(["Mickey 50th"]);
    expect(names(filterPins(pins, { ...emptyFilter, editionType: "limited" }))).toEqual(["Stitch Pirate"]);
    expect(names(filterPins(pins, { ...emptyFilter, forTradeOnly: true }))).toEqual(["Stitch Pirate"]);
  });
  it("filters by category, exactly", () => {
    expect(names(filterPins(pins, { ...emptyFilter, category: "Anniversary" }))).toEqual(["Mickey 50th"]);
  });
});

describe("sortPins", () => {
  it("sorts by price in the display currency, nulls last, without mutating", () => {
    const input = [...pins];
    expect(names(sortPins(input, { key: "pricePaid", direction: "desc" }, display))).toEqual(["Stitch Pirate", "Mickey 50th", "Plain"]);
    expect(names(sortPins(input, { key: "pricePaid", direction: "asc" }, display))).toEqual(["Mickey 50th", "Stitch Pirate", "Plain"]);
    expect(input).toEqual(pins);
  });
  it("sorts by name", () => {
    expect(names(sortPins(pins, { key: "name", direction: "asc" }, display))).toEqual(["Mickey 50th", "Plain", "Stitch Pirate"]);
  });
});

describe("totals", () => {
  it("converts mixed currencies into the display currency", () => {
    expect(totals(pins, display)).toEqual({ count: 3, paid: cad(3500), estimated: cad(3000) });
    expect(totals(pins, { ...display, currency: "USD" })).toEqual({ count: 3, paid: usd(2333), estimated: usd(2000) });
  });
  it("is zero for an empty list", () => {
    expect(totals([], display)).toEqual({ count: 0, paid: cad(0), estimated: cad(0) });
  });
});

describe("facetValues", () => {
  it("dedupes case-insensitively and drops blanks", () => {
    expect(facetValues(pins, "category")).toEqual(["Anniversary"]);
  });
  it("includes seed values and used values", () => {
    expect(facetValues(pins, "manufacturer", ["LoungeFly", "PALM", "Other"])).toEqual(["LoungeFly", "Other", "PALM"]);
  });
  it("flattens characters", () => {
    expect(facetValues(pins, "characters")).toEqual(["Mickey", "Minnie", "Stitch"]);
  });
});
