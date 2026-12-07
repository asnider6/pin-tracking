import { describe, expect, it } from "vitest";
import { newPin, type Pin } from "./pin";
import { setProgress } from "./sets";
import { cardLines, tradeChunks, tradeText } from "./shareText";

const secret: Partial<Pin> = {
  pricePaid: { cents: 123456, currency: "CAD" },
  estimatedValue: { cents: 987654, currency: "USD" },
  source: "SECRET-SOURCE",
  notes: "SECRET-NOTES",
  dateAcquired: "2031-02-03",
};

const progressOf = (pins: readonly Pin[]) => setProgress(pins)[0] ?? null;

describe("cardLines", () => {
  const pin = newPin({
    name: "Stitch Pirate",
    series: "Pirates",
    setSize: 5,
    manufacturer: "PALM",
    releaseYear: 2024,
    editionDetail: "LE 500",
    condition: "mint",
    ...secret,
  });

  it("never includes price, source, notes or date, even when they are filled in", () => {
    const all = JSON.stringify(cardLines(pin, progressOf([pin])));
    ["123456", "1234.56", "987654", "9876.54", "SECRET-SOURCE", "SECRET-NOTES", "2031"].forEach((leak) => expect(all).not.toContain(leak));
  });

  it("gives the name, then series with set progress, maker, year, edition and condition in order", () => {
    const lines = cardLines(pin, progressOf([pin, newPin({ series: "Pirates" })]));
    expect(lines.title).toBe("Stitch Pirate");
    expect(lines.subtitle).toEqual(["Pirates, 2 of 5 owned", "PALM", "2024", "LE 500", "Mint"]);
  });

  it("skips anything blank and the progress when no set size is known", () => {
    const plain = newPin({ name: "Plain", series: "Loose" });
    expect(cardLines(plain, progressOf([plain])).subtitle).toEqual(["Loose"]);
    expect(cardLines(newPin({ name: "Bare" }), null).subtitle).toEqual([]);
  });

  it("says whether it is owned, wanted or owned and for trade", () => {
    expect(cardLines(newPin({ name: "A" }), null).status).toBe("Own");
    expect(cardLines(newPin({ name: "A", isOwned: false }), null).status).toBe("Want");
    expect(cardLines(newPin({ name: "A", forTrade: true }), null).status).toBe("Own, for trade");
  });
});

describe("tradeText", () => {
  it("lists only owned pins that are for trade, sorted by name, with edition and condition but no prices", () => {
    const text = tradeText([
      newPin({ name: "Zed", forTrade: true, condition: "good", ...secret }),
      newPin({ name: "Alpha", forTrade: true, editionDetail: "LE 100" }),
      newPin({ name: "Not for trade" }),
      newPin({ name: "Wanted", isOwned: false, forTrade: true }),
    ]);
    expect(text).toBe("Alpha, LE 100\nZed, Good");
    expect(text).not.toContain("SECRET");
    expect(text).not.toContain("1234");
  });
  it("is empty when nothing is for trade", () => {
    expect(tradeText([newPin({ name: "A" })])).toBe("");
  });
});

describe("tradeChunks", () => {
  it("splits pins into pages of twelve", () => {
    const pins = Array.from({ length: 13 }, (_, i) => newPin({ name: `P${i}` }));
    expect(tradeChunks(pins).map((page) => page.length)).toEqual([12, 1]);
  });
  it("is empty for no pins", () => {
    expect(tradeChunks([])).toEqual([]);
  });
});
