import { useCallback, useEffect, useMemo, useState } from "react";
import { APP_VERSION } from "../changelog";
import { parseView, type CollectionView, type DisplayContext } from "../domain/collection";
import { defaultRate, isValidRate, parseStoredRate, type Rate } from "../domain/currency";
import type { Currency, Pin } from "../domain/pin";
import type { Repo } from "../storage/repo";

type State = {
  readonly loaded: boolean;
  readonly pins: readonly Pin[];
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
  readonly replaceAll: (pins: readonly Pin[]) => Promise<void>;
};

const initial: State = {
  loaded: false,
  pins: [],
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
    void Promise.all([
      repo.listPins(),
      repo.getMeta("rate"),
      repo.getMeta("displayCurrency"),
      repo.getMeta("lastEntryCurrency"),
      repo.getMeta("lastExportedAt"),
      repo.getMeta("lastSeenVersion"),
      repo.getMeta("collectionView"),
      repo.getMeta("safetyNoticeSeen"),
    ])
      .then(([pins, rate, currency, entry, exported, seen, view, noticeSeen]) => {
        // A first install has nothing to announce, so it starts out as having seen this version.
        if (seen === null) void repo.setMeta("lastSeenVersion", APP_VERSION).catch(() => undefined);
        setState({
          loaded: true,
          pins,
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
  const save = useCallback(
    async (pin: Pin) => {
      await repo.putPins([pin]);
      setState((s) => ({ ...s, pins: upsert(s.pins, pin) }));
    },
    [repo],
  );
  const remove = useCallback(
    async (id: string) => {
      await repo.deletePin(id);
      setState((s) => ({ ...s, pins: s.pins.filter((p) => p.id !== id) }));
    },
    [repo],
  );
  const replaceAll = useCallback(
    async (pins: readonly Pin[]) => {
      await repo.putPins(pins);
      setState((s) => ({ ...s, pins: pins.reduce(upsert, s.pins) }));
    },
    [repo],
  );
  const display = useMemo(() => ({ currency: state.currency, rate: state.rate }), [state.currency, state.rate]);

  return {
    loaded: state.loaded,
    loadError,
    pins: state.pins,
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
    replaceAll,
  };
};
