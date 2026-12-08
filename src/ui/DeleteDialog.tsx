import { DELETED_KEEP_DAYS } from "../domain/deleted";
import { UNDO_MS } from "./undo";

type Props = { readonly pinName: string; readonly onConfirm: () => void; readonly onCancel: () => void };

/** Asks about one specific pin before it is deleted, and says what happens afterwards. */
export const DeleteDialog = ({ pinName, onConfirm, onCancel }: Props) => (
  <div className="sheet-backdrop">
    <div className="sheet" role="alertdialog" aria-labelledby="delete-title" aria-describedby="delete-detail">
      <h2 id="delete-title">{pinName.trim() === "" ? "Delete this pin?" : `Delete “${pinName.trim()}”?`}</h2>
      <p id="delete-detail" className="intro">
        You can undo this for {UNDO_MS / 1000} seconds, or put it back from Recently deleted for {DELETED_KEEP_DAYS} days.
      </p>
      <div className="form-actions">
        <button type="button" className="danger" onClick={onConfirm}>
          Delete
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  </div>
);
