// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SyncState } from "../sync/useSync";
import { OnlineBackup } from "./OnlineBackup";

afterEach(cleanup);

const NOW = new Date("2026-12-08T12:00:00.000Z");

const stateOf = (overrides: Partial<SyncState> = {}): SyncState => ({
  status: "off",
  reason: null,
  message: null,
  lastSyncedAt: null,
  pending: 0,
  skippedPhotos: 0,
  code: null,
  turnOn: vi.fn(async () => {}),
  useCode: vi.fn(async () => "ok" as const),
  syncNow: vi.fn(async () => {}),
  turnOff: vi.fn(async () => {}),
  ...overrides,
});

const setup = (overrides: Partial<SyncState> = {}) => {
  const sync = stateOf(overrides);
  const view = render(<OnlineBackup sync={sync} now={NOW} />);
  return { sync, rerender: (next: Partial<SyncState>) => view.rerender(<OnlineBackup sync={stateOf(next)} now={NOW} />) };
};

const CODE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

describe("OnlineBackup", () => {
  it("explains online backup when it is off, with two ways in", () => {
    setup();
    expect(screen.getByText("Back up your pins online so they're safe if you delete the app or lose your phone.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn on online backup" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "I already have a code" })).toBeTruthy();
  });

  it("shows why it is off when this device was signed out", () => {
    setup({ message: "This device was signed out of online backup. Enter your code to turn it back on." });
    expect(screen.getByText(/signed out of online backup/)).toBeTruthy();
  });

  it("turns on, then shows the new code for her to save, as a password field a password manager can offer to keep", async () => {
    const { sync, rerender } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Turn on online backup" }));
    await userEvent.click(screen.getByRole("button", { name: "Make a new backup" }));
    expect(sync.turnOn).toHaveBeenCalledTimes(1);
    rerender({ status: "syncing", code: CODE });
    const field = await screen.findByLabelText("Your code");
    expect((field as HTMLInputElement).value).toBe(CODE);
    expect(field.getAttribute("autocomplete")).toBe("new-password");
    const username = document.querySelector<HTMLInputElement>('input[autocomplete="username"]');
    // Named after the code's first word, so a second account's code is saved beside the first in Passwords, never over it.
    expect(username?.value).toBe("My Pins (abandon)");
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(
      screen.getByText("Save this code somewhere safe, like Passwords or Notes. You need it to get your pins back on a new phone or iPad."),
    ).toBeTruthy();
  });

  it("asks before making a new backup, pointing to the code she may already have", async () => {
    const { sync } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Turn on online backup" }));
    expect(sync.turnOn).not.toHaveBeenCalled();
    expect(
      screen.getByText("Used online backup before, on this or another phone or iPad? Use your code instead, or your pins won't come back."),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Use my code" }));
    expect(screen.getByLabelText("Your code").getAttribute("autocomplete")).toBe("current-password");
    expect(sync.turnOn).not.toHaveBeenCalled();
  });

  it("says so when it can't be turned on", async () => {
    setup({ message: "You're offline." });
    expect(screen.getByRole("alert").textContent).toBe("You're offline.");
  });

  it("takes a code she already has, as a current-password field", async () => {
    const { sync } = setup();
    await userEvent.click(screen.getByRole("button", { name: "I already have a code" }));
    const field = screen.getByLabelText("Your code");
    expect(field.getAttribute("autocomplete")).toBe("current-password");
    // Left empty so the password manager can fill in whichever saved code is hers.
    expect(document.querySelector<HTMLInputElement>('input[autocomplete="username"]')?.value).toBe("");
    await userEvent.type(field, CODE);
    await userEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(sync.useCode).toHaveBeenCalledWith(CODE);
  });

  it.each([
    ["bad-code", "Check your code: one of the words isn't right."],
    ["unknown-code", "No backup uses that code."],
    ["offline", "Couldn't reach online backup. Check your connection and try again."],
  ] as const)("explains a %s result in plain words", async (result, text) => {
    setup({ useCode: vi.fn(async () => result) });
    await userEvent.click(screen.getByRole("button", { name: "I already have a code" }));
    await userEvent.type(screen.getByLabelText("Your code"), "one two three");
    await userEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect((await screen.findByRole("alert")).textContent).toBe(text);
  });

  it.each([
    ["just now", { lastSyncedAt: "2026-12-08T11:59:40.000Z" }, "Backed up just now"],
    ["minutes ago", { lastSyncedAt: "2026-12-08T11:55:00.000Z" }, "Backed up 5 minutes ago"],
    ["one hour ago", { lastSyncedAt: "2026-12-08T11:00:00.000Z" }, "Backed up 1 hour ago"],
    ["days ago", { lastSyncedAt: "2026-12-06T12:00:00.000Z" }, "Backed up 2 days ago"],
    ["changes waiting", { lastSyncedAt: "2026-12-08T11:55:00.000Z", pending: 3 }, "Not backed up yet (3 changes)"],
    ["one change waiting", { lastSyncedAt: null, pending: 1 }, "Not backed up yet (1 change)"],
    ["working", { status: "syncing" as const }, "Backing up…"],
  ])("shows the status when on: %s", (_name, overrides, text) => {
    setup({ status: "ok", ...overrides });
    expect(screen.getByRole("status").textContent).toContain(text);
  });

  it("mentions photos that stayed on this device", () => {
    setup({ status: "ok", lastSyncedAt: "2026-12-08T11:59:40.000Z", skippedPhotos: 2 });
    expect(screen.getByRole("status").textContent).toContain("2 photos couldn't be saved online yet");
  });

  it("shows the failure message, with what isn't backed up", () => {
    setup({ status: "failed", message: "You're offline.", pending: 2 });
    expect(screen.getByRole("alert").textContent).toContain("You're offline.");
    expect(screen.getByRole("alert").textContent).toContain("Not backed up yet (2 changes)");
  });

  it("backs up now, and shows the code on request", async () => {
    const { sync } = setup({ status: "ok", code: CODE, lastSyncedAt: "2026-12-08T11:59:40.000Z" });
    await userEvent.click(screen.getByRole("button", { name: "Back up now" }));
    expect(sync.syncNow).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Your code")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show my code" }));
    expect((screen.getByLabelText("Your code") as HTMLInputElement).value).toBe(CODE);
  });

  it("asks before turning off, and says her pins stay", async () => {
    const { sync } = setup({ status: "ok", lastSyncedAt: "2026-12-08T11:59:40.000Z" });
    await userEvent.click(screen.getByRole("button", { name: "Turn off on this device" }));
    expect(sync.turnOff).not.toHaveBeenCalled();
    expect(screen.getByText("Your pins stay on this device and in your online backup.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(sync.turnOff).toHaveBeenCalledTimes(1);
  });

  it("lets her change her mind about turning off", async () => {
    const { sync } = setup({ status: "ok", lastSyncedAt: "2026-12-08T11:59:40.000Z" });
    await userEvent.click(screen.getByRole("button", { name: "Turn off on this device" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(sync.turnOff).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Turn off on this device" })).toBeTruthy();
  });
});
