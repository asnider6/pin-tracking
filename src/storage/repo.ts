import { openDB, type DBSchema } from "idb";
import type { Pin } from "../domain/pin";

export type MetaKey = "lastExportedAt" | "rate" | "displayCurrency" | "lastEntryCurrency";

export type Repo = {
  readonly listPins: () => Promise<readonly Pin[]>;
  readonly putPins: (pins: readonly Pin[]) => Promise<void>;
  readonly deletePin: (id: string) => Promise<void>;
  readonly getMeta: (key: MetaKey) => Promise<string | null>;
  readonly setMeta: (key: MetaKey, value: string) => Promise<void>;
};

interface LedgerDB extends DBSchema {
  pins: { key: string; value: Pin };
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
    listPins: () => db.getAll("pins"),
    putPins: async (pins) => {
      const tx = db.transaction("pins", "readwrite");
      await Promise.all([...pins.map((pin) => tx.store.put(pin)), tx.done]);
    },
    deletePin: (id) => db.delete("pins", id),
    getMeta: async (key) => (await db.get("meta", key)) ?? null,
    setMeta: async (key, value) => {
      await db.put("meta", value, key);
    },
  };
};
