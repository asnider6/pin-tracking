import { useState } from "react";
import { buildBundle, parseBundle } from "../domain/bundle";
import { mergeImport, type ImportSummary } from "../domain/merge";
import type { Pin } from "../domain/pin";
import type { SyncState } from "../sync/useSync";
import { OnlineBackup } from "./OnlineBackup";
import { saveFile as defaultSaveFile } from "./saveFile";

type Props = {
  readonly pins: readonly Pin[];
  readonly lastExportedAt: string | null;
  readonly onImport: (merged: readonly Pin[]) => Promise<void>;
  readonly onExported: (at: string) => Promise<void>;
  readonly onBack: () => void;
  readonly deletedCount: number;
  readonly onRecentlyDeleted: () => void;
  readonly sync: SyncState;
  readonly saveFile?: (blob: Blob, filename: string) => Promise<boolean>;
};

type Preview = {
  readonly merged: readonly Pin[];
  readonly summary: ImportSummary;
  readonly errors: readonly string[];
  readonly canApply: boolean;
};

const pad = (n: number): string => String(n).padStart(2, "0");
const localDate = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const summaryText = (s: ImportSummary): string => `${s.added} added, ${s.updated} updated, ${s.unchanged} unchanged`;

export const BackupScreen = ({
  pins,
  lastExportedAt,
  onImport,
  onExported,
  onBack,
  deletedCount,
  onRecentlyDeleted,
  sync,
  saveFile = defaultSaveFile,
}: Props) => {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const exportBackup = async () => {
    setDone(null);
    setFailure(null);
    try {
      const now = new Date();
      const bytes = await buildBundle(pins);
      const saved = await saveFile(new Blob([new Uint8Array(bytes)], { type: "application/zip" }), `pin-ledger-${localDate(now)}.zip`);
      if (!saved) return setDone("Backup wasn't saved. Try again.");
      await onExported(now.toISOString());
      return setDone("Backup saved.");
    } catch {
      return setFailure("Couldn't make the backup. Try again.");
    }
  };

  const choose = async (file: File | undefined) => {
    if (file === undefined) return;
    setDone(null);
    const parsed = await parseBundle(new Uint8Array(await file.arrayBuffer()));
    const { pins: merged, summary } = mergeImport(pins, parsed.pins);
    setPreview({ merged, summary, errors: parsed.errors, canApply: parsed.pins.length > 0 });
  };

  const apply = async () => {
    if (preview === null) return;
    try {
      await onImport(preview.merged);
      setFailure(null);
      setPreview(null);
      setDone("Import applied.");
    } catch {
      setFailure("Couldn't save the imported pins. Try again.");
    }
  };

  return (
    <div className="screen form">
      <header className="bar">
        <h1>Backup</h1>
        <button type="button" onClick={onBack}>
          Done
        </button>
      </header>

      <OnlineBackup sync={sync} />

      <section className="panel" aria-labelledby="where-title">
        <h2 id="where-title">Where your pins live</h2>
        <p>
          {sync.status === "off"
            ? "Your pins are stored only on this device. Deleting the app deletes them, and they won't move to a new phone on their own. A backup file is how you get them back, so save one before you delete the app or change phones."
            : "Your pins are on this device and also saved in your online backup, so you can get them back on a new phone or iPad with your code. A backup file is one more copy you keep yourself."}
        </p>
        <button type="button" onClick={onRecentlyDeleted}>
          Recently deleted ({deletedCount})
        </button>
      </section>

      <section className="panel">
        <h2>Save a backup</h2>
        <p>
          One file with every pin and photo. Keep it in Files, iCloud Drive or email it to yourself. It also holds a spreadsheet you can
          open in Excel or Numbers.
        </p>
        <p>{lastExportedAt === null ? "You haven't backed up yet." : `Last backup: ${new Date(lastExportedAt).toLocaleString()}`}</p>
        <button type="button" className="primary" onClick={() => void exportBackup()}>
          Export backup
        </button>
      </section>

      <section className="panel">
        <h2>Load a backup</h2>
        <p>Add pins from a backup file. Nothing is deleted, and newer changes on this device stay.</p>
        <div className="field">
          <label htmlFor="backup-file">Choose a backup file</label>
          <input
            id="backup-file"
            type="file"
            accept=".zip,.csv,text/csv,application/zip"
            onChange={(e) => void choose(e.target.files?.[0])}
          />
        </div>
        {preview !== null && (
          <div className="preview">
            {preview.canApply ? <p>{summaryText(preview.summary)}</p> : null}
            {!preview.canApply && (
              <p className="error" role="alert">
                {preview.errors.length === 0 ? "That file has no pins in it." : "Nothing could be imported from that file."}
              </p>
            )}
            {preview.errors.length > 0 && (
              <ul className="problems">
                {preview.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            )}
            {preview.canApply && (
              <button type="button" className="primary" onClick={() => void apply()}>
                Apply import
              </button>
            )}
          </div>
        )}
        {done !== null && <p role="status">{done}</p>}
        {failure !== null && (
          <p className="error" role="alert">
            {failure}
          </p>
        )}
      </section>
    </div>
  );
};
