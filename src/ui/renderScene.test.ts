import { describe, expect, it } from "vitest";
import { newPin } from "../domain/pin";
import { drawPinCard, drawTradeCards, renderScene, type RenderDeps } from "./renderScene";

type Call = readonly [string, ...unknown[]];

const fakeDeps = (options: { image?: unknown; noContext?: boolean; blob?: Blob } = {}) => {
  const calls: Call[] = [];
  const loaded: Blob[] = [];
  const ctx = {
    fillStyle: "",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    fillRect: (...a: unknown[]) => calls.push(["fillRect", ...a]),
    fillText: (...a: unknown[]) => calls.push(["fillText", ...a]),
    drawImage: (...a: unknown[]) => calls.push(["drawImage", ...a]),
    save: () => calls.push(["save"]),
    restore: () => calls.push(["restore"]),
    beginPath: () => calls.push(["beginPath"]),
    arc: (...a: unknown[]) => calls.push(["arc", ...a]),
    clip: () => calls.push(["clip"]),
  };
  const deps = {
    createCanvas: () => ({
      getContext: () => (options.noContext ? null : ctx),
      convertToBlob: async () => options.blob ?? new Blob(["png"], { type: "image/png" }),
    }),
    loadImage: async (blob: Blob) => {
      loaded.push(blob);
      return options.image === undefined ? { width: 400, height: 200, close: () => {} } : options.image;
    },
  } as unknown as RenderDeps;
  return { deps, calls, loaded };
};

describe("renderScene", () => {
  it("draws the text of a scene and returns the picture", async () => {
    const { deps, calls } = fakeDeps();
    const blob = await renderScene(
      { width: 100, height: 100, ops: [{ kind: "text", text: "Hello", x: 5, y: 6, size: 20, weight: 700, color: "#fff", align: "left" }] },
      new Map(),
      deps,
    );
    expect(blob.type).toBe("image/png");
    expect(calls).toContainEqual(["fillText", "Hello", 5, 6]);
  });

  it("crops a photo to a centered square inside a circle", async () => {
    const { deps, calls } = fakeDeps();
    const photo = new Blob(["p"], { type: "image/jpeg" });
    await renderScene(
      { width: 100, height: 100, ops: [{ kind: "photo", pinId: "a", x: 10, y: 20, size: 50 }] },
      new Map([["a", photo]]),
      deps,
    );
    expect(calls.map((c) => c[0])).toEqual(expect.arrayContaining(["save", "arc", "clip", "drawImage", "restore"]));
    expect(calls).toContainEqual(["drawImage", expect.anything(), 100, 0, 200, 200, 10, 20, 50, 50]);
  });

  it("skips a photo it cannot decode instead of failing", async () => {
    const { deps, calls } = fakeDeps({ image: null });
    await renderScene(
      { width: 100, height: 100, ops: [{ kind: "photo", pinId: "a", x: 0, y: 0, size: 10 }] },
      new Map([["a", new Blob(["p"])]]),
      deps,
    );
    expect(calls.some((c) => c[0] === "drawImage")).toBe(false);
  });

  it("says plainly when it cannot draw", async () => {
    await expect(renderScene({ width: 1, height: 1, ops: [] }, new Map(), fakeDeps({ noContext: true }).deps)).rejects.toThrow(/draw/i);
  });
});

describe("drawPinCard and drawTradeCards", () => {
  it("draws a pin's card with its name and loads only its photo", async () => {
    const photo = new Blob(["p"], { type: "image/jpeg" });
    const { deps, calls, loaded } = fakeDeps();
    await drawPinCard(newPin({ name: "Stitch Pirate", photo }), null, deps);
    expect(calls.filter((c) => c[0] === "fillText").map((c) => c[1])).toContain("Stitch Pirate");
    expect(loaded).toEqual([photo]);
  });

  it("makes one picture per page of twelve for-trade pins", async () => {
    const pins = Array.from({ length: 13 }, (_, i) => newPin({ name: `Pin ${i}`, forTrade: true }));
    const { deps } = fakeDeps();
    expect(await drawTradeCards([...pins, newPin({ name: "Keeper" })], deps)).toHaveLength(2);
  });

  it("draws one page completely before starting the next, to keep memory low", async () => {
    const events: string[] = [];
    const deps = {
      createCanvas: () => {
        events.push("start");
        return {
          getContext: () => ({
            fillStyle: "",
            font: "",
            textAlign: "left",
            fillRect() {},
            fillText() {},
            drawImage() {},
            save() {},
            restore() {},
            beginPath() {},
            arc() {},
            clip() {},
          }),
          convertToBlob: async () => {
            await Promise.resolve();
            events.push("done");
            return new Blob(["png"]);
          },
        };
      },
      loadImage: async () => null,
    } as unknown as RenderDeps;
    const pins = Array.from({ length: 13 }, (_, i) => newPin({ name: `Pin ${i}`, forTrade: true }));
    await drawTradeCards(pins, deps);
    expect(events).toEqual(["start", "done", "start", "done"]);
  });

  it("makes no pictures when nothing is for trade", async () => {
    expect(await drawTradeCards([newPin({ name: "A" })], fakeDeps().deps)).toEqual([]);
  });
});
