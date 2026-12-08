import { parseMoney } from "../domain/money";
import type { Condition, Currency, EditionType, Pin } from "../domain/pin";

/** What the form is editing: every field as text or a simple value, before it is checked and turned into a Pin. */
export type Draft = {
  readonly name: string;
  readonly isOwned: boolean;
  readonly photo: Blob | null;
  readonly pricePaid: string;
  readonly pricePaidCurrency: Currency;
  readonly estimatedValue: string;
  readonly estimatedValueCurrency: Currency;
  readonly source: string;
  readonly category: string;
  readonly notes: string;
  readonly editionType: EditionType;
  readonly editionDetail: string;
  readonly forTrade: boolean;
  readonly dateAcquired: string;
  readonly condition: Condition;
  readonly series: string;
  readonly releaseYear: string;
  readonly setSize: string;
  readonly manufacturer: string;
  readonly characters: readonly string[];
  readonly pendingCharacter: string;
};

export type FieldErrors = Partial<Record<"name" | "pricePaid" | "estimatedValue" | "releaseYear" | "setSize", string>>;
export type DraftResult = { readonly ok: true; readonly pin: Pin } | { readonly ok: false; readonly errors: FieldErrors };

const decimal = (cents: number): string => (cents / 100).toFixed(2);

export const toDraft = (pin: Pin | null, defaultCurrency: Currency): Draft => ({
  name: pin?.name ?? "",
  isOwned: pin?.isOwned ?? true,
  photo: pin?.photo ?? null,
  pricePaid: pin?.pricePaid ? decimal(pin.pricePaid.cents) : "",
  pricePaidCurrency: pin?.pricePaid?.currency ?? defaultCurrency,
  estimatedValue: pin?.estimatedValue ? decimal(pin.estimatedValue.cents) : "",
  estimatedValueCurrency: pin?.estimatedValue?.currency ?? defaultCurrency,
  source: pin?.source ?? "",
  category: pin?.category ?? "",
  notes: pin?.notes ?? "",
  editionType: pin?.editionType ?? "",
  editionDetail: pin?.editionDetail ?? "",
  forTrade: pin?.forTrade ?? false,
  dateAcquired: pin?.dateAcquired ?? "",
  condition: pin?.condition ?? "",
  series: pin?.series ?? "",
  releaseYear: String(pin?.releaseYear ?? ""),
  setSize: String(pin?.setSize ?? ""),
  manufacturer: pin?.manufacturer ?? "",
  characters: pin?.characters ?? [],
  pendingCharacter: "",
});

/** Adds the names in `text` (split on ; , or newlines) to the list, skipping blanks and case-insensitive duplicates. */
export const addCharacters = (existing: readonly string[], text: string): readonly string[] =>
  text
    .split(/[;,\n]/)
    .map((name) => name.trim())
    .filter((name) => name !== "")
    .reduce((list, name) => (list.some((c) => c.toLowerCase() === name.toLowerCase()) ? list : [...list, name]), existing);

/** Blank is null (not recorded); a four-digit year is a number; anything else is undefined (invalid). */
const parseYear = (text: string): number | null | undefined => {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  return /^\d{4}$/.test(trimmed) ? Number(trimmed) : undefined;
};

/** Blank is null (not recorded); a whole number from 1 to 999 is a number; anything else is undefined (invalid). */
const parseSetSize = (text: string): number | null | undefined => {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  return /^\d{1,3}$/.test(trimmed) && Number(trimmed) >= 1 ? Number(trimmed) : undefined;
};

export const fromDraft = (draft: Draft, base: Pin, now: Date): DraftResult => {
  const paid = parseMoney(draft.pricePaid, draft.pricePaidCurrency);
  const estimated = parseMoney(draft.estimatedValue, draft.estimatedValueCurrency);
  const year = parseYear(draft.releaseYear);
  const setSize = parseSetSize(draft.setSize);
  const errors: FieldErrors = {
    ...(draft.name.trim() === "" ? { name: "Enter a name." } : {}),
    ...(paid.ok ? {} : { pricePaid: "Enter an amount like 12.50." }),
    ...(estimated.ok ? {} : { estimatedValue: "Enter an amount like 12.50." }),
    ...(year === undefined ? { releaseYear: "Enter a four-digit year." } : {}),
    ...(setSize === undefined ? { setSize: "Enter a whole number from 1 to 999." } : {}),
  };
  if (Object.keys(errors).length > 0 || !paid.ok || !estimated.ok || year === undefined || setSize === undefined)
    return { ok: false, errors };
  return {
    ok: true,
    pin: {
      ...base,
      name: draft.name.trim(),
      isOwned: draft.isOwned,
      photo: draft.photo,
      // The hash belongs to the photo bytes: keep it only while the photo is the one she opened the pin with.
      photoHash: draft.photo === base.photo ? base.photoHash : null,
      pricePaid: paid.value,
      estimatedValue: estimated.value,
      source: draft.source.trim(),
      category: draft.category.trim(),
      notes: draft.notes,
      editionType: draft.editionType,
      editionDetail: draft.editionDetail.trim(),
      forTrade: draft.forTrade,
      dateAcquired: draft.dateAcquired,
      condition: draft.condition,
      series: draft.series.trim(),
      releaseYear: year,
      setSize,
      manufacturer: draft.manufacturer.trim(),
      characters: addCharacters(draft.characters, draft.pendingCharacter),
      updatedAt: now.toISOString(),
    },
  };
};
