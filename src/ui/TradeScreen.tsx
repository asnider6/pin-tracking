import { useState } from "react";
import type { CollectionView } from "../domain/collection";
import type { Pin } from "../domain/pin";
import { tradePins, tradeText } from "../domain/shareText";
import { PinGrid } from "./PinGrid";
import { Sparkle } from "./Sparkle";
import { Thumb } from "./Thumb";

type Props = {
  readonly pins: readonly Pin[];
  readonly view: CollectionView;
  readonly onView: (view: CollectionView) => void;
  readonly onOpen: (id: string) => void;
  readonly onCopy: (text: string) => Promise<void>;
  readonly onShare: (pins: readonly Pin[]) => Promise<void>;
};

const CONDITIONS: Readonly<Record<string, string>> = { mint: "Mint", good: "Good", flawed: "Flawed" };

const details = (pin: Pin): string => [pin.editionDetail.trim(), CONDITIONS[pin.condition] ?? ""].filter((part) => part !== "").join(", ");

type Status = { readonly kind: "ok" | "error"; readonly text: string } | null;

/** The pins she owns and would swap, ready to copy as text or share as pictures. Prices are never shown or shared here. */
export const TradeScreen = ({ pins, view, onView, onOpen, onCopy, onShare }: Props) => {
  const [status, setStatus] = useState<Status>(null);
  const trade = tradePins(pins);

  const run = (action: () => Promise<void>, ok: string, failed: string) =>
    action().then(
      () => setStatus({ kind: "ok", text: ok }),
      () => setStatus({ kind: "error", text: failed }),
    );

  return (
    <div className="screen has-tabs">
      <header className="bar">
        <h1>For trade</h1>
        {trade.length > 0 && (
          <div className="segmented" role="group" aria-label="View">
            {(["list", "grid"] as const).map((value) => (
              <button key={value} type="button" aria-pressed={view === value} onClick={() => onView(value)}>
                {value === "list" ? "List" : "Grid"}
              </button>
            ))}
          </div>
        )}
      </header>

      {trade.length === 0 && (
        <div className="empty">
          <Sparkle className="empty-spark" />
          <p>Mark pins For trade (under More details) and they will show up here, ready to share.</p>
        </div>
      )}

      {trade.length > 0 && (
        <>
          <div className="form-actions">
            <button
              type="button"
              className="primary"
              onClick={() =>
                void run(() => onCopy(tradeText(pins)), "Copied. You can paste it into a message.", "Couldn't copy the list. Try again.")
              }
            >
              Copy as text
            </button>
            <button
              type="button"
              onClick={() => void run(() => onShare(trade), "Ready to share.", "Couldn't make the picture. Try again.")}
            >
              Share as image
            </button>
          </div>
          {status !== null && (
            <p className={status.kind === "error" ? "error" : "intro"} role={status.kind === "error" ? "alert" : "status"}>
              {status.text}
            </p>
          )}
          {view === "grid" ? (
            <PinGrid pins={trade} onOpen={onOpen} />
          ) : (
            <ul className="pin-list">
              {trade.map((pin) => (
                <li key={pin.id}>
                  <button type="button" className="pin-row" onClick={() => onOpen(pin.id)}>
                    <Thumb photo={pin.photo} owned />
                    <span className="pin-main">
                      <strong>{pin.name}</strong>
                      {details(pin) !== "" && <span className="meta">{details(pin)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};
