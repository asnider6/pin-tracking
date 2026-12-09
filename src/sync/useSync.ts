import { validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Collection } from "../ui/useCollection";
import { downscalePhoto } from "../storage/photo";
import type { Repo } from "../storage/repo";
import { createApi, isSyncError } from "./api";
import { syncOnce, type SyncOutcome } from "./engine";
import { pendingChanges, type FailureReason, type SyncStatus } from "./status";

export type SyncState = {
  readonly status: SyncStatus;
  /** What kind of failure the last sync had; null when it didn't fail. */
  readonly reason: FailureReason | null;
  /** Why it failed, or why it is off (e.g. this device was signed out). */
  readonly message: string | null;
  readonly lastSyncedAt: string | null;
  /** Changes made on this device since the last completed sync, counted from what is already in memory. */
  readonly pending: number;
  /** Photos that stayed on this device after the last sync (too big to shrink, or refused by the server). */
  readonly skippedPhotos: number;
  readonly code: string | null;
  readonly turnOn: () => Promise<void>;
  readonly useCode: (code: string) => Promise<"ok" | "bad-code" | "unknown-code" | "offline">;
  readonly syncNow: () => Promise<void>;
  readonly turnOff: () => Promise<void>;
};

type Options = { readonly fetcher?: typeof fetch; readonly debounceMs?: number };

const SIGNED_OUT_MESSAGE = "This device was signed out of online backup. Enter your code to turn it back on.";
const UNEXPECTED_MESSAGE = "Online backup couldn't read your pins on this device. Try again.";
const CODE_WORDS = 12;

const browserFetch: typeof fetch = (input, init) => fetch(input, init);

/** Lowercase, trimmed, single spaces: the same as the server, so a typed code hashes the same. */
const normalizeCode = (text: string): string => text.trim().toLowerCase().split(/\s+/).join(" ");
const isValidCode = (code: string): boolean => code.split(" ").length === CODE_WORDS && validateMnemonic(code, wordlist);

/** Meta can't be deleted, so a cleared value is stored as the empty string. */
const stored = (value: string | null): string | null => (value === null || value === "" ? null : value);

type Internal = {
  readonly loaded: boolean;
  readonly token: string | null;
  readonly code: string | null;
  readonly lastSyncedAt: string | null;
  readonly running: boolean;
  readonly failed: boolean;
  readonly reason: FailureReason | null;
  readonly message: string | null;
  readonly skippedPhotos: number;
};

const INITIAL: Internal = {
  loaded: false,
  token: null,
  code: null,
  lastSyncedAt: null,
  running: false,
  failed: false,
  reason: null,
  message: null,
  skippedPhotos: 0,
};

const signedIn = (token: string, code: string): Partial<Internal> => ({
  token,
  code,
  lastSyncedAt: null,
  running: true,
  failed: false,
  reason: null,
  message: null,
  skippedPhotos: 0,
});

const signedOut = (message: string | null): Partial<Internal> => ({
  token: null,
  code: null,
  lastSyncedAt: null,
  running: false,
  failed: false,
  reason: null,
  message,
  skippedPhotos: 0,
});

const statusOf = (state: Internal): SyncStatus => {
  if (!state.loaded) return "syncing";
  if (state.token === null) return "off";
  if (state.running) return "syncing";
  return state.failed ? "failed" : "ok";
};

export const useSync = (repo: Repo, collection: Collection, options: Options = {}): SyncState => {
  const { fetcher = browserFetch, debounceMs = 3000 } = options;
  const { reload, pins, deleted } = collection;
  const [state, setState] = useState<Internal>(INITIAL);
  const update = useCallback((changes: Partial<Internal>) => setState((current) => ({ ...current, ...changes })), []);

  // The token the running code should use. Kept outside React state so a run, a timer or an event always sees the current one.
  const tokenRef = useRef<string | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const queued = useRef(false);

  const clearStored = useCallback(
    () => Promise.all((["syncToken", "syncCode", "lastSyncedAt"] as const).map((key) => repo.setMeta(key, ""))).then(() => undefined),
    [repo],
  );

  const once = useCallback(async (): Promise<void> => {
    const token = tokenRef.current;
    if (token === null) return;
    update({ running: true });
    const outcome = await syncOnce({ repo, api: createApi(fetcher, token), now: () => new Date(), shrink: downscalePhoto }).catch(
      (): SyncOutcome => ({ ok: false, reason: "server", message: UNEXPECTED_MESSAGE }),
    );
    // She turned it off (or signed in again) while this ran: its result is no longer hers to show.
    if (tokenRef.current !== token) return;
    if (outcome.ok) {
      update({
        running: false,
        failed: false,
        reason: null,
        message: null,
        lastSyncedAt: outcome.syncedAt,
        skippedPhotos: outcome.skippedPhotos,
      });
      if (outcome.changedLocally) await reload().catch(() => undefined);
      return;
    }
    if (outcome.reason !== "signed-out") return update({ running: false, failed: true, reason: outcome.reason, message: outcome.message });
    tokenRef.current = null;
    await clearStored().catch(() => undefined);
    update(signedOut(SIGNED_OUT_MESSAGE));
  }, [repo, fetcher, reload, update, clearStored]);

  /** One sync at a time: a request during a run is remembered, and runs once more when this one ends. */
  const loop = useCallback(async (): Promise<void> => {
    queued.current = false;
    await once();
    return queued.current ? loop() : undefined;
  }, [once]);

  const request = useCallback((): Promise<void> => {
    if (inflight.current !== null) {
      queued.current = true;
      return inflight.current;
    }
    const running = loop().finally(() => {
      inflight.current = null;
    });
    inflight.current = running;
    return running;
  }, [loop]);

  // Load what was saved, then sync once.
  useEffect(() => {
    void Promise.all([repo.getMeta("syncToken"), repo.getMeta("syncCode"), repo.getMeta("lastSyncedAt")])
      .then(([token, code, last]) => {
        const saved = stored(token);
        tokenRef.current = saved;
        setState({ ...INITIAL, loaded: true, token: saved, code: stored(code), lastSyncedAt: stored(last), running: saved !== null });
        return saved === null ? undefined : request();
      })
      .catch(() => setState({ ...INITIAL, loaded: true }));
  }, [repo, request]);

  const signedInAs = useCallback(
    async (token: string, code: string) => {
      await repo.setMeta("syncToken", token);
      await repo.setMeta("syncCode", code);
      await repo.setMeta("lastSyncedAt", "");
      tokenRef.current = token;
      update(signedIn(token, code));
      void request();
    },
    [repo, update, request],
  );

  const turnOn = useCallback(async () => {
    try {
      const account = await createApi(fetcher, null).createAccount();
      await signedInAs(account.token, account.code);
    } catch (error) {
      update({ message: isSyncError(error) ? error.message : "Couldn't turn on online backup. Try again." });
    }
  }, [fetcher, signedInAs, update]);

  const useCode = useCallback(
    async (typed: string): Promise<"ok" | "bad-code" | "unknown-code" | "offline"> => {
      const code = normalizeCode(typed);
      if (!isValidCode(code)) return "bad-code";
      const token = await createApi(fetcher, null)
        .signIn(code)
        .catch((error: unknown) => {
          if (isSyncError(error)) return "offline" as const;
          throw error;
        });
      if (token === "offline") return "offline";
      if (token === null) return "unknown-code";
      await signedInAs(token, code);
      return "ok";
    },
    [fetcher, signedInAs],
  );

  const turnOff = useCallback(async () => {
    await inflight.current;
    const token = tokenRef.current;
    if (token === null) return;
    // Already signed out, or no connection: either way this device is done with it. Only a device that can't be reached is left registered.
    await createApi(fetcher, token)
      .signOut()
      .catch(() => undefined);
    tokenRef.current = null;
    await clearStored();
    update(signedOut(null));
  }, [fetcher, clearStored, update]);

  const token = state.token;
  const tombstones = useMemo(() => deleted.map(({ pin, deletedAt }) => ({ id: pin.id, deletedAt })), [deleted]);
  const pending = useMemo(
    () => (token === null ? 0 : pendingChanges(pins, tombstones, state.lastSyncedAt)),
    [token, pins, tombstones, state.lastSyncedAt],
  );

  // A few seconds after her last change, so a burst of edits is one sync.
  useEffect(() => {
    if (token === null || pending === 0) return undefined;
    const timer = setTimeout(() => void request(), debounceMs);
    return () => clearTimeout(timer);
  }, [token, pending, pins, deleted, debounceMs, request]);

  useEffect(() => {
    if (token === null) return undefined;
    const onVisible = () => (document.visibilityState === "visible" ? void request() : undefined);
    const onOnline = () => void request();
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, request]);

  return {
    status: statusOf(state),
    reason: state.failed ? state.reason : null,
    message: state.message,
    lastSyncedAt: state.lastSyncedAt,
    pending,
    skippedPhotos: state.skippedPhotos,
    code: state.code,
    turnOn,
    useCode,
    syncNow: request,
    turnOff,
  };
};
