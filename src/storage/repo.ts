import { openDB, type DBSchema } from "idb";
import type { Pin } from "../domain/pin";

export type MetaKey =
  "lastExportedAt" | "rate" | "displayCurrency" | "lastEntryCurrency" | "lastSeenVersion" | "collectionView" | "safetyNoticeSeen";

export type Repo = {
  readonly listPins: () => Promise<readonly Pin[]>;
  readonly putPins: (pins: readonly Pin[]) => Promise<void>;
  readonly deletePin: (id: string) => Promise<void>;
  readonly getMeta: (key: MetaKey) => Promise<string | null>;
  readonly setMeta: (key: MetaKey, value: string) => Promise<void>;
};

/** Photos are kept as plain bytes: Safari can fail to store Blob objects in IndexedDB. */
type StoredPhoto = { readonly bytes: ArrayBuffer; readonly type: string };
/** Pins saved by earlier versions have no setSize. */
type StoredPin = Omit<Pin, "photo" | "setSize"> & { readonly setSize?: number | null; readonly photo: StoredPhoto | Blob | null };

const toStored = async (pin: Pin): Promise<StoredPin> => ({
  ...pin,
  photo: pin.photo === null ? null : { bytes: await pin.photo.arrayBuffer(), type: pin.photo.type },
});

/** Reads both the bytes form and the Blob form earlier versions wrote. */
const fromStored = (stored: StoredPin): Pin => ({
  ...stored,
  setSize: stored.setSize ?? null,
  photo: stored.photo === null || stored.photo instanceof Blob ? stored.photo : new Blob([stored.photo.bytes], { type: stored.photo.type }),
});

interface LedgerDB extends DBSchema {
  pins: { key: string; value: StoredPin };
  meta: { key: MetaKey; value: string };
}

export const openRepo = async (name = "pin-ledger"): Promise<Repo> => {
  const db = await openDB<LedgerDB>(name, 1, {
    upgrade: (database) => {
      database.createObjectStore("pins", { keyPath: "id" });
      database.createObjectStore("meta");
    },
  });
  return {
    listPins: async () => (await db.getAll("pins")).map(fromStored),
    putPins: async (pins) => {
      const stored = await Promise.all(pins.map(toStored));
      const tx = db.transaction("pins", "readwrite");
      await Promise.all([...stored.map((pin) => tx.store.put(pin)), tx.done]);
    },
    deletePin: (id) => db.delete("pins", id),
    getMeta: async (key) => (await db.get("meta", key)) ?? null,
    setMeta: async (key, value) => {
      await db.put("meta", value, key);
    },
  };
};
