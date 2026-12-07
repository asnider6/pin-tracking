import type { Pin } from "./pin";

/** Lowercase, drop punctuation and collapse spaces, so "Stitch  Pirate!" and "stitch pirate" are the same name. */
export const normalizeName = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

const MOST = 3;

/** Pins with the same name as the one she is typing: owned ones first, at most three. `exceptId` leaves out the pin being edited. */
export const findDuplicates = (pins: readonly Pin[], name: string, exceptId?: string): readonly Pin[] => {
  const wanted = normalizeName(name);
  if (wanted === "") return [];
  const same = pins.filter((pin) => pin.id !== exceptId && normalizeName(pin.name) === wanted);
  return [...same.filter((pin) => pin.isOwned), ...same.filter((pin) => !pin.isOwned)].slice(0, MOST);
};
