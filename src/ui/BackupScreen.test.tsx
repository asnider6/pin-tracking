// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { strToU8, unzipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildBundle } from "../domain/bundle";
import { newPin, type Pin } from "../domain/pin";
import type { SyncState } from "../sync/useSync";
import { BackupScreen } from "./BackupScreen";

const offSync: SyncState = {
  status: "off",
  reason: null,
  message: null,
  lastSyncedAt: null,
  pending: 0,
  skippedPhotos: 0,
  code: null,
  turnOn: async () => {},
  useCode: async () => "ok",
  syncNow: async () => {},
  turnOff: async () => {},
};

afterEach(cleanup);

const mine = newPin({ name: "Mine" });
const theirs = newPin({ name: "Theirs" });

const setup = (
  pins: readonly Pin[] = [mine],
  lastExportedAt: string | null = null,
  overrides: {
    saveFile?: (b: Blob, f: string) => Promise<boolean>;
    onImport?: (m: readonly Pin[]) => Promise<void>;
    sync?: SyncState;
  } = {},
) => {
  const saveFile = vi.fn<(blob: Blob, filename: string) => Promise<boolean>>(async () => true);
  const onExported = vi.fn<(at: string) => Promise<void>>(async () => {});
  const onImport = vi.fn<(merged: readonly Pin[]) => Promise<void>>(overrides.onImport ?? (async () => {}));
  render(
    <BackupScreen
      pins={pins}
      lastExportedAt={lastExportedAt}
      onImport={onImport}
      onExported={onExported}
      onBack={() => {}}
      deletedCount={0}
      onRecentlyDeleted={() => {}}
      saveFile={overrides.saveFile ?? saveFile}
      sync={overrides.sync ?? offSync}
    />,
  );
  return { saveFile, onExported, onImport };
};
const chooseFile = (file: File) => userEvent.upload(screen.getByLabelText("Choose a backup file"), file);

describe("BackupScreen", () => {
  it("always explains where her pins live and how to keep them", () => {
    setup();
    const section = screen.getByRole("region", { name: "Where your pins live" });
    expect(section.textContent).toMatch(/only on this device/);
    expect(section.textContent).toMatch(/deleting the app deletes them/i);
    expect(section.textContent).toMatch(/backup file/);
    expect(section.textContent).toMatch(/won't move to a new phone on their own/);
    expect(section.textContent).not.toMatch(/changing phones/);
  });

  it("puts online backup first, above where her pins live", () => {
    setup();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings.slice(0, 2)).toEqual(["Online backup", "Where your pins live"]);
  });

  it("says her pins are also online when online backup is on", () => {
    setup([mine], null, { sync: { ...offSync, status: "ok", lastSyncedAt: "2026-12-08T11:59:40.000Z" } });
    const section = screen.getByRole("region", { name: "Where your pins live" });
    expect(section.textContent).toMatch(/also saved in your online backup/);
    expect(section.textContent).not.toMatch(/only on this device/);
  });

  it("exports a dated zip and records the export", async () => {
    const { saveFile, onExported } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Export backup" }));
    await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
    const [blob, filename] = saveFile.mock.calls[0]!;
    expect(filename).toMatch(/^pin-ledger-\d{4}-\d{2}-\d{2}\.zip$/);
    expect(Object.keys(unzipSync(new Uint8Array(await blob.arrayBuffer())))).toContain("pins.csv");
    expect(onExported).toHaveBeenCalledTimes(1);
  });

  it("shows when the last export was, or that there hasn't been one", () => {
    setup([mine], null);
    expect(screen.getByText(/haven't backed up yet/i)).toBeTruthy();
    cleanup();
    setup([mine], "2026-12-01T10:00:00.000Z");
    expect(screen.getByText(/Last backup/)).toBeTruthy();
  });

  it("previews an import and only applies it after she taps Apply", async () => {
    const bytes = await buildBundle([theirs]);
    const { onImport } = setup();
    await chooseFile(new File([new Uint8Array(bytes)], "backup.zip", { type: "application/zip" }));
    expect(await screen.findByText("1 added, 0 updated, 0 unchanged")).toBeTruthy();
    expect(onImport).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Apply import" }));
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(onImport.mock.calls[0]![0].map((p) => p.name).toSorted()).toEqual(["Mine", "Theirs"]);
  });

  it("shows row problems from the file alongside the preview", async () => {
    setup();
    await chooseFile(new File([strToU8("name,price_paid\nGood,5\nBad,abc\n")], "pins.csv", { type: "text/csv" }));
    expect(await screen.findByText("1 added, 0 updated, 0 unchanged")).toBeTruthy();
    expect(screen.getByText(/Skipped row 3/)).toBeTruthy();
  });

  it("explains a file that isn't a backup and offers no Apply", async () => {
    const { onImport } = setup();
    await chooseFile(new File([strToU8("hello there, this is not a pin file")], "notes.csv", { type: "text/csv" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Apply import" })).toBeNull();
    expect(onImport).not.toHaveBeenCalled();
  });

  it("does not record an export when the file wasn't saved", async () => {
    const { onExported } = setup([mine], null, { saveFile: async () => false });
    await userEvent.click(screen.getByRole("button", { name: "Export backup" }));
    expect(await screen.findByText("Backup wasn't saved. Try again.")).toBeTruthy();
    expect(onExported).not.toHaveBeenCalled();
  });

  it("tells her when making the backup fails", async () => {
    const { onExported } = setup([mine], null, {
      saveFile: async () => {
        throw new Error("boom");
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "Export backup" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't make the backup/);
    expect(onExported).not.toHaveBeenCalled();
  });

  it("tells her when the import couldn't be saved and keeps the preview so she can retry", async () => {
    const bytes = await buildBundle([theirs]);
    setup([mine], null, {
      onImport: async () => {
        throw new Error("quota");
      },
    });
    await chooseFile(new File([new Uint8Array(bytes)], "backup.zip", { type: "application/zip" }));
    await userEvent.click(await screen.findByRole("button", { name: "Apply import" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't save the imported pins/);
    expect(screen.getByRole("button", { name: "Apply import" })).toBeTruthy();
  });
});
