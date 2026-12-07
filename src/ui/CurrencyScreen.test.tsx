// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Rate } from "../domain/currency";
import { CurrencyScreen } from "./CurrencyScreen";

afterEach(cleanup);

const stored: Rate = { cadPerUsd: 1.37, asOf: "2026-11-30" };

const setup = (fetchRateFn: () => Promise<Rate | null> = async () => null) => {
  const onSaveRate = vi.fn<(rate: Rate) => Promise<void>>(async () => {});
  render(<CurrencyScreen rate={stored} onSaveRate={onSaveRate} onBack={() => {}} fetchRateFn={fetchRateFn} />);
  return { onSaveRate };
};
const field = () => screen.getByLabelText("Canadian dollars per US dollar") as HTMLInputElement;
const retype = async (text: string) => {
  await userEvent.clear(field());
  if (text !== "") await userEvent.type(field(), text);
};

describe("CurrencyScreen", () => {
  it("shows the current rate and when it is from", () => {
    setup();
    expect(field().value).toBe("1.37");
    expect(screen.getByText(/2026-11-30/)).toBeTruthy();
  });

  it("saves a valid rate typed by hand", async () => {
    const { onSaveRate } = setup();
    await retype("1.4");
    await userEvent.click(screen.getByRole("button", { name: "Save rate" }));
    expect(onSaveRate).toHaveBeenCalledWith({ cadPerUsd: 1.4, asOf: "" });
  });

  it.each(["0", "-1", "abc", ""])("rejects %j with a message and saves nothing", async (text) => {
    const { onSaveRate } = setup();
    await retype(text);
    await userEvent.click(screen.getByRole("button", { name: "Save rate" }));
    expect(screen.getByRole("alert").textContent).toMatch(/above 0/);
    expect(onSaveRate).not.toHaveBeenCalled();
  });

  it("refreshes from the network, shows it and saves it", async () => {
    const fresh: Rate = { cadPerUsd: 1.4, asOf: "2026-12-05" };
    const { onSaveRate } = setup(async () => fresh);
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText(/2026-12-05/)).toBeTruthy();
    expect(field().value).toBe("1.4");
    expect(onSaveRate).toHaveBeenCalledWith(fresh);
  });

  it("keeps the saved rate and says so when the refresh fails", async () => {
    const { onSaveRate } = setup(async () => null);
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("Couldn't refresh, using saved rate")).toBeTruthy();
    expect(field().value).toBe("1.37");
    expect(onSaveRate).not.toHaveBeenCalled();
  });
});
