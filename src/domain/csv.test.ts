import { describe, expect, it } from "vitest";
import { fromCSV, toCSV, type CsvRow } from "./csv";
import { newPin, type Pin } from "./pin";

const toRow = (pin: Pin): CsvRow => {
  const { photo: _photo, ...rest } = pin;
  return { ...rest, photoFile: "" };
};
const noPhoto = () => "";

const tricky = newPin({
  name: 'Mickey, "50th"\nAnniversary 🎉',
  pricePaid: { cents: 1550, currency: "USD" },
  estimatedValue: { cents: 4000, currency: "CAD" },
  characters: ["Mickey", "Minnie"],
  forTrade: true,
  releaseYear: 2021,
  editionType: "limited",
  editionDetail: "LE 500, #123",
  condition: "mint",
  dateAcquired: "2026-01-02",
  manufacturer: "PALM",
  series: "Fairy Tale Moments",
  setSize: 5,
  isOwned: false,
  notes: "line1\nline2",
});
const empty = newPin({ name: "Plain" });

describe("toCSV / fromCSV", () => {
  it("round-trips tricky text, currencies, characters and extra fields", () => {
    const { rows, errors } = fromCSV(toCSV([tricky, empty], noPhoto));
    expect(errors).toEqual([]);
    expect(rows).toEqual([toRow(tricky), toRow(empty)]);
  });

  it("writes amounts as plain decimals with their own currency columns", () => {
    const lines = toCSV([tricky], noPhoto).split("\n");
    expect(lines[0]).toBe(
      "id,name,owned,price_paid,price_paid_currency,estimated_value,estimated_value_currency,source,category,notes,date_added,updated_at,edition_type,edition_detail,for_trade,date_acquired,condition,series,release_year,manufacturer,characters,set_size,photo",
    );
    expect(toCSV([tricky], noPhoto)).toContain(",15.50,USD,40.00,CAD,");
    expect(toCSV([tricky], noPhoto)).toContain("Mickey;Minnie");
  });

  it("uses the photo file name the caller supplies", () => {
    const { rows } = fromCSV(toCSV([empty], () => "abc.jpg"));
    expect(rows[0]?.photoFile).toBe("abc.jpg");
  });

  it("reads a BOM and CRLF file the same as a clean one", () => {
    const clean = toCSV([tricky, empty], noPhoto);
    const excel = "﻿" + clean.replaceAll("\n", "\r\n");
    expect(fromCSV(excel)).toEqual(fromCSV(clean));
  });

  it("keeps good rows and reports a bad price by spreadsheet row number", () => {
    const text = "id,name,price_paid\na,One,5\nb,Two,abc\nc,Three,7\n";
    const { rows, errors } = fromCSV(text);
    expect(rows.map((r) => r.name)).toEqual(["One", "Three"]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("row 3");
  });

  it("returns nothing for a header-only file", () => {
    expect(fromCSV("id,name\n")).toEqual({ rows: [], errors: [] });
    expect(fromCSV("")).toEqual({ rows: [], errors: [] });
  });

  it("imports a minimal file with CAD amounts, generated ids and defaults", () => {
    const { rows, errors } = fromCSV("name,price_paid\nStitch,$12.50\nMinnie,\n");
    expect(errors).toEqual([]);
    expect(rows[0]?.pricePaid).toEqual({ cents: 1250, currency: "CAD" });
    expect(rows[1]?.pricePaid).toBeNull();
    expect(rows[0]?.id).not.toBe(rows[1]?.id);
    expect(rows[0]?.isOwned).toBe(true);
    expect(rows[0]?.forTrade).toBe(false);
    expect(rows[0]?.characters).toEqual([]);
  });

  it("reads an unknown or missing currency as CAD and usd case-insensitively", () => {
    const { rows } = fromCSV("name,price_paid,price_paid_currency\nA,5,usd\nB,5,EUR\nC,5,\n");
    expect(rows.map((r) => r.pricePaid?.currency)).toEqual(["USD", "CAD", "CAD"]);
  });

  it("accepts yes/no/true/false/1/0 for owned in any case", () => {
    const { rows } = fromCSV("name,owned\nA,YES\nB,No\nC,TRUE\nD,false\nE,1\nF,0\n");
    expect(rows.map((r) => r.isOwned)).toEqual([true, false, true, false, true, false]);
  });

  it("splits characters on semicolons and drops blanks", () => {
    const { rows } = fromCSV("name,characters\nA,Mickey; Minnie ;;\n");
    expect(rows[0]?.characters).toEqual(["Mickey", "Minnie"]);
  });

  it("strips semicolons from character names when writing", () => {
    const text = toCSV([newPin({ name: "A", characters: ["Mic;key"] })], noPhoto);
    expect(fromCSV(text).rows[0]?.characters).toEqual(["Mickey"]);
  });

  it("ignores unknown edition types and conditions, and rejects a blank name", () => {
    const { rows, errors } = fromCSV("name,edition_type,condition\nA,weird,shiny\n,open,mint\n");
    expect(rows[0]).toMatchObject({ editionType: "", condition: "" });
    expect(rows).toHaveLength(1);
    expect(errors[0]).toContain("row 3");
  });

  it("reports a bad release year", () => {
    const { rows, errors } = fromCSV("name,release_year\nA,twenty\nB,2019\n");
    expect(rows.map((r) => r.releaseYear)).toEqual([2019]);
    expect(errors[0]).toContain("row 2");
  });

  it("says so when a file has no name column instead of importing nothing silently", () => {
    const { rows, errors } = fromCSV("foo,bar\n1,2\n");
    expect(rows).toEqual([]);
    expect(errors).toEqual(["This file has no name column, so it doesn't look like a Pin Ledger backup."]);
  });

  it("gives rows without an id the same ids every time, and distinct ids to identical rows", () => {
    const text = "name,price_paid\nStitch,5\nStitch,5\nMinnie,7\n";
    const first = fromCSV(text).rows.map((r) => r.id);
    const second = fromCSV(text).rows.map((r) => r.id);
    expect(second).toEqual(first);
    expect(new Set(first).size).toBe(3);
  });

  it("keeps an explicit id", () => {
    expect(fromCSV("id,name\nmine-1,Stitch\n").rows[0]?.id).toBe("mine-1");
  });

  it("normalizes timestamps to ISO and treats unreadable ones as blank", () => {
    const { rows } = fromCSV("id,name,updated_at,date_added\na,A,2026-12-04T10:00:00Z,nonsense\nb,B,,\n");
    expect(rows[0]).toMatchObject({ updatedAt: "2026-12-04T10:00:00.000Z", dateAdded: "" });
    expect(rows[1]).toMatchObject({ updatedAt: "", dateAdded: "" });
  });
});

describe("set_size column", () => {
  it("reads a backup that has no set_size column as not recorded", () => {
    const { rows, errors } = fromCSV("name,series\nStitch,Pirates\n");
    expect(errors).toEqual([]);
    expect(rows[0]?.setSize).toBeNull();
  });
  it.each(["abc", "0", "1000", "2.5"])("skips a row whose set_size is %s", (bad) => {
    const { rows, errors } = fromCSV(`name,set_size\nStitch,${bad}\n`);
    expect(rows).toEqual([]);
    expect(errors[0]).toMatch(/set_size/);
  });
});
