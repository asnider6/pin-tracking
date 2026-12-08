import { parseCurrency, parseMoney } from "./money";
import type { Condition, EditionType, Money, Pin } from "./pin";

export type CsvRow = Omit<Pin, "photo"> & { readonly photoFile: string };

const COLUMNS = [
  "id",
  "name",
  "owned",
  "price_paid",
  "price_paid_currency",
  "estimated_value",
  "estimated_value_currency",
  "source",
  "category",
  "notes",
  "date_added",
  "updated_at",
  "edition_type",
  "edition_detail",
  "for_trade",
  "date_acquired",
  "condition",
  "series",
  "release_year",
  "manufacturer",
  "characters",
  "set_size",
  "photo",
] as const;

// ---------- writing ----------

const escapeCell = (value: string): string => (/[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
const yesNo = (value: boolean): string => (value ? "yes" : "no");
const amount = (money: Money | null): string => (money === null ? "" : (money.cents / 100).toFixed(2));
const currencyOf = (money: Money | null): string => money?.currency ?? "";

export const toCSV = (pins: readonly Pin[], photoFileFor: (pin: Pin) => string): string => {
  const cells = (pin: Pin): readonly string[] => [
    pin.id,
    pin.name,
    yesNo(pin.isOwned),
    amount(pin.pricePaid),
    currencyOf(pin.pricePaid),
    amount(pin.estimatedValue),
    currencyOf(pin.estimatedValue),
    pin.source,
    pin.category,
    pin.notes,
    pin.dateAdded,
    pin.updatedAt,
    pin.editionType,
    pin.editionDetail,
    yesNo(pin.forTrade),
    pin.dateAcquired,
    pin.condition,
    pin.series,
    pin.releaseYear === null ? "" : String(pin.releaseYear),
    pin.manufacturer,
    pin.characters.map((name) => name.replaceAll(";", "")).join(";"),
    pin.setSize === null ? "" : String(pin.setSize),
    photoFileFor(pin),
  ];
  return [COLUMNS, ...pins.map(cells)].map((row) => row.map(escapeCell).join(",")).join("\n") + "\n";
};

// ---------- reading ----------

type ParserState = {
  readonly rows: readonly (readonly string[])[];
  readonly row: readonly string[];
  readonly field: string;
  readonly inQuotes: boolean;
  readonly quoteSeen: boolean;
};

const initialState: ParserState = { rows: [], row: [], field: "", inQuotes: false, quoteSeen: false };

const endField = (s: ParserState): ParserState => ({ ...s, row: [...s.row, s.field], field: "" });
const endRow = (s: ParserState): ParserState => ({ ...s, rows: [...s.rows, [...s.row, s.field]], row: [], field: "" });

const step = (s: ParserState, ch: string): ParserState => {
  if (s.inQuotes && s.quoteSeen) {
    if (ch === '"') return { ...s, field: s.field + '"', quoteSeen: false };
    return step({ ...s, inQuotes: false, quoteSeen: false }, ch);
  }
  if (s.inQuotes) return ch === '"' ? { ...s, quoteSeen: true } : { ...s, field: s.field + ch };
  if (ch === '"' && s.field === "") return { ...s, inQuotes: true };
  if (ch === ",") return endField(s);
  if (ch === "\n") return endRow(s);
  if (ch === "\r") return s;
  return { ...s, field: s.field + ch };
};

const BOM = String.fromCharCode(0xfeff);
const stripBom = (text: string): string => (text.startsWith(BOM) ? text.slice(1) : text);

const parseCells = (text: string): readonly (readonly string[])[] => {
  const final = Array.from(stripBom(text)).reduce(step, initialState);
  const rows = final.field === "" && final.row.length === 0 ? final.rows : endRow(final).rows;
  return rows.filter((row) => row.some((cell) => cell.trim() !== "")).map((row) => row.map((cell) => cell.replaceAll("\r\n", "\n")));
};

const EDITION_TYPES: readonly EditionType[] = ["open", "limited", "limited-release", "other"];
const CONDITIONS: readonly Condition[] = ["mint", "good", "flawed"];

const oneOf = <T extends string>(allowed: readonly T[], text: string, fallback: T): T =>
  allowed.find((candidate) => candidate === text.trim().toLowerCase()) ?? fallback;

const parseBool = (text: string, whenBlank: boolean): boolean | null => {
  const t = text.trim().toLowerCase();
  if (t === "") return whenBlank;
  if (["yes", "true", "1", "y"].includes(t)) return true;
  if (["no", "false", "0", "n"].includes(t)) return false;
  return null;
};

const parseYear = (text: string): number | null | undefined => {
  const t = text.trim();
  if (t === "") return null;
  return /^\d{4}$/.test(t) ? Number(t) : undefined;
};

/** Blank is null (not recorded); a whole number from 1 to 999 is a number; anything else is undefined (invalid). */
const parseSetSize = (text: string): number | null | undefined => {
  const t = text.trim();
  if (t === "") return null;
  return /^\d{1,3}$/.test(t) && Number(t) >= 1 ? Number(t) : undefined;
};

/** A readable date/time becomes ISO text; blank or unreadable becomes "" so it can never win a merge by accident. */
const normalizeTimestamp = (text: string): string => {
  const time = text.trim() === "" ? Number.NaN : Date.parse(text.trim());
  return Number.isFinite(time) ? new Date(time).toISOString() : "";
};

const hash = (text: string, seed: number): string =>
  Array.from(text)
    .reduce((h, ch) => Math.imul(h ^ (ch.codePointAt(0) ?? 0), 16777619) >>> 0, seed)
    .toString(16)
    .padStart(8, "0");

const contentKey = (row: CsvRow): string =>
  JSON.stringify([row.name, row.category, row.source, row.series, row.manufacturer, row.dateAcquired, row.pricePaid, row.estimatedValue]);

/** Rows with no id get one derived from their content (plus a counter for identical rows), so re-importing the same file finds the same pins. */
const withStableIds = (rows: readonly CsvRow[]): readonly CsvRow[] =>
  rows.reduce<{ readonly out: readonly CsvRow[]; readonly seen: ReadonlyMap<string, number> }>(
    (acc, row) => {
      if (row.id !== "") return { out: [...acc.out, row], seen: acc.seen };
      const key = contentKey(row);
      const n = (acc.seen.get(key) ?? 0) + 1;
      return {
        out: [...acc.out, { ...row, id: `row-${hash(key, 2166136261)}${hash(key, 84696351)}-${n}` }],
        seen: new Map([...acc.seen, [key, n]]),
      };
    },
    { out: [], seen: new Map() },
  ).out;

type RowResult = { readonly ok: true; readonly row: CsvRow } | { readonly ok: false; readonly error: string };

const toRow = (cell: (column: string) => string, rowNumber: number): RowResult => {
  const paid = parseMoney(cell("price_paid"), parseCurrency(cell("price_paid_currency")));
  const estimated = parseMoney(cell("estimated_value"), parseCurrency(cell("estimated_value_currency")));
  const owned = parseBool(cell("owned"), true);
  const forTrade = parseBool(cell("for_trade"), false);
  const year = parseYear(cell("release_year"));
  const setSize = parseSetSize(cell("set_size"));
  const problems = [
    cell("name").trim() === "" ? "name is blank" : null,
    paid.ok ? null : `price_paid "${cell("price_paid")}" is not an amount`,
    estimated.ok ? null : `estimated_value "${cell("estimated_value")}" is not an amount`,
    owned === null ? `owned "${cell("owned")}" is not yes or no` : null,
    forTrade === null ? `for_trade "${cell("for_trade")}" is not yes or no` : null,
    year === undefined ? `release_year "${cell("release_year")}" is not a year` : null,
    setSize === undefined ? `set_size "${cell("set_size")}" is not a whole number from 1 to 999` : null,
  ].filter((problem): problem is string => problem !== null);
  if (
    problems.length > 0 ||
    !paid.ok ||
    !estimated.ok ||
    owned === null ||
    forTrade === null ||
    year === undefined ||
    setSize === undefined
  ) {
    return { ok: false, error: `Skipped row ${rowNumber}: ${problems.join("; ")}` };
  }
  return {
    ok: true,
    row: {
      id: cell("id").trim(),
      name: cell("name").trim(),
      photoHash: null,
      isOwned: owned,
      pricePaid: paid.value,
      estimatedValue: estimated.value,
      source: cell("source"),
      category: cell("category"),
      notes: cell("notes"),
      dateAdded: normalizeTimestamp(cell("date_added")),
      updatedAt: normalizeTimestamp(cell("updated_at")),
      editionType: oneOf(EDITION_TYPES, cell("edition_type"), ""),
      editionDetail: cell("edition_detail"),
      forTrade,
      dateAcquired: cell("date_acquired").trim(),
      condition: oneOf(CONDITIONS, cell("condition"), ""),
      series: cell("series"),
      releaseYear: year,
      manufacturer: cell("manufacturer"),
      characters: cell("characters")
        .split(";")
        .map((name) => name.trim())
        .filter((name) => name !== ""),
      setSize,
      photoFile: cell("photo").trim(),
    },
  };
};

/** Row numbers in errors match a spreadsheet: the header is row 1, so the first pin is row 2. */
export const fromCSV = (text: string): { readonly rows: readonly CsvRow[]; readonly errors: readonly string[] } => {
  const [header = [], ...body] = parseCells(text);
  const columnIndex = new Map(header.map((name, index) => [name.trim().toLowerCase(), index] as const));
  if (header.length > 0 && !columnIndex.has("name")) {
    return { rows: [], errors: ["This file has no name column, so it doesn't look like a Pin Ledger backup."] };
  }
  const results = body.map((cells, index) => toRow((column) => cells[columnIndex.get(column) ?? -1] ?? "", index + 2));
  return {
    rows: withStableIds(results.flatMap((result) => (result.ok ? [result.row] : []))),
    errors: results.flatMap((result) => (result.ok ? [] : [result.error])),
  };
};
