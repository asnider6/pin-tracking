import type { Pin } from "./pin";

export type ImportSummary = { readonly added: number; readonly updated: number; readonly unchanged: number };

const newest = (pins: readonly Pin[]): ReadonlyMap<string, Pin> =>
  pins.reduce((byId, pin) => {
    const seen = byId.get(pin.id);
    return seen !== undefined && seen.updatedAt >= pin.updatedAt ? byId : new Map([...byId, [pin.id, pin]]);
  }, new Map<string, Pin>());

/**
 * Adds unknown ids, replaces a pin only when the import is strictly newer, and never deletes. Safe to run twice.
 * Every pin it adds or replaces is stamped `now`: an import is an explicit act, so it beats older edits and deletions elsewhere.
 */
export const mergeImport = (
  existing: readonly Pin[],
  incoming: readonly Pin[],
  now: Date = new Date(),
): { readonly pins: readonly Pin[]; readonly summary: ImportSummary } => {
  const current = new Map(existing.map((pin) => [pin.id, pin] as const));
  const candidates = [...newest(incoming).values()];
  const isNew = (pin: Pin) => !current.has(pin.id);
  const isNewer = (pin: Pin) => (current.get(pin.id)?.updatedAt ?? "") < pin.updatedAt;
  const updates = candidates.filter((pin) => !isNew(pin) && isNewer(pin));
  const stamp = (pin: Pin): Pin => ({ ...pin, updatedAt: now.toISOString() });
  const additions = candidates.filter(isNew).map(stamp);
  const replacements = new Map(
    updates.map((pin) => {
      const keepsCurrentPhoto = pin.photo === null;
      const kept = current.get(pin.id);
      return [
        pin.id,
        stamp({
          ...pin,
          photo: pin.photo ?? kept?.photo ?? null,
          photoHash: keepsCurrentPhoto ? (kept?.photoHash ?? null) : pin.photoHash,
        }),
      ] as const;
    }),
  );
  return {
    pins: [...existing.map((pin) => replacements.get(pin.id) ?? pin), ...additions],
    summary: {
      added: additions.length,
      updated: updates.length,
      unchanged: candidates.length - additions.length - updates.length,
    },
  };
};
