import { useState } from "react";
import { fetchRate, isValidRate, type Rate } from "../domain/currency";

type Props = {
  readonly rate: Rate;
  readonly onSaveRate: (rate: Rate) => Promise<void>;
  readonly onBack: () => void;
  readonly fetchRateFn?: () => Promise<Rate | null>;
};

const describeSource = (asOf: string): string => (asOf === "" ? "Entered by hand" : `Rate from ${asOf}`);

export const CurrencyScreen = ({ rate, onSaveRate, onBack, fetchRateFn = () => fetchRate() }: Props) => {
  const [current, setCurrent] = useState<Rate>(rate);
  const [text, setText] = useState(String(rate.cadPerUsd));
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const save = async () => {
    const value = text.trim() === "" ? Number.NaN : Number(text);
    if (!isValidRate(value)) return setError("Enter a number above 0, like 1.37.");
    const next = { cadPerUsd: value, asOf: "" };
    setError(null);
    setMessage(null);
    setCurrent(next);
    return onSaveRate(next);
  };

  const refresh = async () => {
    const fresh = await fetchRateFn();
    if (fresh === null) return setMessage("Couldn't refresh, using saved rate");
    setError(null);
    setMessage("Rate updated");
    setCurrent(fresh);
    setText(String(fresh.cadPerUsd));
    return onSaveRate(fresh);
  };

  return (
    <form
      className="screen form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <header className="bar">
        <h1>Exchange rate</h1>
        <button type="button" onClick={onBack}>
          Done
        </button>
      </header>
      <p>
        Prices in the other currency are converted with this rate when you switch between CAD and USD. Your entered amounts are never
        changed.
      </p>
      <div className="field">
        <label htmlFor="rate">Canadian dollars per US dollar</label>
        <input id="rate" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
        {error !== null && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <p>
        1 USD = {current.cadPerUsd} CAD. {describeSource(current.asOf)}.
      </p>
      {message !== null && <p role="status">{message}</p>}
      <div className="form-actions">
        <button type="submit" className="primary">
          Save rate
        </button>
        <button type="button" onClick={() => void refresh()}>
          Refresh
        </button>
      </div>
    </form>
  );
};
