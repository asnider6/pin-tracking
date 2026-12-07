import { useState } from "react";
import { parseMoney } from "../domain/money";
import type { Currency, Money, Pin } from "../domain/pin";

export type GotItDetails = { readonly pricePaid: Money | null; readonly source: string; readonly dateAcquired: string };

type Props = {
  readonly pin: Pin;
  readonly defaultCurrency: Currency;
  /** Places she has already used, offered as suggestions. */
  readonly sources: readonly string[];
  /** Today's date as yyyy-mm-dd, so the date starts filled in. */
  readonly today: string;
  readonly onSave: (details: GotItDetails) => void;
  readonly onCancel: () => void;
};

const decimal = (cents: number): string => (cents / 100).toFixed(2);

/** A small sheet that asks the three things worth recording the moment she gets a wanted pin. All are optional. */
export const GotItSheet = ({ pin, defaultCurrency, sources, today, onSave, onCancel }: Props) => {
  const [price, setPrice] = useState(pin.pricePaid === null ? "" : decimal(pin.pricePaid.cents));
  const [currency, setCurrency] = useState<Currency>(pin.pricePaid?.currency ?? defaultCurrency);
  const [source, setSource] = useState(pin.source);
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const parsed = parseMoney(price, currency);
    if (!parsed.ok) return setError("Enter an amount like 12.50.");
    setError(null);
    return onSave({ pricePaid: parsed.value, source: source.trim(), dateAcquired: date });
  };

  return (
    <div className="sheet-backdrop">
      <form
        className="sheet form"
        role="dialog"
        aria-label={`Got it! ${pin.name}`}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <h2>Got it!</h2>
        <p className="intro">{pin.name} is joining your collection. Fill in what you know, or skip it.</p>
        <div className="field">
          <label htmlFor="got-price">Price paid</label>
          <div className="money-input">
            <input id="got-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
            <select aria-label="Price paid currency" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
              <option value="CAD">CAD</option>
              <option value="USD">USD</option>
            </select>
          </div>
          {error !== null && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor="got-source">Where you got it</label>
          <input id="got-source" list="got-sources" value={source} onChange={(e) => setSource(e.target.value)} />
          <datalist id="got-sources">
            {sources.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>
        <div className="field">
          <label htmlFor="got-date">Date acquired</label>
          <input id="got-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="form-actions">
          <button type="submit" className="primary">
            Save
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};
