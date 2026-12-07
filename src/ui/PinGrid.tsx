import type { Pin } from "../domain/pin";
import { Thumb } from "./Thumb";

/** Photos first: a grid of pins, two across, for browsing rather than reading. */
export const PinGrid = ({ pins, onOpen }: { pins: readonly Pin[]; onOpen: (id: string) => void }) => (
  <ul className="pin-grid">
    {pins.map((pin) => (
      <li key={pin.id}>
        <button type="button" className="grid-cell" onClick={() => onOpen(pin.id)}>
          <Thumb photo={pin.photo} owned={pin.isOwned} large />
          <strong>{pin.name}</strong>
          {!pin.isOwned && <small>Want</small>}
        </button>
      </li>
    ))}
  </ul>
);
