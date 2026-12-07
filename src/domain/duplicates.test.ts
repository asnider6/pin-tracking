import { describe, expect, it } from "vitest";
import { findDuplicates, normalizeName } from "./duplicates";
import { newPin } from "./pin";

describe("normalizeName", () => {
  it("ignores case, punctuation and extra spaces", () => {
    expect(normalizeName("  Stitch   Pirate! ")).toBe("stitch pirate");
    expect(normalizeName("Mickey's 50th, (2021)")).toBe("mickeys 50th 2021");
  });
  it("keeps accented letters and digits", () => {
    expect(normalizeName("Pâté #1")).toBe("pâté 1");
  });
});

describe("findDuplicates", () => {
  const owned = newPin({ name: "Stitch Pirate" });
  const wanted = newPin({ name: "stitch  pirate!", isOwned: false });
  const other = newPin({ name: "Mickey" });

  it("finds pins with the same name however it is typed", () => {
    expect(findDuplicates([other, wanted, owned], "STITCH PIRATE").map((p) => p.id)).toEqual([owned.id, wanted.id]);
  });
  it("lists owned pins before wanted ones", () => {
    expect(findDuplicates([wanted, owned], "Stitch Pirate")[0]?.isOwned).toBe(true);
  });
  it("finds nothing for a blank or unmatched name", () => {
    expect(findDuplicates([owned], "")).toEqual([]);
    expect(findDuplicates([owned], " !! ")).toEqual([]);
    expect(findDuplicates([owned], "Stitch")).toEqual([]);
  });
  it("returns at most three", () => {
    const four = Array.from({ length: 4 }, () => newPin({ name: "Same" }));
    expect(findDuplicates(four, "Same")).toHaveLength(3);
  });
  it("can leave one pin out, such as the one being edited", () => {
    expect(findDuplicates([owned, wanted], "Stitch Pirate", owned.id).map((p) => p.id)).toEqual([wanted.id]);
  });
});
