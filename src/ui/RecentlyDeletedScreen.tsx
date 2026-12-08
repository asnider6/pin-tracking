import { daysLeft, DELETED_KEEP_DAYS } from "../domain/deleted";
import type { Pin } from "../domain/pin";
import type { DeletedPin } from "../storage/repo";
import { Thumb } from "./Thumb";

type Props = {
  readonly deleted: readonly DeletedPin[];
  readonly now: Date;
  readonly onPutBack: (pin: Pin) => void;
  readonly onBack: () => void;
};

const daysText = (days: number): string => `${days} ${days === 1 ? "day" : "days"} left`;

/** Pins she deleted in the last 30 days, newest first, each with a way to put it back. */
export const RecentlyDeletedScreen = ({ deleted, now, onPutBack, onBack }: Props) => (
  <div className="screen form">
    <header className="bar">
      <h1>Recently deleted</h1>
      <button type="button" onClick={onBack}>
        Back
      </button>
    </header>

    {deleted.length === 0 ? (
      <div className="empty">
        <p>Nothing deleted in the last {DELETED_KEEP_DAYS} days.</p>
      </div>
    ) : (
      <ul className="pin-list">
        {[...deleted]
          .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
          .map(({ pin, deletedAt }) => (
            <li key={pin.id} className="pin-row">
              <Thumb photo={pin.photo} owned={pin.isOwned} />
              <span className="pin-main">
                <strong>{pin.name.trim() === "" ? "Unnamed pin" : pin.name}</strong>
                <span className="meta">{daysText(daysLeft(deletedAt, now))}</span>
              </span>
              <button type="button" onClick={() => onPutBack(pin)}>
                Put back
              </button>
            </li>
          ))}
      </ul>
    )}
  </div>
);
