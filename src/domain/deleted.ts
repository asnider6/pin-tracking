export const DELETED_KEEP_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Deleted pins older than this ISO time are forgotten. */
export const purgeBefore = (now: Date): string => new Date(now.getTime() - DELETED_KEEP_DAYS * DAY_MS).toISOString();

/** Whole days a deleted pin can still be put back (30 just after deleting, 0 once the time is up). */
export const daysLeft = (deletedAt: string, now: Date): number =>
  Math.max(
    0,
    Math.min(DELETED_KEEP_DAYS, Math.ceil((new Date(deletedAt).getTime() + DELETED_KEEP_DAYS * DAY_MS - now.getTime()) / DAY_MS)),
  );

/**
 * The time to stamp a restored pin with: now, unless its deletion is dated later (a clock set back, or another device running
 * ahead), in which case one millisecond after the deletion so the restore still wins. No deletion on record means now.
 */
export const restoredAt = (now: Date, deletedAt: string | null): string =>
  new Date(Math.max(now.getTime(), deletedAt === null ? 0 : new Date(deletedAt).getTime() + 1)).toISOString();
