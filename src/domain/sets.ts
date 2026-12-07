import type { Pin } from "./pin";

export type SetProgress = {
  readonly name: string;
  /** The largest set size entered on any pin in the set, or null when none has one. */
  readonly size: number | null;
  readonly owned: number;
  readonly wanted: number;
  /** How many more she needs to own to finish the set, or null when the size isn't known. */
  readonly toFind: number | null;
  readonly complete: boolean;
  readonly pins: readonly Pin[];
};

/** Series are the same set when they match ignoring case, surrounding spaces and repeated spaces. */
const seriesKey = (series: string): string => series.trim().replace(/\s+/g, " ").toLowerCase();

const groupBySeries = (pins: readonly Pin[]): readonly (readonly Pin[])[] => {
  const groups = pins
    .filter((pin) => seriesKey(pin.series) !== "")
    .reduce((acc, pin) => {
      const key = seriesKey(pin.series);
      return new Map([...acc, [key, [...(acc.get(key) ?? []), pin]]]);
    }, new Map<string, readonly Pin[]>());
  return [...groups.values()];
};

const byDateAdded = (a: Pin, b: Pin): number => a.dateAdded.localeCompare(b.dateAdded);

const summarize = (group: readonly Pin[]): SetProgress => {
  const sizes = group.flatMap((pin) => (pin.setSize === null ? [] : [pin.setSize]));
  const size = sizes.length === 0 ? null : Math.max(...sizes);
  const owned = group.filter((pin) => pin.isOwned).length;
  return {
    name: group.toSorted(byDateAdded)[0]?.series.trim().replace(/\s+/g, " ") ?? "",
    size,
    owned,
    wanted: group.length - owned,
    toFind: size === null ? null : Math.max(0, size - owned),
    complete: size !== null && owned >= size,
    pins: group,
  };
};

/** Unfinished sets first, then finished ones, then sets with no size; each group by name. */
const rank = (set: SetProgress): number => {
  if (set.size === null) return 2;
  return set.complete ? 1 : 0;
};

/** Worked out fresh from the pins every time it is called, so it can never be out of date. */
export const setProgress = (pins: readonly Pin[]): readonly SetProgress[] =>
  groupBySeries(pins)
    .map(summarize)
    .toSorted((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

/** The progress of the one set a series belongs to, or null when the series is blank or no pin has it. */
export const progressFor = (pins: readonly Pin[], series: string): SetProgress | null => {
  const key = seriesKey(series);
  return key === "" ? null : (setProgress(pins).find((set) => seriesKey(set.name) === key) ?? null);
};

const mostCommon = <T extends string | number>(values: readonly T[], blank: T): T => {
  const counts = values
    .filter((value) => value !== blank)
    .reduce((acc, value) => new Map([...acc, [value, (acc.get(value) ?? 0) + 1]]), new Map<T, number>());
  return (
    [...counts.entries()].reduce<readonly [T, number] | null>(
      (best, entry) => (best === null || entry[1] > best[1] ? entry : best),
      null,
    )?.[0] ?? blank
  );
};

/** What the other pins in a series already say about it, for filling in a new pin of the same set. */
export const seriesDefaults = (
  pins: readonly Pin[],
  series: string,
): { readonly setSize: number | null; readonly manufacturer: string; readonly releaseYear: number | null } | null => {
  const key = seriesKey(series);
  const group = key === "" ? [] : pins.filter((pin) => seriesKey(pin.series) === key);
  if (group.length === 0) return null;
  const summary = summarize(group);
  return {
    setSize: summary.size,
    manufacturer: mostCommon(
      group.map((pin) => pin.manufacturer.trim()),
      "",
    ),
    releaseYear:
      mostCommon(
        group.map((pin) => pin.releaseYear ?? 0),
        0,
      ) || null,
  };
};

export type LookupLink = { readonly label: string; readonly href: string };

const withParams = (base: string, params: Readonly<Record<string, string>>): string => `${base}?${new URLSearchParams(params).toString()}`;

/** Links that open each site's own search for a pin, so she can read set size, year or sold prices there. Nothing is fetched by the app. */
export const lookupLinks = (name: string): readonly LookupLink[] => {
  const query = name.trim();
  return [
    { label: "PinPics", href: withParams("https://pinpics.com/pins/", { filter_name: query }) },
    { label: "Pin Trading Database", href: withParams("https://www.pintradingdb.com/pinList.php", { txtSearch: query }) },
    {
      label: "eBay sold prices",
      href: withParams("https://www.ebay.ca/sch/i.html", { _nkw: `${query} disney pin`, LH_Sold: "1", LH_Complete: "1" }),
    },
  ];
};
