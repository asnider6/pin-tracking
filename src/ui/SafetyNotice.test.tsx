// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SafetyNotice } from "./SafetyNotice";

afterEach(cleanup);

describe("SafetyNotice", () => {
  it("says deleting the app deletes the pins unless there is a backup", () => {
    render(<SafetyNotice onBackup={() => {}} onDismiss={() => {}} />);
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toMatch(/delete this app from your Home Screen, your pins are deleted too/);
    expect(dialog.textContent).toMatch(/backup/i);
  });

  it("has a Back up now button and a Got it button that call their handlers", async () => {
    const onBackup = vi.fn();
    const onDismiss = vi.fn();
    render(<SafetyNotice onBackup={onBackup} onDismiss={onDismiss} />);
    await userEvent.click(screen.getByRole("button", { name: "Back up now" }));
    expect(onBackup).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
