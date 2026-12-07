// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TabBar } from "./TabBar";

afterEach(cleanup);

describe("TabBar", () => {
  it("shows the tabs and marks the active one", () => {
    render(<TabBar active="wishlist" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Collection" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("button", { name: "Wishlist" }).getAttribute("aria-current")).toBe("page");
  });
  it("includes the Sets tab", () => {
    render(<TabBar active="sets" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Sets" }).getAttribute("aria-current")).toBe("page");
  });
  it("includes the Trade tab", () => {
    render(<TabBar active="trade" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Trade" }).getAttribute("aria-current")).toBe("page");
  });
  it("includes the Stats tab", () => {
    render(<TabBar active="stats" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Stats" }).getAttribute("aria-current")).toBe("page");
  });
  it("tells the app which tab was tapped", async () => {
    const onChange = vi.fn();
    render(<TabBar active="collection" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Wishlist" }));
    expect(onChange).toHaveBeenCalledWith("wishlist");
  });
});
