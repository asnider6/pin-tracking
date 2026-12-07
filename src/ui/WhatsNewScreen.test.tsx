// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WhatsNewScreen } from "./WhatsNewScreen";

afterEach(cleanup);

const entries = [
  { version: "1.1.0", date: "2026-12-06", changes: ["Clearer form", "Photos save reliably"] },
  { version: "1.0.0", date: "2026-12-01", changes: ["First release"] },
];

describe("WhatsNewScreen", () => {
  it("shows each version with its date and what changed, newest first", () => {
    render(<WhatsNewScreen entries={entries} currentVersion="1.1.0" onBack={() => {}} />);
    expect(screen.getByText("Photos save reliably")).toBeTruthy();
    expect(screen.getByText("First release")).toBeTruthy();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent ?? "");
    expect(headings[0]).toMatch(/1\.1\.0/);
    expect(headings[1]).toMatch(/1\.0\.0/);
  });

  it("says which version she is on", () => {
    render(<WhatsNewScreen entries={entries} currentVersion="1.1.0" onBack={() => {}} />);
    expect(screen.getByText(/You have version 1\.1\.0/)).toBeTruthy();
  });

  it("goes back", async () => {
    const onBack = vi.fn();
    render(<WhatsNewScreen entries={entries} currentVersion="1.1.0" onBack={onBack} />);
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalled();
  });
});
