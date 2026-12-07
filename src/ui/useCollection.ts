import { useCallback, useEffect, useMemo, useState } from "react";
import type { DisplayContext } from "../domain/collection";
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
};

export type Collection = {
  readonly loaded: boolean;
  readonly loadError: boolean;
  readonly pins: readonly Pin[];
  readonly display: DisplayContext;
  readonly lastEntryCurrency: Currency;
  readonly lastExportedAt: string | null;
  readonly setLastExportedAt: (at: string) => Promise<void>;
  readonly setRate: (rate: Rate) => Promise<void>;
  readonly setLastEntryCurrency: (currency: Currency) => Promise<void>;
  readonly setDisplayCurrency: (currency: Currency) => Promise<void>;
  readonly save: (pin: Pin) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
  readonly replaceAll: (pins: readonly Pin[]) => Promise<void>;
};

const initial: State = { loaded: false, pins: [], rate: defaultRate, currency: "CAD", lastEntryCurrency: "CAD", lastExportedAt: null };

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
    ])
      .then(([pins, rate, currency, entry, exported]) =>
        setState({
          loaded: true,
          pins,
          rate: parseStoredRate(rate),
          currency: currency === "USD" ? "USD" : "CAD",
          lastEntryCurrency: entry === "USD" ? "USD" : "CAD",
          lastExportedAt: exported,
        }),
      )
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
    setLastExportedAt,
    setDisplayCurrency,
    save,
    remove,
    replaceAll,
  };
};
