import type { Pin } from "./pin";

/** True when something changed since the last export, or when there are pins and no export has happened yet. */
export const needsBackup = (pins: readonly Pin[], lastExportedAt: string | null): boolean =>
  pins.length > 0 && (lastExportedAt === null || pins.some((pin) => pin.updatedAt > lastExportedAt));

const STALE_AFTER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const isStale = (lastExportedAt: string | null, now: Date): boolean =>
  lastExportedAt !== null && now.getTime() - new Date(lastExportedAt).getTime() > STALE_AFTER_DAYS * DAY_MS;

/** The reminder to show on the list, if any: changes not yet saved take priority over a backup that is merely old. */
export const backupNudge = (pins: readonly Pin[], lastExportedAt: string | null, now: Date): string | null => {
  if (needsBackup(pins, lastExportedAt)) return "You've changed things since your last backup.";
  return pins.length > 0 && isStale(lastExportedAt, now) ? "It's been a while since your last backup. Tap Backup to save a copy." : null;
};
