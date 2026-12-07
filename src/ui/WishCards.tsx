import type { Pin } from "../domain/pin";
import { progressFor } from "../domain/sets";
import { Thumb } from "./Thumb";

type Props = {
  /** The wanted pins to show. */
  readonly pins: readonly Pin[];
  /** Every pin she has, so a card can say how far along its set is. */
  readonly allPins: readonly Pin[];
  readonly onOpen: (id: string) => void;
  readonly onGotIt: (pin: Pin) => void;
};

const setHint = (pin: Pin, allPins: readonly Pin[]): string | null => {
  const progress = progressFor(allPins, pin.series);
  return progress === null || progress.size === null ? null : `${progress.owned} of ${progress.size} in ${progress.name}`;
};

/** Large photo cards for pins she is hunting, each with a button for when she finds it. */
export const WishCards = ({ pins, allPins, onOpen, onGotIt }: Props) => (
  <ul className="wish-cards">
    {pins.map((pin) => {
      const hint = setHint(pin, allPins);
      return (
        <li key={pin.id} className="wish-card">
          <button type="button" className="wish-open" onClick={() => onOpen(pin.id)}>
            <Thumb photo={pin.photo} owned={false} large />
            <strong>{pin.name}</strong>
            {hint !== null && <small className="wish-set">{hint}</small>}
          </button>
          <button type="button" className="primary gotit" aria-label={`Got it! ${pin.name}`} onClick={() => onGotIt(pin)}>
            Got it!
          </button>
        </li>
      );
    })}
  </ul>
);
