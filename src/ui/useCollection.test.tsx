// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { newPin } from "../domain/pin";
import { openRepo } from "../storage/repo";
import { useCollection } from "./useCollection";

const fresh = () => openRepo(`hook-${crypto.randomUUID()}`);

describe("useCollection", () => {
  it("loads saved pins, the stored rate and the display currency", async () => {
    const repo = await fresh();
    await repo.putPins([newPin({ name: "Saved" })]);
    await repo.setMeta("rate", JSON.stringify({ cadPerUsd: 1.4, asOf: "2026-12-05" }));
    await repo.setMeta("displayCurrency", "USD");
    const { result } = renderHook(() => useCollection(repo));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.pins.map((p) => p.name)).toEqual(["Saved"]);
    expect(result.current.display).toEqual({ currency: "USD", rate: { cadPerUsd: 1.4, asOf: "2026-12-05" } });
  });

  it("remembers that the safety notice was seen, across reloads", async () => {
    const repo = await fresh();
    const first = renderHook(() => useCollection(repo));
    await waitFor(() => expect(first.result.current.loaded).toBe(true));
    expect(first.result.current.safetyNoticeSeen).toBe(false);
    await act(() => first.result.current.markSafetyNoticeSeen());
    expect(first.result.current.safetyNoticeSeen).toBe(true);
    first.unmount();
    const second = renderHook(() => useCollection(repo));
    await waitFor(() => expect(second.result.current.loaded).toBe(true));
    expect(second.result.current.safetyNoticeSeen).toBe(true);
  });

  it("saves, updates and removes pins and persists them", async () => {
    const repo = await fresh();
    const { result } = renderHook(() => useCollection(repo));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    const pin = newPin({ name: "First" });
    await act(() => result.current.save(pin));
    await act(() => result.current.save({ ...pin, name: "Renamed" }));
    expect(result.current.pins.map((p) => p.name)).toEqual(["Renamed"]);
    expect((await repo.listPins()).map((p) => p.name)).toEqual(["Renamed"]);
    await act(() => result.current.remove(pin.id));
    expect(result.current.pins).toEqual([]);
    expect(await repo.listPins()).toEqual([]);
  });

  it("remembers the display currency", async () => {
    const repo = await fresh();
    const { result } = renderHook(() => useCollection(repo));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(() => result.current.setDisplayCurrency("USD"));
    expect(result.current.display.currency).toBe("USD");
    expect(await repo.getMeta("displayCurrency")).toBe("USD");
  });

  it("remembers the currency she last entered an amount in", async () => {
    const repo = await fresh();
    await repo.setMeta("lastEntryCurrency", "USD");
    const { result } = renderHook(() => useCollection(repo));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.lastEntryCurrency).toBe("USD");
    await act(() => result.current.setLastEntryCurrency("CAD"));
    expect(result.current.lastEntryCurrency).toBe("CAD");
    expect(await repo.getMeta("lastEntryCurrency")).toBe("CAD");
  });

  it("saves a new exchange rate and rejects invalid ones", async () => {
    const repo = await fresh();
    const { result } = renderHook(() => useCollection(repo));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(() => result.current.setRate({ cadPerUsd: 1.5, asOf: "2026-12-01" }));
    expect(result.current.display.rate).toEqual({ cadPerUsd: 1.5, asOf: "2026-12-01" });
    await act(() => result.current.setRate({ cadPerUsd: 0, asOf: "" }));
    await act(() => result.current.setRate({ cadPerUsd: Number.NaN, asOf: "" }));
    expect(result.current.display.rate.cadPerUsd).toBe(1.5);
    expect(JSON.parse((await repo.getMeta("rate")) ?? "null")).toEqual({ cadPerUsd: 1.5, asOf: "2026-12-01" });
  });

  it("defaults to the list view, remembers a change, and ignores a junk saved value", async () => {
    const repo = await fresh();
    const first = renderHook(() => useCollection(repo));
    await waitFor(() => expect(first.result.current.loaded).toBe(true));
    expect(first.result.current.view).toBe("list");
    await act(() => first.result.current.setView("grid"));
    expect(first.result.current.view).toBe("grid");
    first.unmount();

    const second = renderHook(() => useCollection(repo));
    await waitFor(() => expect(second.result.current.loaded).toBe(true));
    expect(second.result.current.view).toBe("grid");
    second.unmount();

    await repo.setMeta("collectionView", "sideways");
    const third = renderHook(() => useCollection(repo));
    await waitFor(() => expect(third.result.current.loaded).toBe(true));
    expect(third.result.current.view).toBe("list");
  });
});
