import "fake-indexeddb/auto";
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
