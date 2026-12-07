import { describe, expect, it } from "vitest";
import { newPin } from "./pin";
import { cardScene, tradeScene, wrapText, type Op } from "./shareScene";

const texts = (ops: readonly Op[]) => ops.flatMap((op) => (op.kind === "text" ? [op.text] : []));

describe("wrapText", () => {
  it("breaks at spaces to fit the width", () => {
    expect(wrapText("Stitch with ice cream and a very long name", 16)).toEqual(["Stitch with ice", "cream and a very", "long name"]);
  });
  it("keeps at most the given number of lines, ending with an ellipsis", () => {
    const lines = wrapText("one two three four five six seven eight", 8, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1]?.endsWith("…")).toBe(true);
  });
  it("splits a single word that is too long", () => {
    expect(wrapText("Supercalifragilistic", 10)).toEqual(["Supercalif", "ragilistic"]);
  });
  it("returns nothing for blank text", () => {
    expect(wrapText("   ", 10)).toEqual([]);
  });
});

describe("cardScene", () => {
  const pin = newPin({
    name: "Stitch Pirate",
    series: "Pirates",
    pricePaid: { cents: 4242, currency: "CAD" },
    source: "SECRET-SOURCE",
    notes: "SECRET-NOTES",
    photo: new Blob(["x"]),
  });

  it("is 1080 by 1350 and draws the name, the status and the photo", () => {
    const scene = cardScene(pin, null);
    expect(scene).toMatchObject({ width: 1080, height: 1350 });
    expect(texts(scene.ops)).toEqual(expect.arrayContaining(["Stitch Pirate", "Pirates", "Own"]));
    expect(scene.ops.some((op) => op.kind === "photo" && op.pinId === pin.id)).toBe(true);
  });

  it("never draws a price, source or notes", () => {
    const all = JSON.stringify(cardScene(pin, null).ops);
    ["42.42", "4242", "SECRET"].forEach((leak) => expect(all).not.toContain(leak));
  });

  it("still draws a pin that has no photo", () => {
    const scene = cardScene(newPin({ name: "No photo" }), null);
    expect(texts(scene.ops)).toContain("No photo");
    expect(scene.ops.some((op) => op.kind === "photo")).toBe(false);
  });
});

describe("tradeScene", () => {
  it("draws a heading and each pin's name, with its photo when it has one", () => {
    const withPhoto = newPin({ name: "Has photo", photo: new Blob(["x"]) });
    const without = newPin({ name: "No photo" });
    const scene = tradeScene([withPhoto, without], 1, 1);
    expect(texts(scene.ops)).toEqual(expect.arrayContaining(["For trade", "Has photo", "No photo"]));
    expect(scene.ops.filter((op) => op.kind === "photo").map((op) => (op.kind === "photo" ? op.pinId : ""))).toEqual([withPhoto.id]);
  });

  it("numbers the pages only when there is more than one", () => {
    const one = tradeScene([newPin({ name: "A" })], 1, 1);
    const two = tradeScene([newPin({ name: "A" })], 1, 2);
    expect(texts(one.ops).some((t) => /page/i.test(t))).toBe(false);
    expect(texts(two.ops)).toContain("Page 1 of 2");
  });

  it("never draws prices", () => {
    const scene = tradeScene([newPin({ name: "A", pricePaid: { cents: 9999, currency: "CAD" }, notes: "SECRET" })], 1, 1);
    expect(JSON.stringify(scene.ops)).not.toMatch(/99\.99|9999|SECRET/);
  });
});
