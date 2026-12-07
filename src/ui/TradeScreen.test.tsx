// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newPin, type Pin } from "../domain/pin";
import { TradeScreen } from "./TradeScreen";

afterEach(cleanup);

const swap = newPin({ name: "Swap me", forTrade: true, editionDetail: "LE 500", condition: "mint" });
const keep = newPin({ name: "Keeper" });
const wishTrade = newPin({ name: "Wanted trade", isOwned: false, forTrade: true });
const pins: readonly Pin[] = [swap, keep, wishTrade];

const setup = (extra: Partial<Parameters<typeof TradeScreen>[0]> = {}) => {
  const onCopy = vi.fn(async () => {});
  const onShare = vi.fn(async () => {});
  const onOpen = vi.fn();
  const onView = vi.fn();
  render(<TradeScreen pins={pins} view="list" onView={onView} onOpen={onOpen} onCopy={onCopy} onShare={onShare} {...extra} />);
  return { onCopy, onShare, onOpen, onView };
};

describe("TradeScreen", () => {
  it("lists only the owned pins marked for trade, with edition and condition", () => {
    setup();
    expect(screen.getByText("Swap me")).toBeTruthy();
    expect(screen.getByText("LE 500, Mint")).toBeTruthy();
    expect(screen.queryByText("Keeper")).toBeNull();
    expect(screen.queryByText("Wanted trade")).toBeNull();
  });

  it("opens a pin when tapped", async () => {
    const { onOpen } = setup();
    await userEvent.click(screen.getByText("Swap me"));
    expect(onOpen).toHaveBeenCalledWith(swap.id);
  });

  it("shows the grid when that view is chosen, and lets her switch", async () => {
    const { onView } = setup({ view: "grid" });
    expect(document.querySelector(".pin-grid")).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "List" }));
    expect(onView).toHaveBeenCalledWith("list");
  });

  it("explains where trade pins come from when there are none", () => {
    setup({ pins: [keep] });
    expect(screen.getByText(/Mark pins For trade \(under More details\)/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copy as text" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Share as image" })).toBeNull();
  });

  it("copies the list as text and confirms", async () => {
    const { onCopy } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Copy as text" }));
    expect(onCopy).toHaveBeenCalledWith("Swap me, LE 500, Mint");
    expect(await screen.findByText("Copied. You can paste it into a message.")).toBeTruthy();
  });

  it("says plainly when copying fails", async () => {
    setup({ onCopy: async () => Promise.reject(new Error("no clipboard")) });
    await userEvent.click(screen.getByRole("button", { name: "Copy as text" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't copy/);
  });

  it("shares the trade pins as images", async () => {
    const { onShare } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Share as image" }));
    expect(onShare).toHaveBeenCalledWith([swap]);
  });

  it("says plainly when the picture can't be made", async () => {
    setup({ onShare: async () => Promise.reject(new Error("canvas")) });
    await userEvent.click(screen.getByRole("button", { name: "Share as image" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't make the picture/);
  });

  it("follows the pins it is given", () => {
    const { onCopy: _c } = setup();
    cleanup();
    render(
      <TradeScreen
        pins={[...pins, newPin({ name: "Brand new", forTrade: true })]}
        view="list"
        onView={() => {}}
        onOpen={() => {}}
        onCopy={async () => {}}
        onShare={async () => {}}
      />,
    );
    expect(screen.getByText("Brand new")).toBeTruthy();
  });
});
