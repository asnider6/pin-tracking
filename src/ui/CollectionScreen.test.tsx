// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DisplayContext } from "../domain/collection";
import { newPin, type Currency, type Pin } from "../domain/pin";
import { CollectionScreen } from "./CollectionScreen";

afterEach(cleanup);

const rate = { cadPerUsd: 1.5, asOf: "" };
const mickey = newPin({
  name: "Mickey 50th",
  category: "Anniversary",
  manufacturer: "PALM",
  characters: ["Mickey"],
  pricePaid: { cents: 1000, currency: "USD" },
  estimatedValue: { cents: 4000, currency: "CAD" },
});
const stitch = newPin({
  name: "Stitch Pirate",
  manufacturer: "LoungeFly",
  characters: ["Stitch"],
  forTrade: true,
  pricePaid: { cents: 2000, currency: "CAD" },
});
const ariel = newPin({ name: "Ariel Wish", isOwned: false, pricePaid: { cents: 3000, currency: "CAD" } });
const pins: readonly Pin[] = [mickey, stitch, ariel];

const Harness = ({
  list = pins,
  scope = "own",
  onOpen = () => {},
  onWhatsNew = () => {},
  updateNote = null,
  toast = null,
}: {
  list?: readonly Pin[];
  scope?: "own" | "want";
  onOpen?: (id: string) => void;
  onWhatsNew?: () => void;
  updateNote?: string | null;
  toast?: string | null;
}) => {
  const [currency, setCurrency] = useState<Currency>("CAD");
  const display: DisplayContext = { currency, rate };
  return (
    <CollectionScreen
      pins={list}
      scope={scope}
      display={display}
      onDisplayCurrency={setCurrency}
      onOpen={onOpen}
      onAdd={() => {}}
      onBackup={() => {}}
      onCurrency={() => {}}
      onWhatsNew={onWhatsNew}
      version="1.1.0"
      updateNote={updateNote}
      toast={toast}
    />
  );
};

const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;

describe("CollectionScreen", () => {
  it("shows each pin with its category, ownership and amounts in the display currency", () => {
    render(<Harness />);
    expect(within(row("Mickey 50th")).getByText(/Own/)).toBeTruthy();
    expect(within(row("Mickey 50th")).getByText(/\$15\.00/)).toBeTruthy();
    expect(within(row("Mickey 50th")).getByText(/\$40\.00/)).toBeTruthy();
    expect(within(row("Stitch Pirate")).getByText(/Own/)).toBeTruthy();
  });

  it("shows no category on a row", () => {
    render(<Harness />);
    expect(within(row("Mickey 50th")).queryByText("Anniversary")).toBeNull();
  });

  it("lists only owned pins on the collection and only wanted pins on the wishlist", () => {
    render(<Harness />);
    expect(screen.queryByText("Ariel Wish")).toBeNull();
    cleanup();
    render(<Harness scope="want" />);
    expect(screen.getByText("Ariel Wish")).toBeTruthy();
    expect(screen.queryByText("Mickey 50th")).toBeNull();
    expect(within(row("Ariel Wish")).getByText(/Want/)).toBeTruthy();
  });

  it("no longer has an Own / Want switch", () => {
    render(<Harness />);
    expect(screen.queryByRole("group", { name: "Show" })).toBeNull();
  });

  it("notes the original amount only when it was entered in the other currency", () => {
    render(<Harness />);
    expect(within(row("Mickey 50th")).getByText(/US\$10\.00/)).toBeTruthy();
    expect(within(row("Stitch Pirate")).queryByText(/US\$/)).toBeNull();
  });

  it("switches rows and totals to USD", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "USD" }));
    expect(within(row("Mickey 50th")).getByText(/US\$10\.00/)).toBeTruthy();
    expect(within(row("Mickey 50th")).getByText(/US\$26\.67/)).toBeTruthy();
    expect(screen.getByTestId("totals").textContent).toContain("US$");
  });

  it("narrows rows as you search", async () => {
    render(<Harness />);
    await userEvent.type(screen.getByRole("searchbox"), "stitch");
    expect(screen.queryByText("Mickey 50th")).toBeNull();
    expect(screen.getByText("Stitch Pirate")).toBeTruthy();
  });

  it("filters by manufacturer and for-trade in the filter panel", async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText("Maker"), "PALM");
    expect(screen.queryByText("Stitch Pirate")).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("Maker"), "");
    await userEvent.click(screen.getByLabelText("For trade"));
    expect(screen.queryByText("Mickey 50th")).toBeNull();
    expect(screen.getByText("Stitch Pirate")).toBeTruthy();
  });

  it("totals only the visible pins", async () => {
    render(<Harness />);
    expect(screen.getByTestId("totals").textContent).toContain("$35.00");
    await userEvent.type(screen.getByRole("searchbox"), "mickey");
    expect(screen.getByTestId("totals").textContent).toContain("$15.00");
    expect(screen.getByTestId("totals").textContent).not.toContain("$35.00");
  });

  it("opens a pin when its row is tapped", async () => {
    const onOpen = vi.fn();
    render(<Harness onOpen={onOpen} />);
    await userEvent.click(screen.getByText("Mickey 50th"));
    expect(onOpen).toHaveBeenCalledWith(mickey.id);
  });

  it("invites her to add the first pin when the collection is empty", () => {
    render(<Harness list={[]} />);
    expect(screen.getByText(/Add your first pin/)).toBeTruthy();
  });

  it("explains the wishlist when it is empty", () => {
    render(<Harness list={[mickey]} scope="want" />);
    expect(screen.getByText(/Pins you want will show up here/)).toBeTruthy();
  });

  it("tells her how to add a pin and that only the name is needed", () => {
    render(<Harness list={[]} />);
    expect(screen.getByText(/Tap \+ Add pin/)).toBeTruthy();
    expect(screen.getByText(/only the name is required/i)).toBeTruthy();
  });

  it("labels the exchange rate button so it is clear what it does", () => {
    render(<Harness />);
    expect(screen.getByRole("button", { name: "CAD/USD rate" })).toBeTruthy();
  });

  it("shows the version and opens What's new from the footer", async () => {
    const onWhatsNew = vi.fn();
    render(<Harness onWhatsNew={onWhatsNew} />);
    expect(screen.getByText(/Version 1\.1\.0/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "What's new" }));
    expect(onWhatsNew).toHaveBeenCalled();
  });

  it("announces an update and opens What's new from the note", async () => {
    const onWhatsNew = vi.fn();
    render(<Harness onWhatsNew={onWhatsNew} updateNote="Updated to version 1.1.0. See what's new" />);
    await userEvent.click(screen.getByRole("button", { name: "Updated to version 1.1.0. See what's new" }));
    expect(onWhatsNew).toHaveBeenCalled();
  });

  it("greets her with a friendly title and a warm line about her collection", () => {
    render(<Harness />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("My Pin Collection");
    expect(screen.getByText("2 pins collected, 1 on your wishlist")).toBeTruthy();
  });

  it("invites her to begin when there are no pins yet", () => {
    render(<Harness list={[]} />);
    expect(screen.getByText("Your story starts with the first pin.")).toBeTruthy();
  });

  it("celebrates with a short message when asked to", () => {
    render(<Harness toast="Added to your collection" />);
    expect(screen.getByRole("status").textContent).toBe("Added to your collection");
  });

  it("shows the backup reminder when given one", () => {
    render(
      <CollectionScreen
        scope="own"
        pins={pins}
        display={{ currency: "CAD", rate }}
        onDisplayCurrency={() => {}}
        onOpen={() => {}}
        onAdd={() => {}}
        onBackup={() => {}}
        onCurrency={() => {}}
        onWhatsNew={() => {}}
        version="1.1.0"
        backupNudge="You've changed things since your last backup."
      />,
    );
    expect(screen.getByText("You've changed things since your last backup.")).toBeTruthy();
  });
});
