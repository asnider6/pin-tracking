type Props = { readonly onBackup: () => void; readonly onDismiss: () => void };

/** A one-time heads-up, shown once if she has pins and has never saved a backup. */
export const SafetyNotice = ({ onBackup, onDismiss }: Props) => (
  <div className="sheet-backdrop">
    <div className="sheet" role="alertdialog" aria-labelledby="safety-title" aria-describedby="safety-detail">
      <h2 id="safety-title">Your pins live on this phone</h2>
      <p id="safety-detail" className="intro">
        If you delete this app from your Home Screen, your pins are deleted too. Save a backup first, and you can always get them back.
      </p>
      <div className="form-actions">
        <button type="button" className="primary" onClick={onBackup}>
          Back up now
        </button>
        <button type="button" onClick={onDismiss}>
          Got it
        </button>
      </div>
    </div>
  </div>
);
