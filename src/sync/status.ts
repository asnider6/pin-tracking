import type { Pin } from "../domain/pin";
import type { Tombstone } from "../domain/snapshot";
import type { SyncErrorKind } from "./api";

export type SyncStatus = "off" | "syncing" | "ok" | "failed";

/** Pins edited and pins deleted since the last completed sync; everything when it has never completed. */
export const pendingChanges = (pins: readonly Pin[], deleted: readonly Tombstone[], lastSyncedAt: string | null): number =>
  lastSyncedAt === null
    ? pins.length + deleted.length
    : pins.filter((pin) => pin.updatedAt > lastSyncedAt).length + deleted.filter((entry) => entry.deletedAt > lastSyncedAt).length;

/** Why the last sync failed: a network problem, or one of the engine's other outcomes. */
export type FailureReason = SyncErrorKind | "unsupported" | "unreadable";

const advice = (reason: FailureReason | null): string => {
  if (reason === "unsupported" || reason === "unreadable") return "Update this app to keep backing up.";
  if (reason === "server") return "See Backup for what went wrong.";
  return "Open the app with a connection to back up.";
};

/** The nudge shown when online backup is on but the last run failed; null when there is nothing to say. */
export const syncNudge = ({
  status,
  pending,
  reason = null,
}: {
  readonly status: SyncStatus;
  readonly pending: number;
  readonly reason?: FailureReason | null;
}): string | null =>
  status === "failed" && pending > 0 ? `Not backed up yet (${pending} ${pending === 1 ? "change" : "changes"}). ${advice(reason)}` : null;
