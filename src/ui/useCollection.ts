import { useCallback, useEffect, useMemo, useState } from "react";
import { APP_VERSION } from "../changelog";
import { parseView, type CollectionView, type DisplayContext } from "../domain/collection";
import { purgeBefore, restoredAt } from "../domain/deleted";
import { defaultRate, isValidRate, parseStoredRate, type Rate } from "../domain/currency";
import type { Currency, Pin } from "../domain/pin";
import type { DeletedPin, Repo } from "../storage/repo";

type State = {
  readonly loaded: boolean;
  readonly pins: readonly Pin[];
  readonly deleted: readonly DeletedPin[];
  readonly rate: Rate;
  readonly currency: Currency;
  readonly lastEntryCurrency: Currency;
  readonly lastExportedAt: string | null;
  readonly lastSeenVersion: string;
  readonly view: CollectionView;
  readonly safetyNoticeSeen: boolean;
};

export type Collection = {
  readonly loaded: boolean;
  readonly loadError: boolean;
  readonly pins: readonly Pin[];
  readonly deleted: readonly DeletedPin[];
  readonly display: DisplayContext;
  readonly lastEntryCurrency: Currency;
  readonly lastExportedAt: string | null;
  readonly lastSeenVersion: string;
  readonly view: CollectionView;
  readonly safetyNoticeSeen: boolean;
  readonly markSafetyNoticeSeen: () => Promise<void>;
  readonly setView: (view: CollectionView) => Promise<void>;
  readonly markVersionSeen: () => Promise<void>;
  readonly setLastExportedAt: (at: string) => Promise<void>;
  readonly setRate: (rate: Rate) => Promise<void>;
  readonly setLastEntryCurrency: (currency: Currency) => Promise<void>;
  readonly setDisplayCurrency: (currency: Currency) => Promise<void>;
  readonly save: (pin: Pin) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
  /** Puts a deleted pin back, stamped now (or just after its deletion, if that is dated later) so it beats its own deletion. */
  readonly restore: (pin: Pin) => Promise<void>;
  /** Re-reads pins and deleted pins from storage. */
  readonly reload: () => Promise<void>;
  readonly replaceAll: (pins: readonly Pin[]) => Promise<void>;
};

const initial: State = {
  loaded: false,
  pins: [],
  deleted: [],
  rate: defaultRate,
  currency: "CAD",
  lastEntryCurrency: "CAD",
  lastExportedAt: null,
  lastSeenVersion: APP_VERSION,
  view: "list",
  safetyNoticeSeen: false,
};

const upsert = (pins: readonly Pin[], pin: Pin): readonly Pin[] =>
  pins.some((p) => p.id === pin.id) ? pins.map((p) => (p.id === pin.id ? pin : p)) : [...pins, pin];

export const useCollection = (repo: Repo): Collection => {
  const [state, setState] = useState<State>(initial);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    // Forgetting old deleted pins is housekeeping: if it fails they are just kept a little longer.
    void repo
      .purgeDeleted(purgeBefore(new Date()))
      .catch(() => undefined)
      .then(() =>
        Promise.all([
          repo.listPins(),
          repo.listDeleted(),
          repo.getMeta("rate"),
          repo.getMeta("displayCurrency"),
          repo.getMeta("lastEntryCurrency"),
          repo.getMeta("lastExportedAt"),
          repo.getMeta("lastSeenVersion"),
          repo.getMeta("collectionView"),
          repo.getMeta("safetyNoticeSeen"),
        ]),
      )
      .then(([pins, deleted, rate, currency, entry, exported, seen, view, noticeSeen]) => {
        // A first install has nothing to announce, so it starts out as having seen this version.
        if (seen === null) void repo.setMeta("lastSeenVersion", APP_VERSION).catch(() => undefined);
        setState({
          loaded: true,
          pins,
          deleted,
          rate: parseStoredRate(rate),
          currency: currency === "USD" ? "USD" : "CAD",
          lastEntryCurrency: entry === "USD" ? "USD" : "CAD",
          lastExportedAt: exported,
          lastSeenVersion: seen ?? APP_VERSION,
          view: parseView(view),
          safetyNoticeSeen: noticeSeen !== null,
        });
      })
      .catch(() => setLoadError(true));
  }, [repo]);

  const setDisplayCurrency = useCallback(
    async (currency: Currency) => {
      setState((s) => ({ ...s, currency }));
      await repo.setMeta("displayCurrency", currency);
    },
    [repo],
  );
  const setLastEntryCurrency = useCallback(
    async (currency: Currency) => {
      setState((s) => ({ ...s, lastEntryCurrency: currency }));
      await repo.setMeta("lastEntryCurrency", currency);
    },
    [repo],
  );
  const setLastExportedAt = useCallback(
    async (at: string) => {
      setState((s) => ({ ...s, lastExportedAt: at }));
      await repo.setMeta("lastExportedAt", at);
    },
    [repo],
  );
  const setView = useCallback(
    async (view: CollectionView) => {
      setState((s) => ({ ...s, view }));
      await repo.setMeta("collectionView", view);
    },
    [repo],
  );
  const markVersionSeen = useCallback(async () => {
    setState((s) => ({ ...s, lastSeenVersion: APP_VERSION }));
    await repo.setMeta("lastSeenVersion", APP_VERSION);
  }, [repo]);
  const markSafetyNoticeSeen = useCallback(async () => {
    setState((s) => ({ ...s, safetyNoticeSeen: true }));
    await repo.setMeta("safetyNoticeSeen", "yes");
  }, [repo]);
  const setRate = useCallback(
    async (rate: Rate) => {
      if (!isValidRate(rate.cadPerUsd)) return;
      setState((s) => ({ ...s, rate }));
      await repo.setMeta("rate", JSON.stringify(rate));
    },
    [repo],
  );
  const reload = useCallback(async () => {
    const [pins, deleted] = await Promise.all([repo.listPins(), repo.listDeleted()]);
    setState((s) => ({ ...s, pins, deleted }));
  }, [repo]);
  const save = useCallback(
    async (pin: Pin) => {
      await repo.putPins([pin]);
      setState((s) => ({ ...s, pins: upsert(s.pins, pin), deleted: s.deleted.filter((d) => d.pin.id !== pin.id) }));
    },
    [repo],
  );
  const remove = useCallback(
    async (id: string) => {
      const deletedAt = new Date().toISOString();
      await repo.deletePins([{ id, deletedAt }]);
      setState((s) => {
        const gone = s.pins.find((p) => p.id === id);
        return {
          ...s,
          pins: s.pins.filter((p) => p.id !== id),
          deleted: gone === undefined ? s.deleted : [...s.deleted, { pin: gone, deletedAt }],
        };
      });
    },
    [repo],
  );
  const restore = useCallback(
    (pin: Pin) =>
      save({ ...pin, updatedAt: restoredAt(new Date(), state.deleted.find((entry) => entry.pin.id === pin.id)?.deletedAt ?? null) }),
    [save, state.deleted],
  );
  const replaceAll = useCallback(
    async (pins: readonly Pin[]) => {
      await repo.putPins(pins);
      setState((s) => ({
        ...s,
        pins: pins.reduce(upsert, s.pins),
        deleted: s.deleted.filter((d) => !pins.some((p) => p.id === d.pin.id)),
      }));
    },
    [repo],
  );
  const display = useMemo(() => ({ currency: state.currency, rate: state.rate }), [state.currency, state.rate]);

  return {
    loaded: state.loaded,
    loadError,
    pins: state.pins,
    deleted: state.deleted,
    display,
    lastEntryCurrency: state.lastEntryCurrency,
    setLastEntryCurrency,
    setRate,
    lastExportedAt: state.lastExportedAt,
    lastSeenVersion: state.lastSeenVersion,
    view: state.view,
    safetyNoticeSeen: state.safetyNoticeSeen,
    markSafetyNoticeSeen,
    setView,
    markVersionSeen,
    setLastExportedAt,
    setDisplayCurrency,
    save,
    remove,
    restore,
    reload,
    replaceAll,
  };
};
