import { describe, expect, it } from "vitest";
import { formatMoney, parseCurrency, parseMoney } from "./money";

describe("parseMoney", () => {
  it("parses dollars with symbols and commas", () => {
    expect(parseMoney("$1,234.50", "CAD")).toEqual({ ok: true, value: { cents: 123450, currency: "CAD" } });
  });
  it("trims whitespace and uses the given currency", () => {
    expect(parseMoney(" 12 ", "USD")).toEqual({ ok: true, value: { cents: 1200, currency: "USD" } });
  });
  it("treats blank as not recorded, not zero", () => {
    expect(parseMoney("", "CAD")).toEqual({ ok: true, value: null });
    expect(parseMoney("   ", "CAD")).toEqual({ ok: true, value: null });
  });
  it("keeps a recorded zero", () => {
    expect(parseMoney("0", "CAD")).toEqual({ ok: true, value: { cents: 0, currency: "CAD" } });
  });
  it("rejects garbage and negatives", () => {
    expect(parseMoney("abc", "CAD")).toEqual({ ok: false });
    expect(parseMoney("-5", "CAD")).toEqual({ ok: false });
    expect(parseMoney("1.234", "CAD")).toEqual({ ok: false });
  });
  it("avoids floating point drift", () => {
    expect(parseMoney("1.15", "CAD")).toEqual({ ok: true, value: { cents: 115, currency: "CAD" } });
  });
});

describe("formatMoney", () => {
  it("formats CAD plainly and USD with a prefix", () => {
    expect(formatMoney({ cents: 1500, currency: "CAD" })).toBe("$15.00");
    expect(formatMoney({ cents: 1500, currency: "USD" })).toBe("US$15.00");
    expect(formatMoney({ cents: 123450, currency: "CAD" })).toBe("$1,234.50");
  });
  it("formats null as empty", () => {
    expect(formatMoney(null)).toBe("");
  });
});

describe("parseCurrency", () => {
  it("reads usd case-insensitively and defaults everything else to CAD", () => {
    expect(parseCurrency("usd")).toBe("USD");
    expect(parseCurrency(" US$ ")).toBe("USD");
    expect(parseCurrency("cad")).toBe("CAD");
    expect(parseCurrency("")).toBe("CAD");
    expect(parseCurrency("EUR")).toBe("CAD");
  });
});
