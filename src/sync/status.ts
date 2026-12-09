import type { Pin } from "../domain/pin";
import type { Tombstone } from "../domain/snapshot";

export type SyncStatus = "off" | "syncing" | "ok" | "failed";

/** Pins edited and pins deleted since the last completed sync; everything when it has never completed. */
export const pendingChanges = (pins: readonly Pin[], deleted: readonly Tombstone[], lastSyncedAt: string | null): number =>
  lastSyncedAt === null
    ? pins.length + deleted.length
    : pins.filter((pin) => pin.updatedAt > lastSyncedAt).length + deleted.filter((entry) => entry.deletedAt > lastSyncedAt).length;

/** The nudge shown when online backup is on but the last run failed; null when there is nothing to say. */
export const syncNudge = ({ status, pending }: { readonly status: SyncStatus; readonly pending: number }): string | null =>
  status === "failed" && pending > 0
    ? `Not backed up yet (${pending} ${pending === 1 ? "change" : "changes"}). Open the app with a connection to back up.`
    : null;
