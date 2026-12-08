/**
 * Whether to tell her that her pins live only on this device. Only worth saying when there is something to lose
 * (she has pins), nothing has been done about it (no backup yet) and she hasn't been told already.
 */
export const shouldShowSafetyNotice = ({
  pinCount,
  lastExportedAt,
  seen,
}: {
  pinCount: number;
  lastExportedAt: string | null;
  seen: boolean;
}): boolean => pinCount > 0 && lastExportedAt === null && !seen;
