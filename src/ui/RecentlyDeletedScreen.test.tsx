// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newPin } from "../domain/pin";
import { RecentlyDeletedScreen } from "./RecentlyDeletedScreen";

afterEach(cleanup);

const now = new Date("2026-12-10T00:00:00Z");
const older = { pin: newPin({ name: "Older" }), deletedAt: "2026-12-01T00:00:00.000Z" };
const newer = { pin: newPin({ name: "Newer" }), deletedAt: "2026-12-09T00:00:00.000Z" };

describe("RecentlyDeletedScreen", () => {
  it("lists the newest deletion first with days left", () => {
    render(<RecentlyDeletedScreen deleted={[older, newer]} now={now} onPutBack={() => {}} onBack={() => {}} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("strong")?.textContent)).toEqual(["Newer", "Older"]);
    expect(rows[0]?.textContent).toContain("29 days left");
    expect(rows[1]?.textContent).toContain("21 days left");
  });

  it("says 1 day left in the singular", () => {
    const last = { pin: newPin({ name: "Last" }), deletedAt: "2026-11-10T12:00:00.000Z" };
    render(<RecentlyDeletedScreen deleted={[last]} now={now} onPutBack={() => {}} onBack={() => {}} />);
    expect(screen.getByText("1 day left")).toBeTruthy();
  });

  it("puts a pin back", async () => {
    const onPutBack = vi.fn();
    render(<RecentlyDeletedScreen deleted={[older, newer]} now={now} onPutBack={onPutBack} onBack={() => {}} />);
    await userEvent.click(within(screen.getAllByRole("listitem")[1] as HTMLElement).getByRole("button", { name: "Put back" }));
    expect(onPutBack).toHaveBeenCalledWith(older.pin);
  });

  it("says when nothing was deleted", () => {
    render(<RecentlyDeletedScreen deleted={[]} now={now} onPutBack={() => {}} onBack={() => {}} />);
    expect(screen.getByText("Nothing deleted in the last 30 days.")).toBeTruthy();
  });

  it("goes back", async () => {
    const onBack = vi.fn();
    render(<RecentlyDeletedScreen deleted={[]} now={now} onPutBack={() => {}} onBack={onBack} />);
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalled();
  });
});
