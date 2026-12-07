// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newPin, type Pin } from "../domain/pin";
import { SetsScreen } from "./SetsScreen";

afterEach(cleanup);

const mansion = (name: string, extra: Partial<Pin> = {}) => newPin({ name, series: "Haunted Mansion", ...extra });
const pins = [
  mansion("Ghost host", { setSize: 5 }),
  mansion("Madame Leota"),
  mansion("Hitchhiking ghost", { isOwned: false }),
  newPin({ name: "Loose Stitch", series: "Stitch Crashes" }),
  newPin({ name: "No set at all" }),
];

const setup = (list: readonly Pin[] = pins, onOpen: (id: string) => void = () => {}) => render(<SetsScreen pins={list} onOpen={onOpen} />);

describe("SetsScreen", () => {
  it("shows how many of a set she owns, with a progress bar", () => {
    setup();
    expect(screen.getByText("2 of 5 owned")).toBeTruthy();
    const bar = screen.getByRole("progressbar", { name: "Haunted Mansion" });
    expect(bar.getAttribute("aria-valuenow")).toBe("2");
    expect(bar.getAttribute("aria-valuemax")).toBe("5");
  });

  it("shows an empty slot for each pin still to find", () => {
    setup();
    expect(document.querySelectorAll(".set-card .slot.todo")).toHaveLength(3);
  });

  it("caps the slots and says how many more there are", () => {
    setup([mansion("A", { setSize: 20 })]);
    expect(document.querySelectorAll(".slots .thumb, .slots .slot")).toHaveLength(12);
    expect(screen.getByText("+8 more")).toBeTruthy();
  });

  it("lists sets with no size under their own heading", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Sets without a size" })).toBeTruthy();
    expect(screen.getByText("1 owned")).toBeTruthy();
  });

  it("does not show a pin that has no series", () => {
    setup();
    expect(screen.queryByText("No set at all")).toBeNull();
  });

  it("shows owned beyond the size as it is, without complaining", () => {
    setup([mansion("A", { setSize: 1 }), mansion("B")]);
    expect(screen.getByText("2 of 1 owned")).toBeTruthy();
    expect(screen.getByText("Complete")).toBeTruthy();
  });

  it("invites her to use series when there are no sets yet", () => {
    setup([newPin({ name: "Plain" })]);
    expect(screen.getByText(/Give a pin a series/)).toBeTruthy();
  });

  it("opens a set to show all its pins, owned and wanted, and opens a pin from there", async () => {
    const onOpen = vi.fn();
    setup(pins, onOpen);
    await userEvent.click(screen.getByRole("button", { name: /Haunted Mansion/ }));
    expect(screen.getByRole("heading", { name: "Haunted Mansion" })).toBeTruthy();
    const wanted = screen.getByText("Hitchhiking ghost").closest("li") as HTMLElement;
    expect(within(wanted).getByText("Want")).toBeTruthy();
    await userEvent.click(screen.getByText("Madame Leota"));
    expect(onOpen).toHaveBeenCalledWith(pins[1]!.id);
    await userEvent.click(screen.getByRole("button", { name: "Back to sets" }));
    expect(screen.getByRole("heading", { name: "Sets" })).toBeTruthy();
  });

  it("follows the pins she gives it", () => {
    const { rerender } = setup();
    expect(screen.getByText("2 of 5 owned")).toBeTruthy();
    rerender(<SetsScreen pins={[...pins, mansion("Another")]} onOpen={() => {}} />);
    expect(screen.getByText("3 of 5 owned")).toBeTruthy();
    rerender(<SetsScreen pins={pins.slice(0, 1)} onOpen={() => {}} />);
    expect(screen.getByText("1 of 5 owned")).toBeTruthy();
  });
});
