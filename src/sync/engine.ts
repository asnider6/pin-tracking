import type { Pin } from "../domain/pin";
import { mergeSnapshot, parseSnapshot, photosToCheck, type Snapshot, type Tombstone } from "../domain/snapshot";
import type { Repo } from "../storage/repo";
import { sha256Hex } from "../storage/hash";
import { isSyncError, syncError, type SyncApi, type SyncErrorKind } from "./api";

export type SyncDeps = {
  readonly repo: Repo;
  readonly api: SyncApi;
  readonly now: () => Date;
  /** A smaller copy of a photo, or null if it can't be made. */
  readonly shrink: (blob: Blob) => Promise<Blob | null>;
};

export type SyncOutcome =
  | {
      readonly ok: true;
      readonly syncedAt: string;
      readonly changedLocally: boolean;
      /** Photos that stayed on this device only: too big to shrink, or refused by the server. They go up on a later sync. */
      readonly skippedPhotos: number;
    }
  | { readonly ok: false; readonly reason: SyncErrorKind | Unreadable; readonly message: string };

/** The server refuses photos over this many bytes. */
const MAX_PHOTO_BYTES = 1_048_576;
/** Uploading the snapshot can lose a race with another device; re-merge and try again this many times in all. */
const MAX_ATTEMPTS = 3;

/** The online copy can't be used: written by a newer app, or damaged. Either way this device leaves it alone. */
type Unreadable = "unsupported" | "unreadable";

const EMPTY: Snapshot = { format: 1, pins: [], deleted: [] };

const UNREADABLE_MESSAGES: Readonly<Record<Unreadable, string>> = {
  unsupported: "Online backup was saved by a newer version of this app. Update this app to keep backing up.",
  // Most likely also a newer app (same format number, changed fields). Overwriting it could wipe the only copy of other devices' pins.
  unreadable: "Online backup couldn't be read, so it was left as it is. Update this app, then try again.",
};

const UNPREPARED_MESSAGE = "Couldn't prepare the backup, so nothing was sent. Update this app, then try again.";

/** True when the text parses back as a snapshot this app can read: what goes up must be something every device can download. */
export const readsBack = (text: string): boolean => {
  const parsed = parseSnapshot(text);
  return parsed !== null && parsed !== "unsupported";
};

// Every write to this device's pins is conditional on the pin being unchanged since the sync read it, so an edit made while a
// sync is running is never overwritten by an older copy; a skipped write simply gets picked up by the next sync.

type WithPhoto = Pin & { readonly photo: Blob; readonly photoHash: string };

const hasPhoto = (pin: Pin): pin is WithPhoto => pin.photo !== null && pin.photoHash !== null;
const isOversized = (pin: WithPhoto): boolean => pin.photo.size > MAX_PHOTO_BYTES;

const tombstonesOf = async (repo: Repo): Promise<readonly Tombstone[]> =>
  (await repo.listDeleted()).map(({ pin, deletedAt }) => ({ id: pin.id, deletedAt }));

/** Maps one item at a time: with images, running them together can exhaust a phone's memory. */
const mapInOrder = <T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<readonly R[]> =>
  items.reduce<Promise<readonly R[]>>(async (soFar, item) => [...(await soFar), await run(item)], Promise.resolve([]));

/** Step 2. Replaces oversized photos with smaller ones (same updatedAt) and lets the repo fill in missing hashes. */
const preparePhotos = async (repo: Repo, shrink: SyncDeps["shrink"]): Promise<boolean> => {
  const pins = await repo.listPins();
  const prepared = await mapInOrder(pins, async (pin) => {
    if (pin.photo === null || pin.photo.size <= MAX_PHOTO_BYTES) return pin;
    const smaller = await shrink(pin.photo);
    return smaller === null || smaller.size > MAX_PHOTO_BYTES ? pin : { ...pin, photo: smaller, photoHash: null };
  });
  // The repo computes a hash for every photo it stores, so rewriting also fills in any that are missing.
  const toWrite = prepared
    .map((pin, index) => ({ pin, original: pins[index] }))
    .filter(({ pin, original }) => pin !== original || (pin.photo !== null && pin.photoHash === null));
  await repo.putPinsIf(toWrite.map(({ pin, original }) => ({ pin, expectedUpdatedAt: original?.updatedAt ?? null })));
  return toWrite.length > 0;
};

// ---- Comparing snapshots, so an unchanged one isn't uploaded again

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The same value with every object's keys in a fixed order, so two snapshots can be compared as text. */
const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .toSorted(([a], [b]) => Number(a > b) - Number(a < b))
      .map(([key, inner]) => [key, canonical(inner)]),
  );
};

const byId = (a: { readonly id: string }, b: { readonly id: string }) => Number(a.id > b.id) - Number(a.id < b.id);

const sameSnapshot = (a: Snapshot, b: Snapshot): boolean =>
  JSON.stringify(canonical({ pins: a.pins.toSorted(byId), deleted: a.deleted.toSorted(byId) })) ===
  JSON.stringify(canonical({ pins: b.pins.toSorted(byId), deleted: b.deleted.toSorted(byId) }));

// ---- Photo upload

/** Sends photos in order. A refusal from the server stops it; the hashes not sent come back. Offline or signed-out still aborts the sync. */
const sendPhotos = async (api: SyncApi, photos: readonly (readonly [string, Blob])[]): Promise<readonly string[]> => {
  const [first, ...rest] = photos;
  if (first === undefined) return [];
  const refused = await api.putPhoto(first[0], first[1]).then(
    () => false,
    (error: unknown) => {
      if (isSyncError(error) && error.kind === "server") return true;
      throw error;
    },
  );
  return refused ? photos.map(([hash]) => hash) : sendPhotos(api, rest);
};

/** Which of these photos the server holds. Ties are rare, so most syncs have nothing to ask and send no request. */
const photosOnServer = async (api: SyncApi, hashes: readonly string[]): Promise<ReadonlySet<string>> => {
  if (hashes.length === 0) return new Set();
  const missing = new Set(await api.missingPhotos(hashes));
  return new Set(hashes.filter((hash) => !missing.has(hash)));
};

type Pass = { readonly startedAt: Date; readonly attempt: number; readonly changed: boolean };
type Merged = { readonly changedLocally: boolean; readonly skipped: number };

/** Steps 3 to 6, repeated when another device's upload gets in first. */
const mergeAndUpload = async (deps: SyncDeps, pass: Pass): Promise<Merged | Unreadable> => {
  const { repo, api } = deps;
  const remote = await api.getSnapshot();
  const parsed = remote.text === null ? null : parseSnapshot(remote.text);
  if (parsed === "unsupported") return "unsupported";
  if (remote.text !== null && parsed === null) return "unreadable";

  const local = await repo.listPins();
  const onServer = await photosOnServer(api, photosToCheck(local, parsed ?? EMPTY));
  const result = mergeSnapshot({ pins: local, deleted: await tombstonesOf(repo) }, parsed ?? EMPTY, pass.startedAt, onServer);
  const seen = new Map(local.map((pin) => [pin.id, pin.updatedAt]));
  await repo.putPinsIf(result.toPut.map((pin) => ({ pin, expectedUpdatedAt: seen.get(pin.id) ?? null })));
  await repo.deletePinsIf(result.toDelete.map(({ id, deletedAt }) => ({ id, deletedAt, expectedUpdatedAt: seen.get(id) ?? "" })));
  const changedLocally = pass.changed || result.toPut.length > 0 || result.toDelete.length > 0;

  const withBytes = result.pins.filter(hasPhoto);
  const sendable = withBytes.filter((pin) => !isOversized(pin));
  const missing = new Set(await api.missingPhotos([...new Set(sendable.map((pin) => pin.photoHash))]));
  const toSend = [...new Map(sendable.filter((pin) => missing.has(pin.photoHash)).map((pin) => [pin.photoHash, pin.photo])).entries()];
  const unsent = await sendPhotos(api, toSend);
  const unavailable = new Set([...withBytes.filter(isOversized).map((pin) => pin.photoHash), ...unsent]);

  // A photo that stays on this device keeps its hash in the snapshot: other devices wait for it (a 404 leaves it pending). Publishing
  // the pin without the hash would be a "no photo" version at the same updatedAt, which the merge would pass around and keep.
  const snapshot = result.snapshot;
  // Nothing to say: skip the upload (it costs a write and moves the version other devices are waiting on).
  if (parsed !== null && sameSnapshot(snapshot, parsed)) return { changedLocally, skipped: unavailable.size };

  const text = JSON.stringify(snapshot);
  if (!readsBack(text)) throw syncError("server", UNPREPARED_MESSAGE);
  const put = await api.putSnapshot(text, remote.etag);
  if (put.ok) return { changedLocally, skipped: unavailable.size };
  if (pass.attempt >= MAX_ATTEMPTS) throw syncError("server", "Another device kept changing the backup. Try again in a moment.");
  return mergeAndUpload(deps, { ...pass, attempt: pass.attempt + 1, changed: changedLocally });
};

/**
 * Step 7. Fetches the photos other devices uploaded; a missing one stays pending for next time. Each photo is saved as it arrives,
 * so a restore that loses its connection keeps what it has and never holds every photo in memory at once. Returns whether any arrived.
 */
const downloadPendingPhotos = async ({ repo, api }: SyncDeps): Promise<boolean> => {
  const pending = (await repo.listPins()).filter((pin) => pin.photo === null && pin.photoHash !== null);
  const arrived = await mapInOrder(pending, async (pin) => {
    const blob = await api.getPhoto(pin.photoHash ?? "");
    // The repo hashes whatever it saves, so a damaged download would pick up a new hash and could later go up as the real photo.
    if (blob === null || (await sha256Hex(await blob.arrayBuffer())) !== pin.photoHash) return false;
    await repo.putPinsIf([{ pin: { ...pin, photo: blob }, expectedUpdatedAt: pin.updatedAt }]);
    return true;
  });
  return arrived.includes(true);
};

const run = async (deps: SyncDeps): Promise<SyncOutcome> => {
  const startedAt = deps.now();
  const prepared = await preparePhotos(deps.repo, deps.shrink);
  const merged = await mergeAndUpload(deps, { startedAt, attempt: 1, changed: prepared });
  if (typeof merged === "string") return { ok: false, reason: merged, message: UNREADABLE_MESSAGES[merged] };
  const downloaded = await downloadPendingPhotos(deps);
  await deps.repo.setMeta("lastSyncedAt", startedAt.toISOString());
  return {
    ok: true,
    syncedAt: startedAt.toISOString(),
    changedLocally: merged.changedLocally || downloaded,
    skippedPhotos: merged.skipped,
  };
};

/**
 * One full pass: tidy photos, merge with the online copy, upload what it lacks, fetch what this device lacks, and only then
 * record the time. A SyncError at any step stops the pass there and comes back as a failed outcome.
 */
export const syncOnce = (deps: SyncDeps): Promise<SyncOutcome> =>
  run(deps).catch((error: unknown): SyncOutcome => {
    if (!isSyncError(error)) throw error;
    return { ok: false, reason: error.kind, message: error.message };
  });
