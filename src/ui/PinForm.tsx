import { useState, type ReactNode } from "react";
import { facetValues } from "../domain/collection";
import { duplicatePin, newPin, type Condition, type Currency, type EditionType, type Pin } from "../domain/pin";
import { downscalePhoto } from "../storage/photo";
import { addCharacters, fromDraft, toDraft, type Draft, type FieldErrors } from "./draft";
import { EDITION_LABELS } from "./FilterPanel";
import { Thumb } from "./Thumb";

type Props = {
  readonly initial: Pin | null;
  readonly pins: readonly Pin[];
  readonly defaultCurrency: Currency;
  readonly onCurrencyUsed: (currency: Currency) => void;
  readonly onSave: (pin: Pin) => void;
  readonly onDelete?: (id: string) => void;
  readonly onDuplicate?: (copy: Pin) => void;
  readonly onCancel: () => void;
};

const CONDITION_LABELS: Readonly<Record<Condition, string>> = { "": "Not recorded", mint: "Mint", good: "Good", flawed: "Flawed" };
const MAKER_SUGGESTIONS = ["LoungeFly", "PALM"] as const;

const Field = ({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) => (
  <div className="field">
    <label htmlFor={id}>{label}</label>
    {hint !== undefined && <small className="hint">{hint}</small>}
    {children}
    {error !== undefined && (
      <p className="error" role="alert">
        {error}
      </p>
    )}
  </div>
);

const Suggestions = ({ id, values }: { id: string; values: readonly string[] }) => (
  <datalist id={id}>
    {values.map((value) => (
      <option key={value} value={value} />
    ))}
  </datalist>
);

const CurrencySelect = ({ label, value, onChange }: { label: string; value: Currency; onChange: (c: Currency) => void }) => (
  <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Currency)}>
    <option value="CAD">CAD</option>
    <option value="USD">USD</option>
  </select>
);

export const PinForm = ({ initial, pins, defaultCurrency, onCurrencyUsed, onSave, onDelete, onDuplicate, onCancel }: Props) => {
  const [base] = useState<Pin>(() => initial ?? newPin());
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial, defaultCurrency));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [photoMessage, setPhotoMessage] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const submit = () => {
    if (photoBusy) return undefined;
    const result = fromDraft(draft, base, new Date());
    if (!result.ok) return setErrors(result.errors);
    setErrors({});
    const used = result.pin.pricePaid?.currency ?? result.pin.estimatedValue?.currency;
    if (used !== undefined) onCurrencyUsed(used);
    return onSave(result.pin);
  };

  const choosePhoto = async (file: File | undefined) => {
    if (file === undefined) return;
    setPhotoBusy(true);
    setPhotoMessage("Processing photo…");
    try {
      const small = await downscalePhoto(file);
      setPhotoMessage(small === null ? "Couldn't use that photo" : "Photo added");
      if (small !== null) set("photo", small);
    } finally {
      setPhotoBusy(false);
    }
  };

  const addPending = () => setDraft((d) => ({ ...d, characters: addCharacters(d.characters, d.pendingCharacter), pendingCharacter: "" }));

  return (
    <form
      className="screen form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <header className="bar">
        <h1>{initial === null || onDelete === undefined ? "Add pin" : "Edit pin"}</h1>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </header>

      <p className="intro">Only the name is required. Fill in the rest now or come back to it later.</p>

      <div className="photo-row">
        <Thumb photo={draft.photo} owned={draft.isOwned} />
        <div className="field">
          <label htmlFor="photo">Photo</label>
          <input id="photo" type="file" accept="image/*" onChange={(e) => void choosePhoto(e.target.files?.[0])} />
          {photoMessage !== null && <p role="status">{photoMessage}</p>}
          {draft.photo !== null && (
            <button type="button" onClick={() => set("photo", null)}>
              Remove photo
            </button>
          )}
        </div>
      </div>

      <Field id="name" label="Name" error={errors.name}>
        <input id="name" placeholder="e.g. Stitch with ice cream" value={draft.name} onChange={(e) => set("name", e.target.value)} />
      </Field>

      <div className="segmented" role="group" aria-label="Ownership">
        <button type="button" aria-pressed={draft.isOwned} onClick={() => set("isOwned", true)}>
          Own
        </button>
        <button type="button" aria-pressed={!draft.isOwned} onClick={() => set("isOwned", false)}>
          Want
        </button>
      </div>

      <Field id="price-paid" label="Price paid" hint="What you paid. Leave blank if you don't know." error={errors.pricePaid}>
        <div className="money-input">
          <input id="price-paid" inputMode="decimal" value={draft.pricePaid} onChange={(e) => set("pricePaid", e.target.value)} />
          <CurrencySelect label="Price paid currency" value={draft.pricePaidCurrency} onChange={(c) => set("pricePaidCurrency", c)} />
        </div>
      </Field>
      <Field id="estimated-value" label="Estimated value" hint="What you think it could sell for." error={errors.estimatedValue}>
        <div className="money-input">
          <input
            id="estimated-value"
            inputMode="decimal"
            value={draft.estimatedValue}
            onChange={(e) => set("estimatedValue", e.target.value)}
          />
          <CurrencySelect
            label="Estimated value currency"
            value={draft.estimatedValueCurrency}
            onChange={(c) => set("estimatedValueCurrency", c)}
          />
        </div>
      </Field>

      <Field id="source" label="Where you got it">
        <input
          id="source"
          placeholder="e.g. Disneyland, Pin Trader, a trade"
          value={draft.source}
          onChange={(e) => set("source", e.target.value)}
        />
      </Field>
      <Field
        id="category"
        label="Category"
        hint="A group you pick to sort and filter by, like Mystery, Park exclusive or Wishlist. Make up your own. Ones you've used show as suggestions."
      >
        <input
          id="category"
          list="category-options"
          placeholder="e.g. Mystery, Park exclusive"
          value={draft.category}
          onChange={(e) => set("category", e.target.value)}
        />
      </Field>
      <Suggestions id="category-options" values={facetValues(pins, "category")} />
      <Field id="notes" label="Notes">
        <textarea
          id="notes"
          rows={3}
          placeholder="Anything you want to remember about it"
          value={draft.notes}
          onChange={(e) => set("notes", e.target.value)}
        />
      </Field>

      <details className="more">
        <summary>
          <span>More details</span>
          <small>Edition, characters, maker, series, condition, date and more</small>
        </summary>
        <div className="more-grid">
          <Field id="edition" label="Edition">
            <select id="edition" value={draft.editionType} onChange={(e) => set("editionType", e.target.value as EditionType)}>
              {Object.entries(EDITION_LABELS).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
          <Field id="edition-detail" label="Edition detail">
            <input
              id="edition-detail"
              placeholder="LE 500, #123"
              value={draft.editionDetail}
              onChange={(e) => set("editionDetail", e.target.value)}
            />
          </Field>
          <label className="check" htmlFor="for-trade">
            <input id="for-trade" type="checkbox" checked={draft.forTrade} onChange={(e) => set("forTrade", e.target.checked)} />
            <span>For trade</span>
          </label>
          <Field id="date-acquired" label="Date acquired">
            <input id="date-acquired" type="date" value={draft.dateAcquired} onChange={(e) => set("dateAcquired", e.target.value)} />
          </Field>
          <Field id="condition" label="Condition">
            <select id="condition" value={draft.condition} onChange={(e) => set("condition", e.target.value as Condition)}>
              {Object.entries(CONDITION_LABELS).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
          <Field id="series" label="Series">
            <input id="series" list="series-options" value={draft.series} onChange={(e) => set("series", e.target.value)} />
          </Field>
          <Suggestions id="series-options" values={facetValues(pins, "series")} />
          <Field id="release-year" label="Release year" error={errors.releaseYear}>
            <input id="release-year" inputMode="numeric" value={draft.releaseYear} onChange={(e) => set("releaseYear", e.target.value)} />
          </Field>
          <Field id="maker" label="Maker">
            <input id="maker" list="maker-options" value={draft.manufacturer} onChange={(e) => set("manufacturer", e.target.value)} />
          </Field>
          <Suggestions id="maker-options" values={facetValues(pins, "manufacturer", MAKER_SUGGESTIONS)} />
          <Field id="characters" label="Characters">
            <ul className="chips" aria-label="Characters on this pin">
              {draft.characters.map((name) => (
                <li key={name}>
                  {name}
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    onClick={() =>
                      set(
                        "characters",
                        draft.characters.filter((c) => c !== name),
                      )
                    }
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            <input
              id="characters"
              list="character-options"
              placeholder="Type a name, then Enter"
              value={draft.pendingCharacter}
              onChange={(e) => set("pendingCharacter", e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addPending();
                }
              }}
              onBlur={addPending}
            />
          </Field>
          <Suggestions id="character-options" values={facetValues(pins, "characters")} />
        </div>
      </details>

      <div className="form-actions">
        <button type="submit" className="primary" disabled={photoBusy}>
          Save
        </button>
        {onDuplicate !== undefined && initial !== null && (
          <button type="button" onClick={() => onDuplicate(duplicatePin(initial))}>
            Duplicate
          </button>
        )}
        {onDelete !== undefined && initial !== null && (
          <button type="button" className="danger" onClick={() => (confirmingDelete ? onDelete(initial.id) : setConfirmingDelete(true))}>
            {confirmingDelete ? "Tap again to delete" : "Delete"}
          </button>
        )}
      </div>
    </form>
  );
};
