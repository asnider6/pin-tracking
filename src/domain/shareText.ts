import type { Condition, Pin } from "./pin";
import type { SetProgress } from "./sets";

const CONDITION_LABELS: Readonly<Record<Condition, string>> = { "": "", mint: "Mint", good: "Good", flawed: "Flawed" };

const setLineOf = (series: string, progress: SetProgress | null): string => {
  if (series === "") return "";
  return progress === null || progress.size === null ? series : `${series}, ${progress.owned} of ${progress.size} owned`;
};

const statusOf = (pin: Pin): string => {
  if (!pin.isOwned) return "Want";
  return pin.forTrade ? "Own, for trade" : "Own";
};

/**
 * Everything a shared picture may say about a pin. It deliberately has no price, source, notes or date:
 * anything not read here can never leak into an image she sends to other people.
 */
export const cardLines = (
  pin: Pin,
  progress: SetProgress | null,
): { readonly title: string; readonly subtitle: readonly string[]; readonly status: string } => {
  const setLine = setLineOf(pin.series.trim(), progress);
  return {
    title: pin.name,
    subtitle: [
      setLine,
      pin.manufacturer.trim(),
      pin.releaseYear === null ? "" : String(pin.releaseYear),
      pin.editionDetail.trim(),
      CONDITION_LABELS[pin.condition],
    ].filter((line) => line !== ""),
    status: statusOf(pin),
  };
};

/** The pins she owns and would trade, by name. */
export const tradePins = (pins: readonly Pin[]): readonly Pin[] =>
  pins.filter((pin) => pin.isOwned && pin.forTrade).toSorted((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

/** One line per pin she would trade: name, then edition and condition when she has recorded them. */
export const tradeText = (pins: readonly Pin[]): string =>
  tradePins(pins)
    .map((pin) => [pin.name, pin.editionDetail.trim(), CONDITION_LABELS[pin.condition]].filter((part) => part !== "").join(", "))
    .join("\n");

const PAGE = 12;

/** The for-trade pins in pages of twelve, one picture per page. */
export const tradeChunks = (pins: readonly Pin[], size = PAGE): readonly (readonly Pin[])[] =>
  Array.from({ length: Math.ceil(pins.length / size) }, (_, page) => pins.slice(page * size, (page + 1) * size));
