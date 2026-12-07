// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newPin } from "../domain/pin";
import { PinGrid } from "./PinGrid";

afterEach(cleanup);

describe("PinGrid", () => {
  it("shows one tappable cell per pin, with or without a photo", async () => {
    const onOpen = vi.fn();
    const withPhoto = newPin({ name: "Stitch", photo: new Blob(["x"], { type: "image/jpeg" }) });
    const without = newPin({ name: "Mickey" });
    render(<PinGrid pins={[withPhoto, without]} onOpen={onOpen} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: /Mickey/ }));
    expect(onOpen).toHaveBeenCalledWith(without.id);
  });

  it("marks pins she does not own yet as wanted", () => {
    render(<PinGrid pins={[newPin({ name: "Ariel", isOwned: false })]} onOpen={() => {}} />);
    expect(screen.getByText("Want")).toBeTruthy();
  });
});
