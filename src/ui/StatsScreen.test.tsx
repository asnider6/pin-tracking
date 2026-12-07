// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DisplayContext } from "../domain/collection";
import { newPin, type Pin } from "../domain/pin";
import { StatsScreen } from "./StatsScreen";

afterEach(cleanup);

const display: DisplayContext = { currency: "CAD", rate: { cadPerUsd: 1.5, asOf: "" } };
const cad = (cents: number) => ({ cents, currency: "CAD" as const });

const pins: readonly Pin[] = [
  newPin({
    name: "Stitch Pirate",
    characters: ["Stitch"],
    manufacturer: "PALM",
    source: "Epcot",
    dateAcquired: "2024-03-01",
    forTrade: true,
    pricePaid: cad(2000),
    estimatedValue: cad(5000),
  }),
  newPin({ name: "Mickey", characters: ["Mickey", "Stitch"], pricePaid: cad(1000), estimatedValue: cad(1500), dateAcquired: "2023-01-01" }),
  newPin({ name: "Ariel", isOwned: false }),
];

const setup = (list: readonly Pin[] = pins, extra: Partial<Parameters<typeof StatsScreen>[0]> = {}) =>
  render(<StatsScreen pins={list} display={display} onDisplayCurrency={() => {}} onOpen={() => {}} {...extra} />);

describe("StatsScreen", () => {
  it("invites her to add pins when she has none yet", () => {
    setup([newPin({ name: "Wish", isOwned: false })]);
    expect(screen.getByText(/stats will appear here/)).toBeTruthy();
  });

  it("summarizes how many pins she has, wants and has for trade", () => {
    setup();
    expect(screen.getByText("2 pins collected")).toBeTruthy();
    expect(screen.getByText("1 on your wishlist")).toBeTruthy();
    expect(screen.getByText("1 for trade")).toBeTruthy();
  });

  it("shows spent, worth and the difference in plain words", () => {
    setup();
    expect(screen.getByText("$30.00")).toBeTruthy();
    expect(screen.getByText("$65.00")).toBeTruthy();
    expect(screen.getByText("Worth about $35.00 more than you paid")).toBeTruthy();
  });

  it("says less when it is worth less, and nothing when no pin has both amounts", () => {
    setup([newPin({ pricePaid: cad(5000), estimatedValue: cad(1000) })]);
    expect(screen.getByText("Worth about $40.00 less than you paid")).toBeTruthy();
    cleanup();
    setup([newPin({ pricePaid: cad(5000) })]);
    expect(screen.queryByText(/than you paid/)).toBeNull();
  });

  it("opens the most valuable and most expensive pins", async () => {
    const onOpen = vi.fn();
    setup(pins, { onOpen });
    await userEvent.click(screen.getByRole("button", { name: /Most valuable: Stitch Pirate/ }));
    await userEvent.click(screen.getByRole("button", { name: /Most expensive: Stitch Pirate/ }));
    expect(onOpen).toHaveBeenNthCalledWith(1, pins[0]!.id);
    expect(onOpen).toHaveBeenNthCalledWith(2, pins[0]!.id);
  });

  it("lists favorite characters with their counts as readable text, and hides empty lists", () => {
    setup();
    const characters = screen.getByRole("region", { name: "Favorite characters" });
    expect(within(characters).getByText("Stitch")).toBeTruthy();
    expect(within(characters).getByText("2")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Favorite makers" })).toBeTruthy();
    cleanup();
    setup([newPin({ name: "Plain" })]);
    expect(screen.queryByRole("region", { name: "Favorite characters" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Favorite makers" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Where they came from" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Pins per year" })).toBeNull();
  });

  it("shows how many pins she got each year", () => {
    setup();
    const years = screen.getByRole("region", { name: "Pins per year" });
    expect(within(years).getByText("2023")).toBeTruthy();
    expect(within(years).getByText("2024")).toBeTruthy();
  });

  it("has no category section", () => {
    setup();
    expect(screen.queryByText(/categor/i)).toBeNull();
  });

  it("follows the display currency and lets her switch it", async () => {
    const onDisplayCurrency = vi.fn();
    setup(pins, { onDisplayCurrency });
    await userEvent.click(screen.getByRole("button", { name: "USD" }));
    expect(onDisplayCurrency).toHaveBeenCalledWith("USD");
    cleanup();
    render(<StatsScreen pins={pins} display={{ ...display, currency: "USD" }} onDisplayCurrency={() => {}} onOpen={() => {}} />);
    expect(screen.getByText("US$20.00")).toBeTruthy();
  });

  it("follows the pins it is given", () => {
    const { rerender } = setup();
    expect(screen.getByText("2 pins collected")).toBeTruthy();
    rerender(<StatsScreen pins={[...pins, newPin({ name: "New" })]} display={display} onDisplayCurrency={() => {}} onOpen={() => {}} />);
    expect(screen.getByText("3 pins collected")).toBeTruthy();
  });
});
