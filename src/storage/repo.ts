import { openDB, type DBSchema } from "idb";
import type { Pin } from "../domain/pin";
import { sha256Hex } from "./hash";

export type MetaKey =
  | "lastExportedAt"
  | "rate"
  | "displayCurrency"
  | "lastEntryCurrency"
  | "lastSeenVersion"
  | "collectionView"
  | "safetyNoticeSeen"
  | "syncToken"
  | "syncCode"
  | "lastSyncedAt";

/** A pin she deleted, kept so it can be put back. */
export type DeletedPin = { readonly pin: Pin; readonly deletedAt: string };

/** A write that only applies if the stored pin is still the one the caller read: `null` means no pin with this id is stored. */
export type ConditionalPut = { readonly pin: Pin; readonly expectedUpdatedAt: string | null };
export type ConditionalDelete = { readonly id: string; readonly deletedAt: string; readonly expectedUpdatedAt: string };

export type Repo = {
  readonly listPins: () => Promise<readonly Pin[]>;
  /** Saves the pins (computing each photo's hash) and removes any deleted entry with the same id, in one transaction. */
  readonly putPins: (pins: readonly Pin[]) => Promise<void>;
  /** Moves existing pins to the deleted store; unknown ids are ignored. */
  readonly deletePins: (entries: readonly { readonly id: string; readonly deletedAt: string }[]) => Promise<void>;
  /** Like putPins, but skips each pin whose stored updatedAt isn't `expectedUpdatedAt`: it was edited after the caller read it. */
  readonly putPinsIf: (entries: readonly ConditionalPut[]) => Promise<void>;
  /** Like deletePins, but skips each pin edited since the caller read it. */
  readonly deletePinsIf: (entries: readonly ConditionalDelete[]) => Promise<void>;
  readonly listDeleted: () => Promise<readonly DeletedPin[]>;
  /** Forgets deleted pins whose deletedAt is before the given ISO timestamp. */
  readonly purgeDeleted: (before: string) => Promise<void>;
  readonly getMeta: (key: MetaKey) => Promise<string | null>;
  readonly setMeta: (key: MetaKey, value: string) => Promise<void>;
};

/** Photos are kept as plain bytes: Safari can fail to store Blob objects in IndexedDB. */
type StoredPhoto = { readonly bytes: ArrayBuffer; readonly type: string };
/** Pins saved by earlier versions have no setSize or photoHash. */
type StoredPin = Omit<Pin, "photo" | "setSize" | "photoHash"> & {
  readonly setSize?: number | null;
  readonly photoHash?: string | null;
  readonly photo: StoredPhoto | Blob | null;
};
type StoredDeleted = { readonly pin: StoredPin; readonly deletedAt: string };

/** Hashing awaits crypto.subtle, so it must finish before any IndexedDB transaction opens (an await would let the transaction commit). */
const toStored = async (pin: Pin): Promise<StoredPin> => {
  if (pin.photo === null) return { ...pin, photo: null };
  const bytes = await pin.photo.arrayBuffer();
  return { ...pin, photo: { bytes, type: pin.photo.type }, photoHash: await sha256Hex(bytes) };
};

/** Reads both the bytes form and the Blob form earlier versions wrote. */
const fromStored = (stored: StoredPin): Pin => ({
  ...stored,
  setSize: stored.setSize ?? null,
  photoHash: stored.photoHash ?? null,
  photo: stored.photo === null || stored.photo instanceof Blob ? stored.photo : new Blob([stored.photo.bytes], { type: stored.photo.type }),
});

interface LedgerDB extends DBSchema {
  pins: { key: string; value: StoredPin };
  meta: { key: MetaKey; value: string };
  deleted: { key: string; value: StoredDeleted };
}

export const openRepo = async (name = "pin-ledger", handlers: { readonly onBlocked?: () => void } = {}): Promise<Repo> => {
  const db = await openDB<LedgerDB>(name, 2, {
    upgrade: (database, oldVersion) => {
      if (oldVersion < 1) {
        database.createObjectStore("pins", { keyPath: "id" });
        database.createObjectStore("meta");
      }
      if (oldVersion < 2) database.createObjectStore("deleted", { keyPath: "pin.id" });
    },
    blocked: () => handlers.onBlocked?.(),
    // A newer copy of the app is waiting to upgrade: let go, and reload to pick it up.
    blocking: (_current, _next, event) => {
      (event.target as IDBDatabase).close();
      globalThis.location?.reload();
    },
  });
  return {
    listPins: async () => (await db.getAll("pins")).map(fromStored),
    putPins: async (pins) => {
      const stored = await Promise.all(pins.map(toStored));
      const tx = db.transaction(["pins", "deleted"], "readwrite");
      await Promise.all([...stored.flatMap((pin) => [tx.objectStore("pins").put(pin), tx.objectStore("deleted").delete(pin.id)]), tx.done]);
    },
    deletePins: async (entries) => {
      const tx = db.transaction(["pins", "deleted"], "readwrite");
      await Promise.all([
        ...entries.map(async ({ id, deletedAt }) => {
          const pin = await tx.objectStore("pins").get(id);
          if (pin === undefined) return;
          await Promise.all([tx.objectStore("deleted").put({ pin, deletedAt }), tx.objectStore("pins").delete(id)]);
        }),
        tx.done,
      ]);
    },
    putPinsIf: async (entries) => {
      const stored = await Promise.all(
        entries.map(async ({ pin, expectedUpdatedAt }) => ({ pin: await toStored(pin), expectedUpdatedAt })),
      );
      const tx = db.transaction(["pins", "deleted"], "readwrite");
      await Promise.all([
        ...stored.map(async ({ pin, expectedUpdatedAt }) => {
          const current = await tx.objectStore("pins").get(pin.id);
          if ((current?.updatedAt ?? null) !== expectedUpdatedAt) return;
          await Promise.all([tx.objectStore("pins").put(pin), tx.objectStore("deleted").delete(pin.id)]);
        }),
        tx.done,
      ]);
    },
    deletePinsIf: async (entries) => {
      const tx = db.transaction(["pins", "deleted"], "readwrite");
      await Promise.all([
        ...entries.map(async ({ id, deletedAt, expectedUpdatedAt }) => {
          const pin = await tx.objectStore("pins").get(id);
          if (pin === undefined || pin.updatedAt !== expectedUpdatedAt) return;
          await Promise.all([tx.objectStore("deleted").put({ pin, deletedAt }), tx.objectStore("pins").delete(id)]);
        }),
        tx.done,
      ]);
    },
    listDeleted: async () => (await db.getAll("deleted")).map(({ pin, deletedAt }) => ({ pin: fromStored(pin), deletedAt })),
    purgeDeleted: async (before) => {
      const tx = db.transaction("deleted", "readwrite");
      const old = (await tx.store.getAll()).filter((entry) => entry.deletedAt < before);
      await Promise.all([...old.map((entry) => tx.store.delete(entry.pin.id)), tx.done]);
    },
    getMeta: async (key) => (await db.get("meta", key)) ?? null,
    setMeta: async (key, value) => {
      await db.put("meta", value, key);
    },
  };
};
