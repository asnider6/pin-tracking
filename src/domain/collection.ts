import { convert, type Rate } from "./currency";
import type { Currency, EditionType, Money, Pin } from "./pin";

export type Filter = {
  readonly query: string;
  readonly ownership: "all" | "own" | "want";
  readonly category: string | null;
  readonly manufacturer: string | null;
  readonly series: string | null;
  readonly character: string | null;
  readonly editionType: EditionType | null;
  readonly forTradeOnly: boolean;
};

export const emptyFilter: Filter = {
  query: "",
  ownership: "all",
  category: null,
  manufacturer: null,
  series: null,
  character: null,
  editionType: null,
  forTradeOnly: false,
};

export type DisplayContext = { readonly currency: Currency; readonly rate: Rate };
export type SortKey = "dateAdded" | "dateAcquired" | "name" | "pricePaid" | "estimatedValue" | "releaseYear";
export type Sort = { readonly key: SortKey; readonly direction: "asc" | "desc" };

const searchText = (pin: Pin): string =>
  [pin.name, pin.source, pin.category, pin.notes, pin.series, pin.manufacturer, ...pin.characters].join("\n").toLowerCase();

export const filterPins = (pins: readonly Pin[], filter: Filter): readonly Pin[] => {
  const query = filter.query.trim().toLowerCase();
  return pins.filter(
    (pin) =>
      (query === "" || searchText(pin).includes(query)) &&
      (filter.ownership === "all" || pin.isOwned === (filter.ownership === "own")) &&
      (filter.category === null || pin.category === filter.category) &&
      (filter.manufacturer === null || pin.manufacturer === filter.manufacturer) &&
      (filter.series === null || pin.series === filter.series) &&
      (filter.character === null || pin.characters.includes(filter.character)) &&
      (filter.editionType === null || pin.editionType === filter.editionType) &&
      (!filter.forTradeOnly || pin.forTrade),
  );
};

type SortValue = string | number | null;

const inDisplay = (money: Money | null, display: DisplayContext): number | null =>
  money === null ? null : convert(money, display.currency, display.rate).cents;

const sortValue = (pin: Pin, key: SortKey, display: DisplayContext): SortValue =>
  ({
    dateAdded: pin.dateAdded,
    dateAcquired: pin.dateAcquired === "" ? null : pin.dateAcquired,
    name: pin.name.toLowerCase(),
    pricePaid: inDisplay(pin.pricePaid, display),
    estimatedValue: inDisplay(pin.estimatedValue, display),
    releaseYear: pin.releaseYear,
  })[key];

const compareValues = (a: NonNullable<SortValue>, b: NonNullable<SortValue>): number =>
  typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));

export const sortPins = (pins: readonly Pin[], sort: Sort, display: DisplayContext): readonly Pin[] => {
  const sign = sort.direction === "asc" ? 1 : -1;
  return pins
    .map((pin) => ({ pin, value: sortValue(pin, sort.key, display) }))
    .toSorted((a, b) =>
      a.value === null || b.value === null ? Number(a.value === null) - Number(b.value === null) : sign * compareValues(a.value, b.value),
    )
    .map(({ pin }) => pin);
};

export const totals = (
  pins: readonly Pin[],
  display: DisplayContext,
): { readonly count: number; readonly paid: Money; readonly estimated: Money } => {
  const sum = (pick: (pin: Pin) => Money | null): Money => ({
    currency: display.currency,
    cents: pins.reduce((acc, pin) => acc + (inDisplay(pick(pin), display) ?? 0), 0),
  });
  return { count: pins.length, paid: sum((pin) => pin.pricePaid), estimated: sum((pin) => pin.estimatedValue) };
};

export const facetValues = (
  pins: readonly Pin[],
  facet: "category" | "manufacturer" | "series" | "characters",
  seed: readonly string[] = [],
): readonly string[] => {
  const used = pins.flatMap((pin) => (facet === "characters" ? pin.characters : [pin[facet]]));
  // Reversed so that, for case-insensitive duplicates, the first spelling seen wins.
  const unique = new Map(
    [...seed, ...used]
      .filter((value) => value.trim() !== "")
      .toReversed()
      .map((value) => [value.toLowerCase(), value] as const),
  );
  return [...unique.values()].toSorted((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
};
