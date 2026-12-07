// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newPin } from "../domain/pin";
import { GotItSheet } from "./GotItSheet";

afterEach(cleanup);

const setup = (overrides: Partial<Parameters<typeof GotItSheet>[0]> = {}) => {
  const onSave = vi.fn();
  const onCancel = vi.fn();
  render(
    <GotItSheet
      pin={newPin({ name: "Ariel", isOwned: false })}
      defaultCurrency="CAD"
      sources={["Epcot", "Disneyland"]}
      today="2026-12-07"
      onSave={onSave}
      onCancel={onCancel}
      {...overrides}
    />,
  );
  return { onSave, onCancel };
};

describe("GotItSheet", () => {
  it("names the pin and starts the date as today", () => {
    setup();
    expect(screen.getByRole("dialog", { name: /Got it/ })).toBeTruthy();
    expect(screen.getByText(/Ariel/)).toBeTruthy();
    expect((screen.getByLabelText("Date acquired") as HTMLInputElement).value).toBe("2026-12-07");
  });

  it("saves the price in the chosen currency, a trimmed source and the date", async () => {
    const { onSave } = setup();
    await userEvent.type(screen.getByLabelText("Price paid"), "12.50");
    await userEvent.selectOptions(screen.getByLabelText("Price paid currency"), "USD");
    await userEvent.type(screen.getByLabelText("Where you got it"), "  Epcot ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ pricePaid: { cents: 1250, currency: "USD" }, source: "Epcot", dateAcquired: "2026-12-07" });
  });

  it("lets every field stay blank", async () => {
    const { onSave } = setup();
    await userEvent.clear(screen.getByLabelText("Date acquired"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ pricePaid: null, source: "", dateAcquired: "" });
  });

  it("starts from what the pin already records", () => {
    setup({ pin: newPin({ name: "Ariel", isOwned: false, pricePaid: { cents: 900, currency: "USD" }, source: "EBay" }) });
    expect((screen.getByLabelText("Price paid") as HTMLInputElement).value).toBe("9.00");
    expect((screen.getByLabelText("Price paid currency") as HTMLSelectElement).value).toBe("USD");
    expect((screen.getByLabelText("Where you got it") as HTMLInputElement).value).toBe("EBay");
  });

  it("explains an amount it can't read and does not save", async () => {
    const { onSave } = setup();
    await userEvent.type(screen.getByLabelText("Price paid"), "abc");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Enter an amount like 12.50.")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("changes nothing when she cancels", async () => {
    const { onSave, onCancel } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });
});
