import { useState } from "react";
import type { Pin } from "../domain/pin";
import { setProgress, type SetProgress } from "../domain/sets";
import { Sparkle } from "./Sparkle";
import { Thumb } from "./Thumb";

type Props = {
  readonly pins: readonly Pin[];
  readonly onOpen: (id: string) => void;
  /** Which set is open. Pass both to keep it across screens; leave out and the screen remembers it itself. */
  readonly openName?: string | null;
  readonly onOpenName?: (name: string | null) => void;
};

const MAX_SLOTS = 12;

const ownedLine = (set: SetProgress): string => (set.size === null ? `${set.owned} owned` : `${set.owned} of ${set.size} owned`);

const range = (count: number): readonly number[] => Array.from({ length: Math.max(0, count) }, (_, index) => index);

/** Owned pins first, then a dashed slot for each pin still to find, up to a sensible number. */
const Slots = ({ set }: { set: SetProgress }) => {
  const ownedPins = set.pins.filter((pin) => pin.isOwned).slice(0, MAX_SLOTS);
  const empty = Math.min(set.toFind ?? 0, MAX_SLOTS - ownedPins.length);
  const hidden = (set.size ?? 0) - ownedPins.length - empty;
  return (
    <span className="slots">
      {ownedPins.map((pin) => (
        <Thumb key={pin.id} photo={pin.photo} owned />
      ))}
      {range(empty).map((index) => (
        <span key={`empty-${index}`} className="slot todo" aria-hidden="true" />
      ))}
      {hidden > 0 && <small>+{hidden} more</small>}
    </span>
  );
};

const SetCard = ({ set, onOpen }: { set: SetProgress; onOpen: () => void }) => (
  <li>
    <button type="button" className="set-card" onClick={onOpen}>
      <span className="set-head">
        <strong>{set.name}</strong>
        <span>{ownedLine(set)}</span>
      </span>
      {set.size !== null && (
        <span
          className="progress"
          role="progressbar"
          aria-label={set.name}
          aria-valuemin={0}
          aria-valuemax={set.size}
          aria-valuenow={set.owned}
        >
          <span style={{ width: `${Math.min(100, (set.owned / set.size) * 100)}%` }} />
        </span>
      )}
      <Slots set={set} />
      {set.complete && (
        <span className="set-done">
          <Sparkle />
          Complete
        </span>
      )}
    </button>
  </li>
);

const SetDetail = ({ set, onBack, onOpen }: { set: SetProgress; onBack: () => void; onOpen: (id: string) => void }) => (
  <div className="screen has-tabs">
    <header className="bar">
      <h1>{set.name}</h1>
      <button type="button" onClick={onBack}>
        Back to sets
      </button>
    </header>
    <p className="intro">{set.size === null ? ownedLine(set) : `${ownedLine(set)}${set.complete ? "" : `, ${set.toFind} to find`}`}</p>
    <ul className="pin-list">
      {set.pins.map((pin) => (
        <li key={pin.id}>
          <button type="button" className="pin-row" onClick={() => onOpen(pin.id)}>
            <Thumb photo={pin.photo} owned={pin.isOwned} />
            <span className="pin-main">
              <strong>{pin.name}</strong>
              <span className="meta">
                <span>{pin.isOwned ? "Own" : "Want"}</span>
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  </div>
);

export const SetsScreen = ({ pins, onOpen, openName: controlled, onOpenName }: Props) => {
  const [own, setOwn] = useState<string | null>(null);
  const openName = controlled === undefined ? own : controlled;
  const setOpenName = onOpenName ?? setOwn;
  const sets = setProgress(pins);
  const open = sets.find((set) => set.name === openName);
  if (open !== undefined) return <SetDetail set={open} onBack={() => setOpenName(null)} onOpen={onOpen} />;

  const sized = sets.filter((set) => set.size !== null);
  const unsized = sets.filter((set) => set.size === null);
  const list = (group: readonly SetProgress[]) => (
    <ul className="set-list">
      {group.map((set) => (
        <SetCard key={set.name} set={set} onOpen={() => setOpenName(set.name)} />
      ))}
    </ul>
  );

  return (
    <div className="screen has-tabs">
      <header className="bar">
        <h1>Sets</h1>
      </header>
      {sets.length === 0 && (
        <div className="empty">
          <Sparkle className="empty-spark" />
          <p>Give a pin a series, like a set name, and your sets show up here.</p>
          <p>Open a pin, then More details, and fill in Series and Set size.</p>
        </div>
      )}
      {sized.length > 0 && list(sized)}
      {unsized.length > 0 && (
        <>
          <h2 className="subhead">Sets without a size</h2>
          {list(unsized)}
        </>
      )}
    </div>
  );
};
