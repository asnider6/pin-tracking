// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeleteDialog } from "./DeleteDialog";

afterEach(cleanup);

describe("DeleteDialog", () => {
  it("names the pin and says how long it can be undone or put back", () => {
    render(<DeleteDialog pinName="Stitch Pirate" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole("alertdialog").textContent).toContain("Delete “Stitch Pirate”?");
    expect(screen.getByText("You can undo this for 10 seconds, or put it back from Recently deleted for 30 days.")).toBeTruthy();
  });

  it("confirms or cancels", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<DeleteDialog pinName="X" onConfirm={onConfirm} onCancel={onCancel} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("uses a name even when the pin has none", () => {
    render(<DeleteDialog pinName="" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole("alertdialog").textContent).toContain("Delete this pin?");
  });
});
