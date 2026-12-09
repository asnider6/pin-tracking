import "fake-indexeddb/auto";
import { openDB } from "idb";
import { describe, expect, it, vi } from "vitest";
import { newPin } from "../domain/pin";
import { sha256Hex } from "./hash";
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

  it("upgrades a version 1 database without losing anything", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const bytes = new TextEncoder().encode("bytes-photo").buffer;
    const old = await openDB(name, 1, {
      upgrade: (database) => {
        database.createObjectStore("pins", { keyPath: "id" });
        database.createObjectStore("meta");
      },
    });
    const { setSize: _setSize, photoHash: _photoHash, ...base } = newPin({ name: "No size" });
    await old.put("pins", { ...newPin({ name: "Bytes" }), photo: { bytes, type: "image/jpeg" } });
    await old.put("pins", { ...newPin({ name: "Blob" }), photo: new Blob(["blob-photo"], { type: "image/png" }) });
    await old.put("pins", { ...base, photo: null });
    await old.put("meta", "2026-12-06T00:00:00.000Z", "lastExportedAt");
    old.close();
    const repo = await openRepo(name);
    const listed = await repo.listPins();
    expect(listed.map((p) => p.name).toSorted()).toEqual(["Blob", "Bytes", "No size"]);
    expect(listed.every((p) => p.setSize === null && p.photoHash === null)).toBe(true);
    expect(await listed.find((p) => p.name === "Bytes")?.photo?.text()).toBe("bytes-photo");
    expect(await listed.find((p) => p.name === "Blob")?.photo?.text()).toBe("blob-photo");
    expect(await repo.getMeta("lastExportedAt")).toBe("2026-12-06T00:00:00.000Z");
  });

  it("computes the photo hash on save and keeps a pending hash when there is no photo", async () => {
    const repo = await fresh();
    const withPhoto = newPin({ name: "Has photo", photo: new Blob(["abc"], { type: "image/jpeg" }) });
    const pending = newPin({ name: "Pending", photo: null, photoHash: "abc123" });
    await repo.putPins([withPhoto, pending]);
    const listed = await repo.listPins();
    expect(listed.find((p) => p.id === withPhoto.id)?.photoHash).toBe(await sha256Hex(new TextEncoder().encode("abc")));
    expect(listed.find((p) => p.id === pending.id)?.photoHash).toBe("abc123");
  });

  it("moves deleted pins to the deleted store and back", async () => {
    const repo = await fresh();
    const pin = newPin({ name: "Gone", photo: new Blob(["pic"], { type: "image/jpeg" }) });
    await repo.putPins([pin]);
    await repo.deletePins([{ id: pin.id, deletedAt: "2026-12-07T10:00:00.000Z" }]);
    expect(await repo.listPins()).toEqual([]);
    const [deleted] = await repo.listDeleted();
    expect(deleted?.pin.id).toBe(pin.id);
    expect(deleted?.deletedAt).toBe("2026-12-07T10:00:00.000Z");
    expect(await deleted?.pin.photo?.text()).toBe("pic");
    await repo.putPins([pin]);
    expect((await repo.listPins()).map((p) => p.id)).toEqual([pin.id]);
    expect(await repo.listDeleted()).toEqual([]);
  });

  it("purges deleted pins older than a date", async () => {
    const repo = await fresh();
    const [old, recent] = [newPin({ name: "Old" }), newPin({ name: "Recent" })];
    await repo.putPins([old, recent]);
    await repo.deletePins([
      { id: old.id, deletedAt: "2026-01-01T00:00:00.000Z" },
      { id: recent.id, deletedAt: "2026-12-01T00:00:00.000Z" },
    ]);
    await repo.purgeDeleted("2026-06-01T00:00:00.000Z");
    expect((await repo.listDeleted()).map((d) => d.pin.name)).toEqual(["Recent"]);
  });

  it("ignores deletes of unknown ids", async () => {
    const repo = await fresh();
    const pin = newPin({ name: "Stays" });
    await repo.putPins([pin]);
    await repo.deletePins([{ id: "nope", deletedAt: "2026-12-07T10:00:00.000Z" }]);
    expect((await repo.listPins()).map((p) => p.id)).toEqual([pin.id]);
    expect(await repo.listDeleted()).toEqual([]);
  });

  it("calls onBlocked when an older connection won't close", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const holder = await openDB(name, 1, {
      upgrade: (database) => {
        database.createObjectStore("pins", { keyPath: "id" });
        database.createObjectStore("meta");
      },
    });
    const blocked: string[] = [];
    const opening = openRepo(name, { onBlocked: () => blocked.push("blocked") });
    await vi.waitFor(() => expect(blocked).toEqual(["blocked"]));
    holder.close();
    await opening;
  });

  it("round-trips metadata and returns null for a missing key", async () => {
    const repo = await fresh();
    expect(await repo.getMeta("lastExportedAt")).toBeNull();
    await repo.setMeta("lastExportedAt", "2026-12-06T00:00:00.000Z");
    expect(await repo.getMeta("lastExportedAt")).toBe("2026-12-06T00:00:00.000Z");
  });

  describe("conditional writes, for a sync that must not overwrite an edit made meanwhile", () => {
    const OLD = "2026-12-01T10:00:00.000Z";
    const EDITED = "2026-12-02T10:00:00.000Z";

    it("putPinsIf writes a pin whose stored updatedAt is the one the caller read", async () => {
      const repo = await fresh();
      const pin = newPin({ name: "Before", updatedAt: OLD });
      await repo.putPins([pin]);
      await repo.putPinsIf([{ pin: { ...pin, name: "After", updatedAt: EDITED }, expectedUpdatedAt: OLD }]);
      expect((await repo.listPins())[0]?.name).toBe("After");
    });

    it("putPinsIf skips a pin edited since, and still writes the others", async () => {
      const repo = await fresh();
      const edited = newPin({ name: "Edited since", updatedAt: EDITED });
      const untouched = newPin({ name: "Untouched", updatedAt: OLD });
      await repo.putPins([edited, untouched]);
      await repo.putPinsIf([
        { pin: { ...edited, name: "Stale overwrite", updatedAt: "2026-12-03T00:00:00.000Z" }, expectedUpdatedAt: OLD },
        { pin: { ...untouched, name: "Updated" }, expectedUpdatedAt: OLD },
      ]);
      const names = Object.fromEntries((await repo.listPins()).map((p) => [p.id, p.name]));
      expect(names[edited.id]).toBe("Edited since");
      expect(names[untouched.id]).toBe("Updated");
    });

    it("putPinsIf with null only writes a pin that isn't there", async () => {
      const repo = await fresh();
      const there = newPin({ name: "There" });
      const fresh1 = newPin({ name: "New" });
      await repo.putPins([there]);
      await repo.putPinsIf([
        { pin: { ...there, name: "Overwrite" }, expectedUpdatedAt: null },
        { pin: fresh1, expectedUpdatedAt: null },
      ]);
      expect((await repo.listPins()).map((p) => p.name).toSorted()).toEqual(["New", "There"]);
    });

    it("putPinsIf computes the photo hash like putPins", async () => {
      const repo = await fresh();
      const pin = newPin({ updatedAt: OLD });
      await repo.putPinsIf([{ pin: { ...pin, photo: new Blob(["abc"], { type: "image/jpeg" }) }, expectedUpdatedAt: null }]);
      expect((await repo.listPins())[0]?.photoHash).toBe(await sha256Hex(new TextEncoder().encode("abc")));
    });

    it("deletePinsIf moves a pin that is unchanged to the deleted store", async () => {
      const repo = await fresh();
      const pin = newPin({ updatedAt: OLD });
      await repo.putPins([pin]);
      await repo.deletePinsIf([{ id: pin.id, deletedAt: "2026-12-05T00:00:00.000Z", expectedUpdatedAt: OLD }]);
      expect(await repo.listPins()).toEqual([]);
      expect((await repo.listDeleted()).map((entry) => entry.pin.id)).toEqual([pin.id]);
    });

    it("deletePinsIf leaves a pin edited since", async () => {
      const repo = await fresh();
      const pin = newPin({ updatedAt: EDITED });
      await repo.putPins([pin]);
      await repo.deletePinsIf([{ id: pin.id, deletedAt: "2026-12-05T00:00:00.000Z", expectedUpdatedAt: OLD }]);
      expect((await repo.listPins()).map((p) => p.id)).toEqual([pin.id]);
      expect(await repo.listDeleted()).toEqual([]);
    });
  });
});
