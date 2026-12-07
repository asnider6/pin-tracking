import { useState, type ReactNode } from "react";
import { facetValues } from "../domain/collection";
import { duplicatePin, hasDetails, newPin, type Condition, type Currency, type EditionType, type Pin } from "../domain/pin";
import { downscalePhoto } from "../storage/photo";
import { findDuplicates } from "../domain/duplicates";
import { lookupLinks, seriesDefaults } from "../domain/sets";
import { addCharacters, fromDraft, toDraft, type Draft, type FieldErrors } from "./draft";
import { DeleteDialog } from "./DeleteDialog";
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
  /** Turn on the "you already have this" note. Only for adding a brand-new pin, never for edits or deliberate duplicates. */
  readonly checkDuplicates?: boolean;
  readonly onOpenPin?: (id: string) => void;
  readonly onMarkGotIt?: (pin: Pin) => void;
  /** Makes and shares a picture of the pin. Only offered for pins that already exist. */
  readonly onShare?: (pin: Pin) => Promise<void>;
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

export const PinForm = ({
  initial,
  pins,
  defaultCurrency,
  onCurrencyUsed,
  onSave,
  onDelete,
  onDuplicate,
  onCancel,
  checkDuplicates = false,
  onOpenPin,
  onMarkGotIt,
  onShare,
}: Props) => {
  const [base] = useState<Pin>(() => initial ?? newPin());
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial, defaultCurrency));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [photoMessage, setPhotoMessage] = useState<string | null>(null);
  const [askingDelete, setAskingDelete] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(() => hasDetails(initial));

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

  /** Shares the pin as she sees it now, even before saving. If the form has a mistake in it, shares the saved version. */
  const share = () => {
    if (onShare === undefined || initial === null) return undefined;
    const result = fromDraft(draft, base, new Date());
    setShareError(null);
    return onShare(result.ok ? result.pin : initial).catch(() => setShareError("Couldn't share that pin. Try again."));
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

  const filling = seriesDefaults(
    pins.filter((pin) => pin.id !== base.id),
    draft.series,
  );
  const canFill =
    filling !== null &&
    ((draft.setSize.trim() === "" && filling.setSize !== null) ||
      (draft.manufacturer.trim() === "" && filling.manufacturer !== "") ||
      (draft.releaseYear.trim() === "" && filling.releaseYear !== null));
  const fillFromSet = () =>
    filling === null
      ? undefined
      : setDraft((d) => ({
          ...d,
          setSize: d.setSize.trim() === "" && filling.setSize !== null ? String(filling.setSize) : d.setSize,
          manufacturer: d.manufacturer.trim() === "" ? filling.manufacturer : d.manufacturer,
          releaseYear: d.releaseYear.trim() === "" && filling.releaseYear !== null ? String(filling.releaseYear) : d.releaseYear,
        }));

  const duplicates = checkDuplicates ? findDuplicates(pins, draft.name, base.id) : [];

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
          <small className="hint">One picture of the pin. Take one now or choose one from your photos.</small>
          <input id="photo" type="file" accept="image/*" onChange={(e) => void choosePhoto(e.target.files?.[0])} />
          {photoMessage !== null && <p role="status">{photoMessage}</p>}
          {draft.photo !== null && (
            <button type="button" onClick={() => set("photo", null)}>
              Remove photo
            </button>
          )}
        </div>
      </div>

      <Field id="name" label="Name" hint="Any name you will recognize, like the character and the design." error={errors.name}>
        <input id="name" placeholder="e.g. Stitch with ice cream" value={draft.name} onChange={(e) => set("name", e.target.value)} />
      </Field>

      {duplicates.length > 0 && (
        <div className="dupe-note" role="status">
          <strong>{duplicates.some((pin) => pin.isOwned) ? "You already have this one" : "This is on your wishlist"}</strong>
          <ul>
            {duplicates.map((pin) => (
              <li key={pin.id}>
                <button type="button" onClick={() => onOpenPin?.(pin.id)}>
                  {pin.name}
                </button>
                <small>{pin.isOwned ? "Own" : "Want"}</small>
                {!pin.isOwned && onMarkGotIt !== undefined && (
                  <button type="button" className="primary" onClick={() => onMarkGotIt(pin)}>
                    Mark as got it
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {draft.name.trim() !== "" && (
        <div className="lookup-row">
          <small className="hint">Look it up online to check its set, year or what it sells for:</small>
          <div className="lookups">
            {lookupLinks(draft.name).map((link) => (
              <a key={link.label} className="lookup" href={link.href} target="_blank" rel="noopener noreferrer">
                {link.label}
              </a>
            ))}
          </div>
        </div>
      )}

      <small className="hint">Own means it's in your collection. Want means it's on your wishlist.</small>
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

      <Field id="source" label="Where you got it" hint="The park, store, website or person it came from.">
        <input
          id="source"
          placeholder="e.g. Disneyland, Pin Trader, a trade"
          value={draft.source}
          onChange={(e) => set("source", e.target.value)}
        />
      </Field>
      <Field id="notes" label="Notes" hint="Anything else worth remembering, like the story behind it or who you traded with.">
        <textarea
          id="notes"
          rows={3}
          placeholder="Anything you want to remember about it"
          value={draft.notes}
          onChange={(e) => set("notes", e.target.value)}
        />
      </Field>

      <details className="more" open={detailsOpen} onToggle={(e) => setDetailsOpen(e.currentTarget.open)}>
        <summary>
          <span>More details</span>
          <small>Edition, characters, maker, series, condition, date and more</small>
        </summary>
        <div className="more-grid">
          <Field
            id="edition"
            label="Edition"
            hint="Open is sold normally. Limited Edition has a set number made. Limited Release is only sold for a short time."
          >
            <select id="edition" value={draft.editionType} onChange={(e) => set("editionType", e.target.value as EditionType)}>
              {Object.entries(EDITION_LABELS).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
          <Field id="edition-detail" label="Edition detail" hint="The numbers printed on the pin or its card, like LE 500 or #123.">
            <input
              id="edition-detail"
              placeholder="LE 500, #123"
              value={draft.editionDetail}
              onChange={(e) => set("editionDetail", e.target.value)}
            />
          </Field>
          <div className="field">
            <label className="check" htmlFor="for-trade">
              <input id="for-trade" type="checkbox" checked={draft.forTrade} onChange={(e) => set("forTrade", e.target.checked)} />
              <span>For trade</span>
            </label>
            <small className="hint">Tick this if you would be happy to trade this one.</small>
          </div>
          <Field id="date-acquired" label="Date acquired" hint="The day you got it, if you know.">
            <input id="date-acquired" type="date" value={draft.dateAcquired} onChange={(e) => set("dateAcquired", e.target.value)} />
          </Field>
          <Field id="condition" label="Condition" hint="Mint is perfect. Good has light wear. Flawed has a visible defect.">
            <select id="condition" value={draft.condition} onChange={(e) => set("condition", e.target.value as Condition)}>
              {Object.entries(CONDITION_LABELS).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
          <Field id="series" label="Series" hint="The set it belongs to, like a lanyard set or a yearly collection.">
            <input id="series" list="series-options" value={draft.series} onChange={(e) => set("series", e.target.value)} />
          </Field>
          <Suggestions id="series-options" values={facetValues(pins, "series")} />
          {canFill && (
            <button type="button" className="fill-set" onClick={fillFromSet}>
              Fill in from your other {draft.series.trim()} pins
            </button>
          )}
          <Field
            id="set-size"
            label="Set size"
            hint="How many pins are in the set, like 5. Disney usually prints this on the box."
            error={errors.setSize}
          >
            <input
              id="set-size"
              inputMode="numeric"
              placeholder="e.g. 5"
              value={draft.setSize}
              onChange={(e) => set("setSize", e.target.value)}
            />
          </Field>
          <Field id="release-year" label="Release year" hint="The year it came out, like 2024." error={errors.releaseYear}>
            <input id="release-year" inputMode="numeric" value={draft.releaseYear} onChange={(e) => set("releaseYear", e.target.value)} />
          </Field>
          <Field id="maker" label="Maker" hint="The brand that made it, like LoungeFly or PALM.">
            <input id="maker" list="maker-options" value={draft.manufacturer} onChange={(e) => set("manufacturer", e.target.value)} />
          </Field>
          <Suggestions id="maker-options" values={facetValues(pins, "manufacturer", MAKER_SUGGESTIONS)} />
          <Field id="characters" label="Characters" hint="Who is on the pin. Add as many as you like to find them later.">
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
        {onShare !== undefined && initial !== null && (
          <button type="button" onClick={() => void share()}>
            Share
          </button>
        )}
        {onDelete !== undefined && initial !== null && (
          <button type="button" className="danger" onClick={() => setAskingDelete(true)}>
            Delete
          </button>
        )}
      </div>
      {shareError !== null && (
        <p className="error" role="alert">
          {shareError}
        </p>
      )}
      {askingDelete && onDelete !== undefined && initial !== null && (
        <DeleteDialog pinName={initial.name} onConfirm={() => onDelete(initial.id)} onCancel={() => setAskingDelete(false)} />
      )}
    </form>
  );
};
