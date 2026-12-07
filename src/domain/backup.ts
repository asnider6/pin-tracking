import type { Pin } from "./pin";

/** True when something changed since the last export, or when there are pins and no export has happened yet. */
export const needsBackup = (pins: readonly Pin[], lastExportedAt: string | null): boolean =>
  pins.length > 0 && (lastExportedAt === null || pins.some((pin) => pin.updatedAt > lastExportedAt));
