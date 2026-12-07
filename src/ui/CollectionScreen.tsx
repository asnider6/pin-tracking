import { useMemo, useState } from "react";
import { emptyFilter, filterPins, sortPins, totals, type DisplayContext, type Filter, type Sort, type SortKey } from "../domain/collection";
import { convert } from "../domain/currency";
import { formatMoney } from "../domain/money";
import type { Currency, Money, Pin } from "../domain/pin";
import { FilterPanel } from "./FilterPanel";
import { Sparkle } from "./Sparkle";
import { Thumb } from "./Thumb";

type Props = {
  readonly pins: readonly Pin[];
  readonly display: DisplayContext;
  readonly onDisplayCurrency: (currency: Currency) => void;
  readonly onOpen: (id: string) => void;
  readonly onAdd: () => void;
  readonly onBackup: () => void;
  readonly onCurrency: () => void;
  readonly backupNudge?: string | null;
  readonly onWhatsNew: () => void;
  readonly version: string;
  readonly updateNote?: string | null;
  readonly toast?: string | null;
};

const SORT_LABELS: Readonly<Record<SortKey, string>> = {
  dateAdded: "Date added",
  dateAcquired: "Date acquired",
  name: "Name",
  pricePaid: "Price paid",
  estimatedValue: "Estimated value",
  releaseYear: "Release year",
};

/** A warm one-line summary of the whole collection (not the current filter). */
const collectionLine = (pins: readonly Pin[]): string => {
  if (pins.length === 0) return "Your story starts with the first pin.";
  const owned = pins.filter((p) => p.isOwned).length;
  const wanted = pins.length - owned;
  const collected = `${owned} ${owned === 1 ? "pin" : "pins"} collected`;
  return wanted > 0 ? `${collected}, ${wanted} on your wishlist` : collected;
};

const OWNERSHIP_LABELS = { all: "All", own: "Own", want: "Want" } as const;

const emptyStateMessage = (total: number, shownCount: number): string | null => {
  if (total === 0) return "Add your first pin to start your collection.";
  return shownCount === 0 ? "No pins match those filters." : null;
};

const shown = (money: Money | null, display: DisplayContext): string =>
  money === null ? "–" : formatMoney(convert(money, display.currency, display.rate));

/** The amount as she entered it, shown only when it differs from the display currency. */
const original = (label: string, money: Money | null, display: DisplayContext): string | null =>
  money !== null && money.currency !== display.currency ? `${label} ${formatMoney(money)}` : null;

const PinRow = ({ pin, display, onOpen }: { pin: Pin; display: DisplayContext; onOpen: (id: string) => void }) => {
  const notes = [original("paid", pin.pricePaid, display), original("value", pin.estimatedValue, display)].filter((n) => n !== null);
  return (
    <li>
      <button type="button" className="pin-row" onClick={() => onOpen(pin.id)}>
        <Thumb photo={pin.photo} owned={pin.isOwned} />
        <span className="pin-main">
          <strong>{pin.name}</strong>
          <span className="meta">
            {pin.category !== "" && <span>{pin.category}</span>}
            <span>{pin.isOwned ? "Own" : "Want"}</span>
            {pin.forTrade && <span className="trade">For trade</span>}
          </span>
        </span>
        <span className="pin-money">
          <span>
            {shown(pin.pricePaid, display)} → {shown(pin.estimatedValue, display)}
          </span>
          {notes.map((note) => (
            <small key={note}>{note}</small>
          ))}
        </span>
      </button>
    </li>
  );
};

export const CollectionScreen = ({
  pins,
  display,
  onDisplayCurrency,
  onOpen,
  onAdd,
  onBackup,
  onCurrency,
  backupNudge = null,
  onWhatsNew,
  version,
  updateNote = null,
  toast = null,
}: Props) => {
  const [filter, setFilter] = useState<Filter>(emptyFilter);
  const [sort, setSort] = useState<Sort>({ key: "dateAdded", direction: "desc" });

  const visible = useMemo(() => sortPins(filterPins(pins, filter), sort, display), [pins, filter, sort, display]);
  const sums = useMemo(() => totals(visible, display), [visible, display]);
  const emptyMessage = emptyStateMessage(pins.length, visible.length);

  return (
    <div className="screen">
      <header className="bar hero">
        <div className="hero-title">
          <h1>My Pin Collection</h1>
          <p className="hero-sub">
            <Sparkle />
            {collectionLine(pins)}
          </p>
        </div>
        <div className="bar-actions">
          <button type="button" onClick={onCurrency}>
            CAD/USD rate
          </button>
          <button type="button" onClick={onBackup}>
            Backup
          </button>
        </div>
      </header>

      {updateNote !== null && (
        <button type="button" className="nudge update-note" onClick={onWhatsNew}>
          {updateNote}
        </button>
      )}
      {backupNudge !== null && <p className="nudge">{backupNudge}</p>}

      <div className="controls">
        <input
          type="search"
          placeholder="Search pins"
          aria-label="Search pins"
          value={filter.query}
          onChange={(e) => setFilter({ ...filter, query: e.target.value })}
        />
        <div className="control-row">
          <div className="segmented" role="group" aria-label="Show">
            {(["all", "own", "want"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter.ownership === value}
                onClick={() => setFilter({ ...filter, ownership: value })}
              >
                {OWNERSHIP_LABELS[value]}
              </button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label="Currency">
            {(["CAD", "USD"] as const).map((value) => (
              <button key={value} type="button" aria-pressed={display.currency === value} onClick={() => onDisplayCurrency(value)}>
                {value}
              </button>
            ))}
          </div>
        </div>
        <FilterPanel pins={pins} filter={filter} onChange={setFilter} />
        <div className="sort">
          <label>
            <span>Sort</span>
            <select value={sort.key} onChange={(e) => setSort({ ...sort, key: e.target.value as SortKey })}>
              {Object.entries(SORT_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => setSort({ ...sort, direction: sort.direction === "asc" ? "desc" : "asc" })}>
            {sort.direction === "asc" ? "Ascending" : "Descending"}
          </button>
        </div>
      </div>

      <p className="totals" data-testid="totals">
        <span>
          {sums.count} {sums.count === 1 ? "pin" : "pins"}
        </span>
        <span>
          Spent <strong>{formatMoney(sums.paid)}</strong>
        </span>
        <span>
          Worth <strong>{formatMoney(sums.estimated)}</strong>
        </span>
      </p>

      {emptyMessage !== null && (
        <div className="empty">
          <Sparkle className="empty-spark" />
          <p>{emptyMessage}</p>
          {pins.length === 0 && (
            <p>Tap + Add pin below. Only the name is required, and you can fill in the price, photo and the rest any time.</p>
          )}
        </div>
      )}
      {emptyMessage === null && (
        <ul className="pin-list">
          {visible.map((pin) => (
            <PinRow key={pin.id} pin={pin} display={display} onOpen={onOpen} />
          ))}
        </ul>
      )}

      <footer className="app-footer">
        <span>Version {version}</span>
        <button type="button" onClick={onWhatsNew}>
          What's new
        </button>
      </footer>

      {toast !== null && (
        <p role="status" className="toast">
          <Sparkle />
          {toast}
        </p>
      )}

      <button type="button" className="fab" onClick={onAdd}>
        + Add pin
      </button>
    </div>
  );
};
