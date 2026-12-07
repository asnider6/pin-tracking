import { describe, expect, it } from "vitest";
import { convert, defaultRate, fetchRate, isValidRate, parseStoredRate, type Rate } from "./currency";

const rate: Rate = { cadPerUsd: 1.37, asOf: "" };

describe("convert", () => {
  it("converts USD to CAD and back with rounding to cents", () => {
    expect(convert({ cents: 1000, currency: "USD" }, "CAD", rate)).toEqual({ cents: 1370, currency: "CAD" });
    expect(convert({ cents: 1370, currency: "CAD" }, "USD", rate)).toEqual({ cents: 1000, currency: "USD" });
  });
  it("returns the same money when currencies match", () => {
    const money = { cents: 999, currency: "CAD" } as const;
    expect(convert(money, "CAD", rate)).toEqual(money);
  });
});

describe("isValidRate", () => {
  it("accepts only finite positive numbers", () => {
    expect(isValidRate(1.37)).toBe(true);
    expect([0, -1, NaN, Infinity].map(isValidRate)).toEqual([false, false, false, false]);
  });
});

describe("defaultRate", () => {
  it("is a valid rate", () => {
    expect(isValidRate(defaultRate.cadPerUsd)).toBe(true);
  });
});

const respond = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

describe("fetchRate", () => {
  it("reads the rate and date from the API response", async () => {
    const result = await fetchRate(respond({ date: "2026-12-05", rates: { CAD: 1.4 } }));
    expect(result).toEqual({ cadPerUsd: 1.4, asOf: "2026-12-05" });
  });
  it("returns null when the network fails", async () => {
    const failing = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await fetchRate(failing)).toBeNull();
  });
  it("returns null for a non-OK response or an invalid rate", async () => {
    expect(await fetchRate(respond({}, false))).toBeNull();
    expect(await fetchRate(respond({ date: "2026-12-05", rates: { CAD: 0 } }))).toBeNull();
    expect(await fetchRate(respond({ rates: {} }))).toBeNull();
  });
});

describe("parseStoredRate", () => {
  it("reads a stored rate and falls back to the default for anything invalid", () => {
    expect(parseStoredRate(JSON.stringify({ cadPerUsd: 1.4, asOf: "2026-12-05" }))).toEqual({ cadPerUsd: 1.4, asOf: "2026-12-05" });
    expect(parseStoredRate(null)).toEqual(defaultRate);
    expect(parseStoredRate("not json")).toEqual(defaultRate);
    expect(parseStoredRate(JSON.stringify({ cadPerUsd: 0, asOf: "" }))).toEqual(defaultRate);
    expect(parseStoredRate(JSON.stringify({ cadPerUsd: "1.4" }))).toEqual(defaultRate);
  });
});
