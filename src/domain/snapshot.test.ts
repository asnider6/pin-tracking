import { describe, expect, it } from "vitest";
import { newPin, type Pin } from "./pin";
import { mergeSnapshot, parseSnapshot, photosToCheck, toSnapshot, type Snapshot, type Tombstone } from "./snapshot";

const t1 = "2026-11-01T00:00:00.000Z";
const t2 = "2026-11-15T00:00:00.000Z";
const t3 = "2026-12-01T00:00:00.000Z";
const now = new Date("2026-12-07T09:00:00.000Z");
const hashA = "a".repeat(64);
const hashB = "b".repeat(64);

const at = (iso: string, partial: Partial<Pin> = {}): Pin => newPin({ dateAdded: iso, ...partial, updatedAt: iso });
const remoteOf = (pins: readonly Pin[], deleted: readonly Tombstone[] = []): Snapshot => toSnapshot(pins, deleted);
const names = (pins: readonly Pin[]): readonly string[] => pins.map((pin) => pin.name).toSorted();

describe("mergeSnapshot", () => {
  it("joins two disjoint collections without losing anything", () => {
    const mine = [at(t1, { name: "Mine 1" }), at(t2, { name: "Mine 2" })];
    const theirs = [at(t1, { name: "Theirs 1" }), at(t3, { name: "Theirs 2" })];
    const result = mergeSnapshot({ pins: mine, deleted: [] }, remoteOf(theirs), now);
    expect(names(result.pins)).toEqual(["Mine 1", "Mine 2", "Theirs 1", "Theirs 2"]);
    expect(names(result.toPut)).toEqual(["Theirs 1", "Theirs 2"]);
    expect(result.toDelete).toEqual([]);
    expect(result.snapshot.pins.map((pin) => pin.name).toSorted()).toEqual(["Mine 1", "Mine 2", "Theirs 1", "Theirs 2"]);
  });

  it("takes the newer version of a pin from either side", () => {
    const a = at(t1, { name: "A old" });
    const b = at(t2, { name: "B new here" });
    const local = [a, b];
    const remote = remoteOf([
      { ...a, name: "A new there", updatedAt: t2 },
      { ...b, name: "B old there", updatedAt: t1 },
    ]);
    const result = mergeSnapshot({ pins: local, deleted: [] }, remote, now);
    expect(names(result.pins)).toEqual(["A new there", "B new here"]);
    expect(names(result.toPut)).toEqual(["A new there"]);
    expect(result.toDelete).toEqual([]);
  });

  it("keeps local on an exact tie", () => {
    const pin = at(t2, { name: "Local" });
    const result = mergeSnapshot({ pins: [pin], deleted: [] }, remoteOf([{ ...pin, name: "Remote" }]), now);
    expect(names(result.pins)).toEqual(["Local"]);
    expect(result.toPut).toEqual([]);
  });

  it("a delete newer than the edit wins, and lands in toDelete", () => {
    const pin = at(t1, { name: "Gone" });
    const tombstone = { id: pin.id, deletedAt: t2 };
    const result = mergeSnapshot({ pins: [pin], deleted: [] }, remoteOf([], [tombstone]), now);
    expect(result.pins).toEqual([]);
    expect(result.toDelete).toEqual([tombstone]);
    expect(result.deleted).toEqual([tombstone]);
    expect(result.snapshot.deleted).toEqual([tombstone]);
    expect(result.toPut).toEqual([]);
  });

  it("an edit newer than the delete brings the pin back", () => {
    const pin = at(t1, { name: "Back" });
    const edited = { ...pin, updatedAt: t3 };
    const result = mergeSnapshot({ pins: [], deleted: [{ id: pin.id, deletedAt: t2 }] }, remoteOf([edited]), now);
    expect(names(result.pins)).toEqual(["Back"]);
    expect(names(result.toPut)).toEqual(["Back"]);
    expect(result.deleted).toEqual([]);
    expect(result.snapshot.deleted).toEqual([]);
  });

  it("keeps the pin when an edit and a delete happen at the same instant", () => {
    const pin = at(t2, { name: "Tie" });
    const result = mergeSnapshot({ pins: [pin], deleted: [] }, remoteOf([], [{ id: pin.id, deletedAt: t2 }]), now);
    expect(names(result.pins)).toEqual(["Tie"]);
    expect(result.toDelete).toEqual([]);
    expect(result.deleted).toEqual([]);
  });

  it("Undo after delete survives a later sync", () => {
    const pin = at(t1, { name: "Undone" });
    const restamped = { ...pin, updatedAt: t3 };
    const result = mergeSnapshot({ pins: [restamped], deleted: [] }, remoteOf([pin], [{ id: pin.id, deletedAt: t2 }]), now);
    expect(result.pins).toEqual([restamped]);
    expect(result.toDelete).toEqual([]);
    expect(result.toPut).toEqual([]);
    expect(result.deleted).toEqual([]);
    expect(result.snapshot.deleted).toEqual([]);
    expect(result.snapshot.pins.map((p) => p.updatedAt)).toEqual([t3]);
  });

  it("keeps the latest deletedAt when both sides deleted the same pin", () => {
    const id = "same-id";
    const result = mergeSnapshot({ pins: [], deleted: [{ id, deletedAt: t3 }] }, remoteOf([], [{ id, deletedAt: t2 }]), now);
    expect(result.deleted).toEqual([{ id, deletedAt: t3 }]);
  });

  it("keeps the local photo when the hash is unchanged", () => {
    const photo = new Blob(["png"], { type: "image/png" });
    const pin = at(t1, { name: "Old name", photo, photoHash: hashA });
    const result = mergeSnapshot({ pins: [pin], deleted: [] }, remoteOf([{ ...pin, photo: null, name: "New name", updatedAt: t2 }]), now);
    expect(result.pins[0]?.name).toBe("New name");
    expect(result.pins[0]?.photo).toBe(photo);
    expect(result.pins[0]?.photoHash).toBe(hashA);
    expect(result.toPut[0]?.photo).toBe(photo);
  });

  it("marks the photo pending when the hash changed", () => {
    const photo = new Blob(["png"], { type: "image/png" });
    const pin = at(t1, { photo, photoHash: hashA });
    const result = mergeSnapshot({ pins: [pin], deleted: [] }, remoteOf([{ ...pin, photo: null, photoHash: hashB, updatedAt: t2 }]), now);
    expect(result.pins[0]?.photo).toBeNull();
    expect(result.pins[0]?.photoHash).toBe(hashB);
    expect(result.toPut).toEqual(result.pins);
  });

  describe("a tie: same updatedAt, different photo", () => {
    const photo = () => new Blob(["png"], { type: "image/png" });
    const merge = (local: Pin, remote: Pin, onServer: readonly string[] = []) =>
      mergeSnapshot({ pins: [local], deleted: [] }, remoteOf([remote]), now, new Set(onServer));

    it("takes the other photo when this device is only waiting for one", () => {
      const waiting = at(t1, { photoHash: hashB });
      const result = merge(waiting, { ...waiting, photoHash: hashA });
      expect(result.pins[0]).toMatchObject({ photo: null, photoHash: hashA });
      expect(result.toPut).toEqual(result.pins);
    });

    it("takes the other photo when this device has none", () => {
      const without = at(t1);
      const result = merge(without, { ...without, photoHash: hashA });
      expect(result.pins[0]).toMatchObject({ photo: null, photoHash: hashA });
    });

    it("keeps waiting for a photo rather than take a version with none", () => {
      const waiting = at(t1, { photoHash: hashA });
      const result = merge(waiting, { ...waiting, photoHash: null });
      expect(result.pins).toEqual([waiting]);
      expect(result.toPut).toEqual([]);
    });

    it("keeps this device's photo over a version with none", () => {
      const holding = at(t1, { photo: photo(), photoHash: hashA });
      const result = merge(holding, { ...holding, photo: null, photoHash: null });
      expect(result.pins).toEqual([holding]);
    });

    it("gives up this device's photo for one that outranks it and is on the server", () => {
      const holding = at(t1, { photo: photo(), photoHash: hashA });
      const result = merge(holding, { ...holding, photo: null, photoHash: hashB }, [hashB]);
      expect(result.pins[0]).toMatchObject({ photo: null, photoHash: hashB });
      expect(result.toPut).toEqual(result.pins);
    });

    it("never gives up this device's photo for one the server doesn't have", () => {
      const holding = at(t1, { photo: photo(), photoHash: hashA });
      const result = merge(holding, { ...holding, photo: null, photoHash: hashB });
      expect(result.pins).toEqual([holding]);
      expect(result.snapshot.pins[0]?.photoHash).toBe(hashA);
    });

    it("keeps this device's photo when it outranks the other", () => {
      const holding = at(t1, { photo: photo(), photoHash: hashB });
      const result = merge(holding, { ...holding, photo: null, photoHash: hashA }, [hashA, hashB]);
      expect(result.pins).toEqual([holding]);
    });

    it("lets two devices holding different photos settle on the same one", () => {
      const onA = at(t1, { photo: photo(), photoHash: hashA });
      const onB = { ...onA, photo: photo(), photoHash: hashB };
      const fromA = merge(onA, onB, [hashA, hashB]);
      const fromB = merge(onB, onA, [hashA, hashB]);
      expect(fromA.snapshot).toEqual(fromB.snapshot);
    });
  });

  describe("photosToCheck", () => {
    const holding = at(t1, { photo: new Blob(["png"]), photoHash: hashA });

    it("lists the other device's photo when it would win a tie if the server has it", () => {
      expect(photosToCheck([holding], remoteOf([{ ...holding, photoHash: hashB }]))).toEqual([hashB]);
    });

    it("lists nothing when the other photo is outranked, the times differ, or this device holds no photo", () => {
      const lower = at(t1, { photo: new Blob(["png"]), photoHash: hashB });
      const waiting = at(t1, { photoHash: hashA });
      expect(photosToCheck([lower], remoteOf([{ ...lower, photoHash: hashA }]))).toEqual([]);
      expect(photosToCheck([holding], remoteOf([{ ...holding, photoHash: hashB, updatedAt: t2 }]))).toEqual([]);
      expect(photosToCheck([waiting], remoteOf([{ ...waiting, photoHash: hashB }]))).toEqual([]);
    });
  });

  it("drops tombstones older than 30 days", () => {
    const old = { id: "old", deletedAt: "2026-11-01T00:00:00.000Z" };
    const recent = { id: "recent", deletedAt: "2026-11-20T00:00:00.000Z" };
    const result = mergeSnapshot({ pins: [], deleted: [old] }, remoteOf([], [recent]), now);
    expect(result.deleted).toEqual([recent]);
    expect(result.snapshot.deleted).toEqual([recent]);
  });

  it("ignores a deletion older than 30 days, so the pin stays", () => {
    const pin = at("2026-10-01T00:00:00.000Z", { name: "Kept" });
    const stale = { id: pin.id, deletedAt: "2026-11-06T09:00:00.000Z" };
    const result = mergeSnapshot({ pins: [pin], deleted: [] }, remoteOf([], [stale]), now);
    expect(result.pins).toEqual([pin]);
    expect(result.toDelete).toEqual([]);
    expect(result.deleted).toEqual([]);
    expect(result.snapshot.deleted).toEqual([]);
    expect(result.snapshot.pins.map((p) => p.id)).toEqual([pin.id]);
  });

  it("the uploaded snapshot never contains photo bytes", () => {
    const pin = at(t1, { photo: new Blob(["png"], { type: "image/png" }), photoHash: hashA });
    const result = mergeSnapshot({ pins: [pin], deleted: [] }, remoteOf([]), now);
    expect(result.snapshot.pins.every((p) => !("photo" in p))).toBe(true);
    expect(result.snapshot.pins[0]?.photoHash).toBe(hashA);
    expect(JSON.stringify(result.snapshot)).not.toContain('"photo":');
  });

  it("is stable: merging the result with itself changes nothing", () => {
    const shared = at(t1, { name: "Shared" });
    const local = [shared, at(t2, { name: "Mine", photo: new Blob(["x"]), photoHash: hashA })];
    const remote = remoteOf(
      [{ ...shared, name: "Shared edited", updatedAt: t3 }, at(t2, { name: "Theirs", photoHash: hashB })],
      [{ id: "gone", deletedAt: t3 }],
    );
    const first = mergeSnapshot({ pins: local, deleted: [] }, remote, now);
    const second = mergeSnapshot({ pins: first.pins, deleted: first.deleted }, first.snapshot, now);
    expect(second.toPut).toEqual([]);
    expect(second.toDelete).toEqual([]);
    expect(second.pins).toEqual(first.pins);
    expect(second.deleted).toEqual(first.deleted);
    expect(second.snapshot).toEqual(first.snapshot);
  });
});

describe("toSnapshot", () => {
  it("refuses a pin that has a photo but no hash", () => {
    expect(() => toSnapshot([at(t1, { photo: new Blob(["x"]), photoHash: null })], [])).toThrow();
  });
});

describe("parseSnapshot", () => {
  const snapshot = toSnapshot(
    [
      at(t1, { name: "Full", photoHash: hashA, pricePaid: { cents: 1500, currency: "USD" }, characters: ["Stitch"], setSize: 4 }),
      at(t2, { name: "Plain" }),
    ],
    [{ id: "gone", deletedAt: t3 }],
  );
  const text = JSON.stringify(snapshot);
  const withPins = (pins: readonly unknown[]): string => JSON.stringify({ ...snapshot, pins });
  const firstPin = snapshot.pins[0] as Record<string, unknown>;

  it("round-trips toSnapshot", () => {
    expect(parseSnapshot(text)).toEqual(snapshot);
  });

  it("returns null for broken JSON", () => {
    expect(parseSnapshot("{")).toBeNull();
  });

  it("returns null when pins is missing", () => {
    expect(parseSnapshot(JSON.stringify({ format: 1, deleted: [] }))).toBeNull();
  });

  it("returns null for a pin without an id", () => {
    const { id: _id, ...noId } = firstPin;
    expect(parseSnapshot(withPins([noId]))).toBeNull();
  });

  it("returns unsupported for a newer format", () => {
    expect(parseSnapshot(JSON.stringify({ format: 2, pins: "whatever" }))).toBe("unsupported");
  });

  it("returns null for anything that is not a format 1 object", () => {
    expect(parseSnapshot("null")).toBeNull();
    expect(parseSnapshot("[]")).toBeNull();
    expect(parseSnapshot(JSON.stringify({ format: "1", pins: [], deleted: [] }))).toBeNull();
    expect(parseSnapshot(JSON.stringify({ format: 1, pins: [] }))).toBeNull();
  });

  it("returns null for a pin with a wrong type in a required field", () => {
    expect(parseSnapshot(withPins([{ ...firstPin, name: 5 }]))).toBeNull();
    expect(parseSnapshot(withPins([{ ...firstPin, isOwned: "yes" }]))).toBeNull();
    expect(parseSnapshot(withPins([{ ...firstPin, updatedAt: "tomorrow" }]))).toBeNull();
    expect(parseSnapshot(withPins([{ ...firstPin, pricePaid: { cents: "15", currency: "USD" } }]))).toBeNull();
    expect(parseSnapshot(withPins([{ ...firstPin, condition: "battered" }]))).toBeNull();
    expect(parseSnapshot(withPins([{ ...firstPin, characters: [1] }]))).toBeNull();
    expect(parseSnapshot(withPins([{ ...firstPin, photoHash: "../../etc" }]))).toBeNull();
    expect(parseSnapshot(withPins(["not a pin"]))).toBeNull();
  });

  it("returns null for a malformed tombstone", () => {
    expect(parseSnapshot(JSON.stringify({ ...snapshot, deleted: [{ id: "x" }] }))).toBeNull();
    expect(parseSnapshot(JSON.stringify({ ...snapshot, deleted: [{ id: 1, deletedAt: t1 }] }))).toBeNull();
  });

  it("reads pins without setSize or photoHash as blank, like the repo does for old records", () => {
    const { setSize: _s, photoHash: _h, ...old } = firstPin;
    const parsed = parseSnapshot(withPins([old]));
    expect(parsed).not.toBeNull();
    expect(parsed).not.toBe("unsupported");
    const pin = (parsed as Snapshot).pins[0];
    expect(pin?.setSize).toBeNull();
    expect(pin?.photoHash).toBeNull();
  });

  it("leaves out fields it does not know", () => {
    const parsed = parseSnapshot(withPins([{ ...firstPin, photo: "bytes", extra: true }])) as Snapshot;
    expect(parsed.pins[0]).toEqual(snapshot.pins[0]);
  });
});
