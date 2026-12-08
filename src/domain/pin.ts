export type Currency = "CAD" | "USD";
export type Money = { readonly cents: number; readonly currency: Currency };
export type EditionType = "" | "open" | "limited" | "limited-release" | "other";
export type Condition = "" | "mint" | "good" | "flawed";

export type Pin = {
  readonly id: string;
  readonly name: string;
  readonly isOwned: boolean;
  readonly photo: Blob | null;
  /** Lowercase hex SHA-256 of the photo bytes. Set with `photo === null` it means the photo exists elsewhere and isn't downloaded yet. */
  readonly photoHash: string | null;
  readonly pricePaid: Money | null;
  readonly estimatedValue: Money | null;
  readonly source: string;
  readonly category: string;
  readonly notes: string;
  readonly dateAdded: string;
  readonly updatedAt: string;
  readonly editionType: EditionType;
  readonly editionDetail: string;
  readonly forTrade: boolean;
  readonly dateAcquired: string;
  readonly condition: Condition;
  readonly series: string;
  readonly releaseYear: number | null;
  readonly manufacturer: string;
  readonly characters: readonly string[];
  /** How many pins are in the set this one belongs to (blank when not recorded). A set's size is the largest entered among its pins. */
  readonly setSize: number | null;
};

/** A timestamp older than any real edit: rows with no usable updated_at get this so they never beat what is on the device. */
export const EPOCH_ISO = "1970-01-01T00:00:00.000Z";

export const newPin = (partial: Partial<Pin> = {}, now: Date = new Date()): Pin => ({
  id: crypto.randomUUID(),
  name: "",
  isOwned: true,
  photo: null,
  photoHash: null,
  pricePaid: null,
  estimatedValue: null,
  source: "",
  category: "",
  notes: "",
  dateAdded: now.toISOString(),
  updatedAt: now.toISOString(),
  editionType: "",
  editionDetail: "",
  forTrade: false,
  dateAcquired: "",
  condition: "",
  series: "",
  releaseYear: null,
  manufacturer: "",
  characters: [],
  setSize: null,
  ...partial,
});

/** A second physical copy: same pin, but its own price, source, acquisition date and trade status. */
export const duplicatePin = (pin: Pin, now: Date = new Date()): Pin => ({
  ...pin,
  id: crypto.randomUUID(),
  dateAdded: now.toISOString(),
  updatedAt: now.toISOString(),
  pricePaid: null,
  source: "",
  dateAcquired: "",
  forTrade: false,
});

/** She found it: owned now, with what she paid, where and when. Every other field stays as it was. */
export const markGotIt = (
  pin: Pin,
  details: { readonly pricePaid: Money | null; readonly source: string; readonly dateAcquired: string },
  now: Date = new Date(),
): Pin => ({ ...pin, ...details, isOwned: true, updatedAt: now.toISOString() });

/** True when any of the fields inside "More details" has a value, so the form can open that section by itself. */
export const hasDetails = (pin: Pin | null): boolean =>
  pin !== null &&
  (pin.editionType !== "" ||
    pin.editionDetail !== "" ||
    pin.forTrade ||
    pin.dateAcquired !== "" ||
    pin.condition !== "" ||
    pin.series !== "" ||
    pin.setSize !== null ||
    pin.releaseYear !== null ||
    pin.manufacturer !== "" ||
    pin.characters.length > 0);
