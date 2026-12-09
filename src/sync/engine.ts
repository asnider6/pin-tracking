import type { Pin } from "../domain/pin";
import { mergeSnapshot, parseSnapshot, type Snapshot, type Tombstone } from "../domain/snapshot";
import type { Repo } from "../storage/repo";
import { isSyncError, syncError, type SyncApi, type SyncErrorKind } from "./api";

export type SyncDeps = {
  readonly repo: Repo;
  readonly api: SyncApi;
  readonly now: () => Date;
  /** A smaller copy of a photo, or null if it can't be made. */
  readonly shrink: (blob: Blob) => Promise<Blob | null>;
};

export type SyncOutcome =
  | { readonly ok: true; readonly syncedAt: string; readonly changedLocally: boolean; readonly skippedPhotos: number }
  | { readonly ok: false; readonly reason: SyncErrorKind | "unsupported"; readonly message: string };

/** The server refuses photos over this many bytes. */
const MAX_PHOTO_BYTES = 1_048_576;
/** Uploading the snapshot can lose a race with another device; re-merge and try again this many times in all. */
const MAX_ATTEMPTS = 3;

const EMPTY: Snapshot = { format: 1, pins: [], deleted: [] };

const UNSUPPORTED_MESSAGE = "Online backup was saved by a newer version of this app. Update this app to keep backing up.";

const inOrder = <T>(items: readonly T[], run: (item: T) => Promise<void>): Promise<void> =>
  items.reduce<Promise<void>>((previous, item) => previous.then(() => run(item)), Promise.resolve());

const tombstonesOf = async (repo: Repo): Promise<readonly Tombstone[]> =>
  (await repo.listDeleted()).map(({ pin, deletedAt }) => ({ id: pin.id, deletedAt }));

const isOversized = (pin: Pin): boolean => pin.photo !== null && pin.photo.size > MAX_PHOTO_BYTES;

/**
 * Step 2. Replaces oversized photos with smaller ones (same updatedAt) and lets the repo fill in missing hashes.
 * Returns whether anything was written, and the ids of pins whose photo is still too big to upload.
 */
const preparePhotos = async (
  repo: Repo,
  shrink: SyncDeps["shrink"],
): Promise<{ readonly changed: boolean; readonly tooBig: ReadonlySet<string> }> => {
  const pins = await repo.listPins();
  // One at a time: decoding several large images together can exhaust memory on a phone.
  const shrunk = await pins.reduce<Promise<readonly { readonly pin: Pin; readonly tooBig: boolean }[]>>(async (soFar, pin) => {
    const done = await soFar;
    if (!isOversized(pin) || pin.photo === null) return [...done, { pin, tooBig: false }];
    const smaller = await shrink(pin.photo);
    return smaller === null || smaller.size > MAX_PHOTO_BYTES
      ? [...done, { pin, tooBig: true }]
      : [...done, { pin: { ...pin, photo: smaller, photoHash: null }, tooBig: false }];
  }, Promise.resolve([]));
  // putPins computes a hash for every photo it stores, so this also fills in any that are missing.
  const toWrite = shrunk
    .map(({ pin }, index) => ({ pin, original: pins[index] }))
    .filter(({ pin, original }) => pin !== original || (pin.photo !== null && pin.photoHash === null));
  await (toWrite.length > 0 ? repo.putPins(toWrite.map(({ pin }) => pin)) : Promise.resolve());
  return { changed: toWrite.length > 0, tooBig: new Set(shrunk.filter(({ tooBig }) => tooBig).map(({ pin }) => pin.id)) };
};

/** Steps 3 to 6, repeated when another device's upload gets in first. Says whether this device changed, or that the backup is from a newer app. */
type Pass = { readonly tooBig: ReadonlySet<string>; readonly startedAt: Date; readonly attempt: number; readonly changed: boolean };

const mergeAndUpload = async (deps: SyncDeps, pass: Pass): Promise<{ readonly changedLocally: boolean } | "unsupported"> => {
  const { repo, api } = deps;
  const { tooBig, startedAt, attempt, changed } = pass;
  const remote = await api.getSnapshot();
  const parsed = remote.text === null ? EMPTY : (parseSnapshot(remote.text) ?? EMPTY);
  if (parsed === "unsupported") return "unsupported";

  const result = mergeSnapshot({ pins: await repo.listPins(), deleted: await tombstonesOf(repo) }, parsed, startedAt);
  await repo.putPins(result.toPut);
  await repo.deletePins(result.toDelete);
  const changedLocally = changed || result.toPut.length > 0 || result.toDelete.length > 0;

  const uploadable = result.pins.filter(
    (pin): pin is Pin & { readonly photo: Blob; readonly photoHash: string } =>
      pin.photo !== null && pin.photoHash !== null && !tooBig.has(pin.id),
  );
  const missing = new Set(await api.missingPhotos([...new Set(uploadable.map((pin) => pin.photoHash))]));
  const toSend = [...new Map(uploadable.filter((pin) => missing.has(pin.photoHash)).map((pin) => [pin.photoHash, pin.photo])).entries()];
  await inOrder(toSend, ([hash, blob]) => api.putPhoto(hash, blob));

  const put = await api.putSnapshot(JSON.stringify(result.snapshot), remote.etag);
  if (put.ok) return { changedLocally };
  if (attempt >= MAX_ATTEMPTS) throw syncError("server", "Another device kept changing the backup. Try again in a moment.");
  return mergeAndUpload(deps, { ...pass, attempt: attempt + 1, changed: changedLocally });
};

/** Step 7. Fetches the photos other devices uploaded; a missing one stays pending for next time. Returns whether any arrived. */
const downloadPendingPhotos = async ({ repo, api }: SyncDeps): Promise<boolean> => {
  const pending = (await repo.listPins()).filter((pin) => pin.photo === null && pin.photoHash !== null);
  const downloaded = await pending.reduce<Promise<readonly { readonly id: string; readonly hash: string; readonly blob: Blob }[]>>(
    async (soFar, pin) => {
      const blob = await api.getPhoto(pin.photoHash ?? "");
      return blob === null ? soFar : [...(await soFar), { id: pin.id, hash: pin.photoHash ?? "", blob }];
    },
    Promise.resolve([]),
  );
  // Read again after the downloads: the pin may have been edited meanwhile, and only a pin still waiting for this photo takes it.
  const current = await repo.listPins();
  const toPut = downloaded.flatMap(({ id, hash, blob }) => {
    const pin = current.find((candidate) => candidate.id === id);
    return pin !== undefined && pin.photo === null && pin.photoHash === hash ? [{ ...pin, photo: blob }] : [];
  });
  await (toPut.length > 0 ? repo.putPins(toPut) : Promise.resolve());
  return toPut.length > 0;
};

const run = async (deps: SyncDeps): Promise<SyncOutcome> => {
  const startedAt = deps.now();
  const prepared = await preparePhotos(deps.repo, deps.shrink);
  const merged = await mergeAndUpload(deps, { tooBig: prepared.tooBig, startedAt, attempt: 1, changed: prepared.changed });
  if (merged === "unsupported") return { ok: false, reason: "unsupported", message: UNSUPPORTED_MESSAGE };
  const downloaded = await downloadPendingPhotos(deps);
  await deps.repo.setMeta("lastSyncedAt", startedAt.toISOString());
  return {
    ok: true,
    syncedAt: startedAt.toISOString(),
    changedLocally: merged.changedLocally || downloaded,
    skippedPhotos: prepared.tooBig.size,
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
