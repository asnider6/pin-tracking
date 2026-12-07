import "fake-indexeddb/auto";
import { openDB } from "idb";
import { describe, expect, it } from "vitest";
import { newPin } from "../domain/pin";
import { openRepo } from "./repo";

const fresh = () => openRepo(`test-${crypto.randomUUID()}`);

describe("repo", () => {
  it("stores and lists pins, including money and photos", async () => {
    const repo = await fresh();
    const pin = newPin({ name: "Stitch", photo: new Blob(["abc"], { type: "image/jpeg" }), pricePaid: { cents: 1250, currency: "USD" } });
    await repo.putPins([pin, newPin({ name: "Other" })]);
    const listed = await repo.listPins();
    expect(listed).toHaveLength(2);
    const stored = listed.find((p) => p.id === pin.id);
    expect(stored?.pricePaid).toEqual({ cents: 1250, currency: "USD" });
    expect(stored?.photo).toBeInstanceOf(Blob);
    expect(await stored?.photo?.text()).toBe("abc");
  });

  it("stores photos as plain bytes, not Blob objects, which Safari can fail to store", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const repo = await openRepo(name);
    const pin = newPin({ name: "Stitch", photo: new Blob(["abc"], { type: "image/jpeg" }) });
    await repo.putPins([pin]);
    const raw = await (await openDB(name)).get("pins", pin.id);
    expect(raw.photo).not.toBeInstanceOf(Blob);
    const back = (await repo.listPins())[0]?.photo;
    expect(back?.type).toBe("image/jpeg");
    expect(await back?.text()).toBe("abc");
  });

  it("still reads pins saved earlier with the photo stored as a Blob", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const repo = await openRepo(name);
    const pin = newPin({ name: "Old", photo: new Blob(["old"], { type: "image/jpeg" }) });
    await (await openDB(name)).put("pins", pin);
    expect(await (await repo.listPins())[0]?.photo?.text()).toBe("old");
  });

  it("reads a pin saved before set size existed as having no set size", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const repo = await openRepo(name);
    const { setSize: _setSize, ...old } = newPin({ name: "Old" });
    await (await openDB(name)).put("pins", { ...old, photo: null });
    expect((await repo.listPins())[0]?.setSize).toBeNull();
  });

  it("replaces a pin that has the same id", async () => {
    const repo = await fresh();
    const pin = newPin({ name: "Before" });
    await repo.putPins([pin]);
    await repo.putPins([{ ...pin, name: "After" }]);
    expect((await repo.listPins()).map((p) => p.name)).toEqual(["After"]);
  });

  it("deletes a pin", async () => {
    const repo = await fresh();
    const pin = newPin({ name: "Gone" });
    await repo.putPins([pin]);
    await repo.deletePin(pin.id);
    expect(await repo.listPins()).toEqual([]);
  });

  it("round-trips metadata and returns null for a missing key", async () => {
    const repo = await fresh();
    expect(await repo.getMeta("lastExportedAt")).toBeNull();
    await repo.setMeta("lastExportedAt", "2026-12-06T00:00:00.000Z");
    expect(await repo.getMeta("lastExportedAt")).toBe("2026-12-06T00:00:00.000Z");
  });
});
