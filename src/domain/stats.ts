import type { DisplayContext } from "./collection";
import { convert } from "./currency";
import type { Money, Pin } from "./pin";

export type Ranked = { readonly label: string; readonly count: number };

export type Stats = {
  readonly counts: { readonly owned: number; readonly wanted: number; readonly forTrade: number };
  readonly spent: Money;
  readonly worth: Money;
  /** Worth minus spent, over owned pins that have both amounts; null when none do. */
  readonly difference: Money | null;
  readonly mostValuable: Pin | null;
  readonly mostExpensive: Pin | null;
  readonly top: { readonly characters: readonly Ranked[]; readonly makers: readonly Ranked[]; readonly sources: readonly Ranked[] };
  readonly acquiredPerYear: readonly { readonly year: number; readonly count: number }[];
};

const TOP = 5;

const cents = (money: Money | null, display: DisplayContext): number | null =>
  money === null ? null : convert(money, display.currency, display.rate).cents;

const sum = (values: readonly (number | null)[]): number => values.reduce<number>((total, value) => total + (value ?? 0), 0);

/** The pin with the largest amount in the display currency, or null when no pin has one. */
const biggest = (pins: readonly Pin[], pick: (pin: Pin) => Money | null, display: DisplayContext): Pin | null =>
  pins
    .flatMap((pin) => {
      const amount = cents(pick(pin), display);
      return amount === null ? [] : [{ pin, amount }];
    })
    .reduce<{ readonly pin: Pin; readonly amount: number } | null>(
      (best, entry) => (best === null || entry.amount > best.amount ? entry : best),
      null,
    )?.pin ?? null;

/** Counts how many pins have each label, merging spellings that differ only in case (the first spelling wins), then keeps the top few. */
const rank = (labels: readonly string[]): readonly Ranked[] => {
  const counted = labels
    .map((label) => label.trim())
    .filter((label) => label !== "")
    .reduce((acc, label) => {
      const key = label.toLowerCase();
      const entry = acc.get(key);
      return new Map([...acc, [key, { label: entry?.label ?? label, count: (entry?.count ?? 0) + 1 }]]);
    }, new Map<string, Ranked>());
  return [...counted.values()]
    .toSorted((a, b) => b.count - a.count || a.label.localeCompare(b.label, undefined, { sensitivity: "base" }))
    .slice(0, TOP);
};

const yearOf = (date: string): number | null => (/^\d{4}-\d{2}-\d{2}/.test(date) ? Number(date.slice(0, 4)) : null);

const perYear = (pins: readonly Pin[]): Stats["acquiredPerYear"] => {
  const counts = pins
    .flatMap((pin) => {
      const year = yearOf(pin.dateAcquired);
      return year === null ? [] : [year];
    })
    .reduce((acc, year) => new Map([...acc, [year, (acc.get(year) ?? 0) + 1]]), new Map<number, number>());
  return [...counts.entries()].toSorted((a, b) => a[0] - b[0]).map(([year, count]) => ({ year, count }));
};

/** Everything on the Stats page, worked out fresh from the pins each time. Money is for owned pins, in the display currency. */
export const collectionStats = (pins: readonly Pin[], display: DisplayContext): Stats => {
  const owned = pins.filter((pin) => pin.isOwned);
  const both = owned.filter((pin) => pin.pricePaid !== null && pin.estimatedValue !== null);
  return {
    counts: { owned: owned.length, wanted: pins.length - owned.length, forTrade: owned.filter((pin) => pin.forTrade).length },
    spent: { currency: display.currency, cents: sum(owned.map((pin) => cents(pin.pricePaid, display))) },
    worth: { currency: display.currency, cents: sum(owned.map((pin) => cents(pin.estimatedValue, display))) },
    difference:
      both.length === 0
        ? null
        : {
            currency: display.currency,
            cents: sum(both.map((pin) => cents(pin.estimatedValue, display))) - sum(both.map((pin) => cents(pin.pricePaid, display))),
          },
    mostValuable: biggest(owned, (pin) => pin.estimatedValue, display),
    mostExpensive: biggest(owned, (pin) => pin.pricePaid, display),
    top: {
      characters: rank(owned.flatMap((pin) => pin.characters)),
      makers: rank(owned.map((pin) => pin.manufacturer)),
      sources: rank(owned.map((pin) => pin.source)),
    },
    acquiredPerYear: perYear(owned),
  };
};
