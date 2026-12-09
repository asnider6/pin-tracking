import { useState } from "react";
import type { SyncState } from "../sync/useSync";

type Props = { readonly sync: SyncState; readonly now?: Date };

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

const ago = (at: string, now: Date): string => {
  const elapsed = Math.max(0, now.getTime() - new Date(at).getTime());
  if (elapsed < MINUTE_MS) return "just now";
  if (elapsed < HOUR_MS) return `${plural(Math.floor(elapsed / MINUTE_MS), "minute")} ago`;
  if (elapsed < DAY_MS) return `${plural(Math.floor(elapsed / HOUR_MS), "hour")} ago`;
  return `${plural(Math.floor(elapsed / DAY_MS), "day")} ago`;
};

const notBackedUp = (pending: number): string => `Not backed up yet (${plural(pending, "change")})`;

/** The status line when online backup is on and working. */
const okLine = ({ pending, lastSyncedAt, skippedPhotos }: SyncState, now: Date): string => {
  const base = pending > 0 ? notBackedUp(pending) : `Backed up ${lastSyncedAt === null ? "just now" : ago(lastSyncedAt, now)}`;
  return skippedPhotos > 0 ? `${base}. ${plural(skippedPhotos, "photo")} couldn't be saved online yet.` : base;
};

const USE_CODE_PROBLEMS: Readonly<Record<"bad-code" | "unknown-code" | "offline", string>> = {
  "bad-code": "Check your code: one of the words isn't right.",
  "unknown-code": "No backup uses that code.",
  offline: "Couldn't reach online backup. Check your connection and try again.",
};

/** The name her password manager files a code under. Each account's differs, so a second code never replaces the first. */
const usernameFor = (code: string): string => `My Pins (${code.split(" ")[0] ?? ""})`;

/**
 * A form so a password manager can offer to keep the code. A new code comes with its own name; when she types a code she
 * already has, the name is left empty for the password manager to fill in along with the code it picks.
 */
const CodeField = ({ code, autoComplete, onChange }: { code: string; autoComplete: string; onChange?: (code: string) => void }) => (
  <>
    {onChange === undefined ? (
      <input
        type="text"
        name="username"
        autoComplete="username"
        value={usernameFor(code)}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="visually-hidden"
      />
    ) : (
      <input
        type="text"
        name="username"
        autoComplete="username"
        defaultValue=""
        tabIndex={-1}
        aria-hidden="true"
        className="visually-hidden"
      />
    )}
    <div className="field">
      <label htmlFor="online-code">Your code</label>
      <input
        id="online-code"
        type="text"
        name="password"
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={code}
        readOnly={onChange === undefined}
        onChange={(e) => onChange?.(e.target.value)}
      />
    </div>
  </>
);

const Off = ({ sync }: { sync: SyncState }) => {
  // choose: the two ways in; confirm-new: the check before a new, empty backup; enter: typing a code she has.
  const [mode, setMode] = useState<"choose" | "confirm-new" | "enter">("choose");
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const attempt = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setProblem(null);
    try {
      setProblem(await work());
    } catch {
      setProblem("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const submitCode = (event: React.FormEvent) => {
    event.preventDefault();
    void attempt(async () => {
      const result = await sync.useCode(typed);
      return result === "ok" ? null : USE_CODE_PROBLEMS[result];
    });
  };

  return (
    <>
      <p>Back up your pins online so they're safe if you delete the app or lose your phone.</p>
      {sync.message !== null && (
        <p className="error" role="alert">
          {sync.message}
        </p>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {mode === "enter" && (
        <form onSubmit={submitCode} className="online-form">
          <CodeField code={typed} autoComplete="current-password" onChange={setTyped} />
          <div className="button-row">
            <button type="submit" className="primary" disabled={busy || typed.trim() === ""}>
              Turn on
            </button>
            <button type="button" onClick={() => setMode("choose")}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {mode === "confirm-new" && (
        // After a reinstall, a new backup is the wrong choice: it starts empty, and her pins stay in the old one.
        <div className="confirm">
          <p>Used online backup before, on this or another phone or iPad? Use your code instead, or your pins won't come back.</p>
          <div className="button-row">
            <button type="button" className="primary" onClick={() => setMode("enter")}>
              Use my code
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void attempt(() => sync.turnOn().then(() => null)).then(() => setMode("choose"))}
            >
              Make a new backup
            </button>
          </div>
        </div>
      )}
      {mode === "choose" && (
        <div className="button-row">
          <button type="button" className="primary" disabled={busy} onClick={() => setMode("confirm-new")}>
            Turn on online backup
          </button>
          <button type="button" disabled={busy} onClick={() => setMode("enter")}>
            I already have a code
          </button>
        </div>
      )}
    </>
  );
};

const CodeBox = ({ code }: { code: string }) => {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(code).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  return (
    <form onSubmit={(event) => event.preventDefault()} className="online-form">
      <CodeField code={code} autoComplete="new-password" />
      <div className="button-row">
        <button type="button" onClick={() => void copy()}>
          Copy
        </button>
        {copied && <span role="status">Copied</span>}
      </div>
      <p>Save this code somewhere safe, like Passwords or Notes. You need it to get your pins back on a new phone or iPad.</p>
    </form>
  );
};

const On = ({ sync, now, justTurnedOn }: { sync: SyncState; now: Date; justTurnedOn: boolean }) => {
  const [showCode, setShowCode] = useState(justTurnedOn);
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      {sync.status === "failed" ? (
        <p className="error" role="alert">
          {sync.message}
          {sync.pending > 0 && ` ${notBackedUp(sync.pending)}.`}
        </p>
      ) : (
        <p role="status">{sync.status === "syncing" ? "Backing up…" : okLine(sync, now)}</p>
      )}
      {showCode && sync.code !== null && <CodeBox code={sync.code} />}
      <div className="button-row">
        <button type="button" className="primary" disabled={sync.status === "syncing"} onClick={() => void sync.syncNow()}>
          Back up now
        </button>
        {sync.code !== null && (
          <button type="button" onClick={() => setShowCode(!showCode)}>
            {showCode ? "Hide my code" : "Show my code"}
          </button>
        )}
      </div>
      {confirming ? (
        <div className="confirm">
          <p>Your pins stay on this device and in your online backup.</p>
          <div className="button-row">
            <button type="button" onClick={() => void sync.turnOff()}>
              Turn off
            </button>
            <button type="button" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="link-button" onClick={() => setConfirming(true)}>
          Turn off on this device
        </button>
      )}
    </>
  );
};

export const OnlineBackup = ({ sync, now = new Date() }: Props) => {
  // Remembers that she turned it on in this visit, so her new code is shown straight away.
  const [started, setStarted] = useState(false);
  const turnOn = async () => {
    setStarted(true);
    await sync.turnOn();
  };

  return (
    <section className="panel" aria-labelledby="online-title">
      <h2 id="online-title">Online backup</h2>
      {sync.status === "off" ? <Off sync={{ ...sync, turnOn }} /> : <On sync={sync} now={now} justTurnedOn={started} />}
    </section>
  );
};
