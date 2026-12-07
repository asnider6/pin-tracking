import { describe, expect, it } from "vitest";
import { duplicatePin, hasDetails, markGotIt, newPin } from "./pin";

describe("newPin", () => {
  it("fills defaults and a unique id", () => {
    const a = newPin({ name: "Stitch" });
    const b = newPin({ name: "Stitch" });
    expect(a.id).not.toBe(b.id);
    expect(a.isOwned).toBe(true);
    expect(a.forTrade).toBe(false);
    expect(a.photo).toBeNull();
    expect(a.pricePaid).toBeNull();
    expect(a.characters).toEqual([]);
    expect(a.updatedAt).toBe(a.dateAdded);
    expect(newPin({ isOwned: false }).isOwned).toBe(false);
  });
});

describe("duplicatePin", () => {
  it("makes a new copy", () => {
    const original = newPin({
      name: "Mickey 50th",
      category: "Anniversary",
      notes: "boxed",
      manufacturer: "PALM",
      characters: ["Mickey"],
      pricePaid: { cents: 1500, currency: "USD" },
      estimatedValue: { cents: 4000, currency: "CAD" },
      source: "Magic Kingdom",
      forTrade: true,
      dateAcquired: "2026-01-02",
      photo: new Blob(["x"]),
    });
    const copy = duplicatePin(original);
    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe("Mickey 50th");
    expect(copy.category).toBe("Anniversary");
    expect(copy.notes).toBe("boxed");
    expect(copy.manufacturer).toBe("PALM");
    expect(copy.characters).toEqual(["Mickey"]);
    expect(copy.estimatedValue).toEqual({ cents: 4000, currency: "CAD" });
    expect(copy.photo).toBe(original.photo);
    expect(copy.pricePaid).toBeNull();
    expect(copy.source).toBe("");
    expect(copy.dateAcquired).toBe("");
    expect(copy.forTrade).toBe(false);
    expect(original.pricePaid).toEqual({ cents: 1500, currency: "USD" });
    expect(original.source).toBe("Magic Kingdom");
  });
});

describe("setSize and hasDetails", () => {
  it("has no set size by default and keeps it on a duplicate", () => {
    expect(newPin().setSize).toBeNull();
    expect(duplicatePin(newPin({ setSize: 5 })).setSize).toBe(5);
  });
  it("reports whether a pin has any of the More details fields filled in", () => {
    expect(hasDetails(null)).toBe(false);
    expect(hasDetails(newPin({ name: "A", notes: "n", source: "s" }))).toBe(false);
    expect(hasDetails(newPin({ series: "X" }))).toBe(true);
    expect(hasDetails(newPin({ setSize: 3 }))).toBe(true);
    expect(hasDetails(newPin({ characters: ["Mickey"] }))).toBe(true);
    expect(hasDetails(newPin({ forTrade: true }))).toBe(true);
    expect(hasDetails(newPin({ condition: "mint" }))).toBe(true);
  });
});

describe("markGotIt", () => {
  const wanted = newPin(
    {
      name: "Ariel",
      isOwned: false,
      category: "Mystery",
      setSize: 5,
      photo: new Blob(["x"]),
      estimatedValue: { cents: 3000, currency: "CAD" },
    },
    new Date("2026-01-01T00:00:00Z"),
  );
  const got = markGotIt(
    wanted,
    { pricePaid: { cents: 1800, currency: "USD" }, source: "Epcot", dateAcquired: "2026-12-07" },
    new Date("2026-12-07T10:00:00Z"),
  );

  it("moves the pin to owned and records what she paid, where and when", () => {
    expect(got).toMatchObject({ isOwned: true, pricePaid: { cents: 1800, currency: "USD" }, source: "Epcot", dateAcquired: "2026-12-07" });
  });
  it("bumps updatedAt so it counts as a change for backups", () => {
    expect(got.updatedAt).toBe("2026-12-07T10:00:00.000Z");
  });
  it("changes nothing else about the pin", () => {
    expect({ ...got, isOwned: wanted.isOwned, pricePaid: null, source: "", dateAcquired: "", updatedAt: wanted.updatedAt }).toEqual(wanted);
  });
});
