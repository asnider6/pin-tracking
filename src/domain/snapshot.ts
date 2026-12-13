import { purgeBefore } from "./deleted";
import type { Condition, Currency, EditionType, Money, Pin } from "./pin";

/** A pin as stored online: photos travel separately, by hash. */
export type SnapshotPin = Omit<Pin, "photo">;
/** A pin deleted on some device, remembered so the deletion reaches the others. */
export type Tombstone = { readonly id: string; readonly deletedAt: string };
export type Snapshot = { readonly format: 1; readonly pins: readonly SnapshotPin[]; readonly deleted: readonly Tombstone[] };

export type MergeResult = {
  /** The merged collection. */
  readonly pins: readonly Pin[];
  /** The merged deletions, purged of those past the keep window. */
  readonly deleted: readonly Tombstone[];
  /** Pins to save on this device: new here, newer elsewhere, or with a different photo. */
  readonly toPut: readonly Pin[];
  /** Pins on this device that a later deletion elsewhere removes. */
  readonly toDelete: readonly Tombstone[];
  /** What to upload. */
  readonly snapshot: Snapshot;
};

const toSnapshotPin = (pin: Pin): SnapshotPin => {
  if (pin.photo !== null && pin.photoHash === null) throw new Error(`Pin ${pin.id} has a photo with no hash`);
  const { photo: _photo, ...rest } = pin;
  return rest;
};

/** Drops photo bytes. Throws for a pin with a photo but no hash: the sync engine hashes every photo first. */
export const toSnapshot = (pins: readonly Pin[], deleted: readonly Tombstone[]): Snapshot => ({
  format: 1,
  pins: pins.map(toSnapshotPin),
  deleted,
});

// ---- Parsing: anything that would not be a valid Pin is rejected, so a bad upload can't break the app later.

type Fields = Readonly<Record<string, unknown>>;

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const HASH = /^[0-9a-f]{64}$/;
const EDITION_TYPES: readonly EditionType[] = ["", "open", "limited", "limited-release", "other"];
const CONDITIONS: readonly Condition[] = ["", "mint", "good", "flawed"];
const CURRENCIES: readonly Currency[] = ["CAD", "USD"];

const isRecord = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";
const isIso = (value: unknown): value is string => isString(value) && ISO.test(value);
/** Pins imported from a CSV with a blank updated_at may carry "", which never wins a merge. */
const isUpdatedAt = (value: unknown): value is string => value === "" || isIso(value);
const isIntegerOrNull = (value: unknown): value is number | null => value === null || Number.isInteger(value);
const isOneOf =
  <T extends string>(options: readonly T[]) =>
  (value: unknown): value is T =>
    options.some((option) => option === value);
const isMoneyOrNull = (value: unknown): value is Money | null =>
  value === null || (isRecord(value) && Number.isInteger(value.cents) && isOneOf(CURRENCIES)(value.currency));
const isHashOrNull = (value: unknown): value is string | null => value === null || (isString(value) && HASH.test(value));

const PIN_CHECKS: Readonly<Record<keyof SnapshotPin, (value: unknown) => boolean>> = {
  id: (value) => isString(value) && value !== "",
  name: isString,
  isOwned: isBoolean,
  photoHash: isHashOrNull,
  pricePaid: isMoneyOrNull,
  estimatedValue: isMoneyOrNull,
  source: isString,
  category: isString,
  notes: isString,
  dateAdded: isString,
  updatedAt: isUpdatedAt,
  editionType: isOneOf(EDITION_TYPES),
  editionDetail: isString,
  forTrade: isBoolean,
  dateAcquired: isString,
  condition: isOneOf(CONDITIONS),
  series: isString,
  releaseYear: isIntegerOrNull,
  manufacturer: isString,
  characters: (value) => Array.isArray(value) && value.every(isString),
  setSize: isIntegerOrNull,
};

/** Fields older versions may leave out, read the way the repo reads its old records. */
const withDefaults = (fields: Fields): Fields => ({ ...fields, setSize: fields.setSize ?? null, photoHash: fields.photoHash ?? null });

/** Keeps only known fields, so nothing unexpected (such as photo) rides along into the device's database. */
const parsePin = (value: unknown): SnapshotPin | null => {
  if (!isRecord(value)) return null;
  const fields = withDefaults(value);
  const keys = Object.keys(PIN_CHECKS) as (keyof SnapshotPin)[];
  return keys.every((key) => PIN_CHECKS[key](fields[key]))
    ? (Object.fromEntries(keys.map((key) => [key, fields[key]])) as SnapshotPin)
    : null;
};

const parseTombstone = (value: unknown): Tombstone | null =>
  isRecord(value) && isString(value.id) && value.id !== "" && isIso(value.deletedAt) ? { id: value.id, deletedAt: value.deletedAt } : null;

const parseAll = <T>(values: unknown, parse: (value: unknown) => T | null): readonly T[] | null => {
  if (!Array.isArray(values)) return null;
  const parsed = values.map(parse);
  return parsed.every((item) => item !== null) ? (parsed as readonly T[]) : null;
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** `null` for anything malformed; `"unsupported"` for a snapshot written in a newer format by a newer app. */
export const parseSnapshot = (text: string): Snapshot | "unsupported" | null => {
  const value = parseJson(text);
  if (!isRecord(value)) return null;
  if (typeof value.format === "number" && value.format !== 1) return "unsupported";
  if (value.format !== 1) return null;
  const pins = parseAll(value.pins, parsePin);
  const deleted = parseAll(value.deleted, parseTombstone);
  return pins === null || deleted === null ? null : { format: 1, pins, deleted };
};

// ---- Merging: for each id the latest event wins (a pin's updatedAt, a tombstone's deletedAt).

/** Later wins; on a tie the earlier item in the list stays. Sorting keeps this O(n log n) for large collections. */
const latestBy = <T extends { readonly id: string }>(items: readonly T[], time: (item: T) => string): ReadonlyMap<string, T> =>
  new Map(
    items
      .toReversed()
      .toSorted((a, b) => Number(time(a) > time(b)) - Number(time(a) < time(b)))
      .map((item) => [item.id, item] as const),
  );

/** A remote pin that won: keep this device's photo bytes if they are the same photo, else mark the photo pending download. */
const adoptRemote = (remote: SnapshotPin, local: Pin | undefined): Pin =>
  local !== undefined && local.photoHash === remote.photoHash ? { ...remote, photo: local.photo } : { ...remote, photo: null };

// ---- Ties: the same updatedAt with a different photo, most often because one device shrank its photo (shrinking keeps updatedAt).
// Every device must pick the same version from its own side, or each keeps re-uploading its own and one waits forever for a photo.
// Snapshots carry no bytes, so a device knows only whether it holds the photo itself, and it must never drop its bytes for a photo
// it can't download.

const isPhotoTie = (local: Pin, remote: SnapshotPin): boolean =>
  local.updatedAt === remote.updatedAt && local.photoHash !== remote.photoHash;

/** Between two photos held on devices, the higher hash wins: an arbitrary order, but every device sees the same one. */
const outranks = (remote: SnapshotPin, local: Pin): boolean => remote.photoHash !== null && remote.photoHash > (local.photoHash ?? "");

/**
 * Without bytes this device has nothing to lose, so it takes any photo over none. With bytes it gives them up only for a photo that
 * outranks them and that the server already holds.
 */
const takesRemotePhoto = (local: Pin, remote: SnapshotPin, onServer: ReadonlySet<string>): boolean =>
  local.photo === null ? remote.photoHash !== null : outranks(remote, local) && onServer.has(remote.photoHash ?? "");

/** The other device's photos that would win a tie if the server has them: ask it before merging, and pass the answer to the merge. */
export const photosToCheck = (localPins: readonly Pin[], remote: Snapshot): readonly string[] => {
  const remotePins = latestBy(remote.pins, (pin) => pin.updatedAt);
  return [...latestBy(localPins, (pin) => pin.updatedAt).values()].flatMap((local) => {
    const other = remotePins.get(local.id);
    return other !== undefined && other.photoHash !== null && local.photo !== null && isPhotoTie(local, other) && outranks(other, local)
      ? [other.photoHash]
      : [];
  });
};

type Winner = { readonly pin: Pin; readonly fromRemote: boolean };

const remoteWins = (local: Pin, remote: SnapshotPin, onServer: ReadonlySet<string>): boolean =>
  remote.updatedAt > local.updatedAt || (isPhotoTie(local, remote) && takesRemotePhoto(local, remote, onServer));

const pickVersion = (local: Pin | undefined, remote: SnapshotPin | undefined, onServer: ReadonlySet<string>): Winner | null => {
  if (remote === undefined) return local === undefined ? null : { pin: local, fromRemote: false };
  if (local !== undefined && !remoteWins(local, remote, onServer)) return { pin: local, fromRemote: false };
  return { pin: adoptRemote(remote, local), fromRemote: true };
};

/** A tie between an edit and a deletion keeps the pin: losing data is worse than a resurrected pin. */
const survives = (pin: Pin, tombstone: Tombstone | undefined): boolean => tombstone === undefined || pin.updatedAt >= tombstone.deletedAt;

export const mergeSnapshot = (
  local: { readonly pins: readonly Pin[]; readonly deleted: readonly Tombstone[] },
  remote: Snapshot,
  now: Date,
  /** Which of `photosToCheck`'s photos the server holds. */
  onServer: ReadonlySet<string> = new Set(),
): MergeResult => {
  const localPins = latestBy(local.pins, (pin) => pin.updatedAt);
  const remotePins = latestBy(remote.pins, (pin) => pin.updatedAt);
  // Deletions past the keep window are forgotten before matching: a stale one never removes a pin.
  const cutoff = purgeBefore(now);
  const tombstones = latestBy(
    [...local.deleted, ...remote.deleted].filter((tombstone) => tombstone.deletedAt >= cutoff),
    (tombstone) => tombstone.deletedAt,
  );
  const pinIds = [...new Set([...local.pins, ...remote.pins].map((pin) => pin.id))];

  const winners = pinIds
    .map((id) => pickVersion(localPins.get(id), remotePins.get(id), onServer))
    .filter((winner): winner is Winner => winner !== null && survives(winner.pin, tombstones.get(winner.pin.id)));
  const pins = winners.map((winner) => winner.pin);
  const kept = new Set(pins.map((pin) => pin.id));

  const deleted = [...tombstones.values()].filter((tombstone) => !kept.has(tombstone.id));
  const toDelete = [...new Set(local.pins.map((pin) => pin.id))]
    .filter((id) => !kept.has(id))
    .map((id) => tombstones.get(id))
    .filter((tombstone): tombstone is Tombstone => tombstone !== undefined);

  return {
    pins,
    deleted,
    toPut: winners.filter((winner) => winner.fromRemote).map((winner) => winner.pin),
    toDelete,
    snapshot: toSnapshot(pins, deleted),
  };
};
