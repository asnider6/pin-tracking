import { facetValues, type Filter } from "../domain/collection";
import type { EditionType, Pin } from "../domain/pin";

export const EDITION_LABELS: Readonly<Record<EditionType, string>> = {
  "": "Not recorded",
  open: "Open edition",
  limited: "Limited edition",
  "limited-release": "Limited release",
  other: "Other",
};

type Props = { readonly pins: readonly Pin[]; readonly filter: Filter; readonly onChange: (filter: Filter) => void };

const Select = ({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: readonly (readonly [string, string])[];
  onChange: (v: string | null) => void;
}) => (
  <label className="field">
    <span>{label}</span>
    <select value={value ?? ""} onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}>
      <option value="">Any</option>
      {options.map(([optionValue, text]) => (
        <option key={optionValue} value={optionValue}>
          {text}
        </option>
      ))}
    </select>
  </label>
);

const same = (values: readonly string[]) => values.map((v) => [v, v] as const);

export const FilterPanel = ({ pins, filter, onChange }: Props) => (
  <details className="filters">
    <summary>Filters</summary>
    <div className="filter-grid">
      <Select
        label="Category"
        value={filter.category}
        options={same(facetValues(pins, "category"))}
        onChange={(category) => onChange({ ...filter, category })}
      />
      <Select
        label="Maker"
        value={filter.manufacturer}
        options={same(facetValues(pins, "manufacturer"))}
        onChange={(manufacturer) => onChange({ ...filter, manufacturer })}
      />
      <Select
        label="Series"
        value={filter.series}
        options={same(facetValues(pins, "series"))}
        onChange={(series) => onChange({ ...filter, series })}
      />
      <Select
        label="Character"
        value={filter.character}
        options={same(facetValues(pins, "characters"))}
        onChange={(character) => onChange({ ...filter, character })}
      />
      <Select
        label="Edition"
        value={filter.editionType}
        options={Object.entries(EDITION_LABELS).filter(([key]) => key !== "")}
        onChange={(editionType) => onChange({ ...filter, editionType: editionType as EditionType | null })}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={filter.forTradeOnly}
          onChange={(event) => onChange({ ...filter, forTradeOnly: event.target.checked })}
        />
        <span>For trade</span>
      </label>
    </div>
  </details>
);
