import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { newPin, type Pin } from "../domain/pin";
import { parseSnapshot, toSnapshot } from "../domain/snapshot";
import { sha256Hex } from "../storage/hash";
import { openRepo, type Repo } from "../storage/repo";
import { syncError, type SyncApi } from "./api";
import { readsBack, syncOnce } from "./engine";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const MIB = 1_048_576;
const jpeg = (text: string) => new Blob([text], { type: "image/jpeg" });
const hashOf = async (text: string) => sha256Hex(await jpeg(text).arrayBuffer());

// ---- A fake server holding the state the Worker would hold, shared by every "device".

type Server = {
  snapshot: string | null;
  version: number;
  readonly photos: Map<string, Blob>;
  /** Runs just before each snapshot upload is judged, so a test can play another device's write. */
  beforePut: (server: Server) => void;
  puts: number;
};

const newServer = (): Server => ({ snapshot: null, version: 0, photos: new Map(), beforePut: () => undefined, puts: 0 });

const etag = (server: Server) => `"v${server.version}"`;

const apiFor = (server: Server): SyncApi => ({
  createAccount: async () => ({ code: "unused", token: "unused" }),
  signIn: async () => "unused",
  signOut: async () => undefined,
  getSnapshot: async () => ({ text: server.version > 0 ? server.snapshot : null, etag: etag(server) }),
  putSnapshot: async (text, sent) => {
    server.puts += 1;
    server.beforePut(server);
    if (sent !== etag(server)) return { ok: false, conflict: true };
    server.snapshot = text;
    server.version += 1;
    return { ok: true, etag: etag(server) };
  },
  missingPhotos: async (hashes) => hashes.filter((hash) => !server.photos.has(hash)),
  putPhoto: async (hash, blob) => {
    server.photos.set(hash, blob);
  },
  getPhoto: async (hash) => server.photos.get(hash) ?? null,
});

/** The same server, but one call throws the given error. */
const failing = (api: SyncApi, method: keyof SyncApi, error = syncError("offline")): SyncApi => ({
  ...api,
  [method]: () => Promise.reject(error),
});

const serverPins = (server: Server) => {
  const parsed = server.snapshot === null ? null : parseSnapshot(server.snapshot);
  return parsed === null || parsed === "unsupported" ? [] : parsed.pins;
};

// ---- Devices

const identityShrink = async (blob: Blob) => blob;
const device = async (server: Server, shrink: (blob: Blob) => Promise<Blob | null> = identityShrink) => {
  const repo = await openRepo(`test-${crypto.randomUUID()}`);
  return { repo, sync: (api: SyncApi = apiFor(server), using: Repo = repo) => syncOnce({ repo: using, api, now: () => NOW, shrink }) };
};

const summary = async (repo: Repo) =>
  (await repo.listPins())
    .map((pin) => ({ id: pin.id, name: pin.name, hash: pin.photoHash, photoBytes: pin.photo?.size ?? null }))
    .toSorted((a, b) => a.id.localeCompare(b.id));

const pin = (name: string, partial: Partial<Pin> = {}) => newPin({ name, updatedAt: "2026-12-01T10:00:00.000Z", ...partial });

describe("syncOnce", () => {
  it("uploads everything on a first sync, and a second device downloads it, photos included", async () => {
    const server = newServer();
    const a = await device(server);
    const withPhoto = pin("Stitch", { photo: jpeg("stitch-bytes") });
    await a.repo.putPins([withPhoto, pin("Plain")]);

    const first = await a.sync();
    expect(first).toEqual({ ok: true, syncedAt: NOW.toISOString(), changedLocally: false, skippedPhotos: 0 });
    expect(
      serverPins(server)
        .map((p) => p.name)
        .toSorted(),
    ).toEqual(["Plain", "Stitch"]);
    expect(await a.repo.getMeta("lastSyncedAt")).toBe(NOW.toISOString());

    const b = await device(server);
    const second = await b.sync();
    expect(second).toMatchObject({ ok: true, changedLocally: true });
    const copied = (await b.repo.listPins()).find((p) => p.id === withPhoto.id);
    expect(await copied?.photo?.text()).toBe("stitch-bytes");
    expect(copied?.updatedAt).toBe(withPhoto.updatedAt);
    expect((await b.repo.listPins()).map((p) => p.name).toSorted()).toEqual(["Plain", "Stitch"]);
  });

  it("gives two devices that each had their own pins the union on both", async () => {
    const server = newServer();
    const a = await device(server);
    const b = await device(server);
    await a.repo.putPins([pin("From A")]);
    await b.repo.putPins([pin("From B")]);

    await a.sync();
    await b.sync();
    await a.sync();

    const names = async (repo: Repo) => (await repo.listPins()).map((p) => p.name).toSorted();
    expect(await names(a.repo)).toEqual(["From A", "From B"]);
    expect(await names(b.repo)).toEqual(["From A", "From B"]);
    expect(serverPins(server)).toHaveLength(2);
  });

  it("moves a pin deleted on one device to the other device's deleted list", async () => {
    const server = newServer();
    const a = await device(server);
    const b = await device(server);
    const doomed = pin("Doomed");
    await a.repo.putPins([doomed]);
    await a.sync();
    await b.sync();

    await a.repo.deletePins([{ id: doomed.id, deletedAt: "2026-12-05T10:00:00.000Z" }]);
    await a.sync();
    const outcome = await b.sync();

    expect(outcome).toMatchObject({ ok: true, changedLocally: true });
    expect(await b.repo.listPins()).toEqual([]);
    expect((await b.repo.listDeleted()).map((entry) => [entry.pin.id, entry.deletedAt])).toEqual([[doomed.id, "2026-12-05T10:00:00.000Z"]]);
  });

  it("re-merges and retries after a conflict, and both devices' edits survive", async () => {
    const server = newServer();
    const a = await device(server);
    await a.repo.putPins([pin("From A")]);
    // Another device uploads after A has read the snapshot but before A's upload lands.
    server.beforePut = (current) => {
      server.beforePut = () => undefined;
      current.snapshot = JSON.stringify(toSnapshot([pin("From B")], []));
      current.version += 1;
    };

    const outcome = await a.sync();

    expect(outcome).toMatchObject({ ok: true });
    expect(server.puts).toBe(2); // the stale upload, then the retry
    const names = (await a.repo.listPins()).map((p) => p.name).toSorted();
    expect(names).toEqual(["From A", "From B"]);
    expect(
      serverPins(server)
        .map((p) => p.name)
        .toSorted(),
    ).toEqual(["From A", "From B"]);
  });

  it("gives up after 3 conflicts with reason server, leaving lastSyncedAt alone", async () => {
    const server = newServer();
    const a = await device(server);
    await a.repo.putPins([pin("Mine")]);
    server.beforePut = (current) => {
      current.version += 1;
    };

    const outcome = await a.sync();

    expect(outcome).toMatchObject({ ok: false, reason: "server" });
    expect(server.puts).toBe(3);
    expect(await a.repo.getMeta("lastSyncedAt")).toBeNull();
  });

  describe("the outgoing snapshot", () => {
    it("is only sent when it parses back", () => {
      const good = JSON.stringify({ format: 1, pins: [], deleted: [] });
      expect(readsBack(good)).toBe(true);
      expect(readsBack("{not json")).toBe(false);
      expect(readsBack(JSON.stringify({ format: 1, pins: [{ id: "x" }], deleted: [] }))).toBe(false);
      expect(readsBack(JSON.stringify({ format: 2, pins: [], deleted: [] }))).toBe(false);
    });

    it("is not uploaded when a pin would make it unreadable", async () => {
      const server = newServer();
      const a = await device(server);
      await a.repo.putPins([pin("Bad", { updatedAt: "not a time" })]);

      const outcome = await a.sync();

      expect(outcome).toMatchObject({ ok: false, reason: "server", message: expect.stringContaining("nothing was sent") });
      expect(server.puts).toBe(0);
      expect(server.snapshot).toBeNull();
    });
  });

  describe("when the connection fails", () => {
    // Step 3 reads the snapshot, 5 asks for missing photos, 6 uploads the snapshot, 7 downloads photos.
    const steps = [
      ["3", "getSnapshot"],
      ["5", "missingPhotos"],
      ["5b", "putPhoto"],
      ["6", "putSnapshot"],
      ["7", "getPhoto"],
    ] as const;

    it.each(steps)("at step %s leaves local pins, photos and lastSyncedAt unchanged", async (_step, method) => {
      const server = newServer();
      const seed = await device(server);
      const shared = pin("Shared", { photo: jpeg("shared-bytes") });
      await seed.repo.putPins([shared]);
      await seed.sync();

      // This device already has the shared pin but not its photo, and has a new pin with a photo of its own.
      const local = await device(server);
      await local.repo.putPins([
        { ...shared, photo: null, photoHash: await hashOf("shared-bytes") },
        pin("New", { photo: jpeg("new-bytes") }),
      ]);
      await local.repo.setMeta("lastSyncedAt", "2026-12-01T00:00:00.000Z");
      const before = await summary(local.repo);

      const outcome = await local.sync(failing(apiFor(server), method));

      expect(outcome).toMatchObject({ ok: false, reason: "offline" });
      expect(await summary(local.repo)).toEqual(before);
      expect(await local.repo.getMeta("lastSyncedAt")).toBe("2026-12-01T00:00:00.000Z");
    });

    it("keeps the photos that arrived before the connection dropped", async () => {
      const server = newServer();
      const seed = await device(server);
      const names = ["One", "Two", "Three", "Four", "Five"];
      await seed.repo.putPins(names.map((name) => pin(name, { photo: jpeg(`${name}-bytes`) })));
      await seed.sync();

      const fresh = await device(server);
      const base = apiFor(server);
      const served = { count: 0 };
      const dropping: SyncApi = {
        ...base,
        getPhoto: async (hash) => {
          served.count += 1;
          if (served.count === 3) throw syncError("offline");
          return base.getPhoto(hash);
        },
      };

      expect(await fresh.sync(dropping)).toMatchObject({ ok: false, reason: "offline" });
      expect((await fresh.repo.listPins()).filter((p) => p.photo !== null)).toHaveLength(2);

      expect(await fresh.sync()).toMatchObject({ ok: true, changedLocally: true });
      expect((await fresh.repo.listPins()).filter((p) => p.photo !== null)).toHaveLength(5);
    });

    it("reports a 401 as signed-out", async () => {
      const server = newServer();
      const a = await device(server);
      await a.repo.putPins([pin("Mine")]);
      expect(await a.sync(failing(apiFor(server), "getSnapshot", syncError("signed-out")))).toMatchObject({
        ok: false,
        reason: "signed-out",
      });
    });

    it("carries the server's message on a server failure", async () => {
      const server = newServer();
      const a = await device(server);
      const outcome = await a.sync(failing(apiFor(server), "getSnapshot", syncError("server", "Too many changes backed up today.")));
      expect(outcome).toEqual({ ok: false, reason: "server", message: "Too many changes backed up today." });
    });
  });

  it("keeps a photo that is missing on the server pending, and it arrives on a later sync", async () => {
    const server = newServer();
    const a = await device(server);
    const b = await device(server);
    const stitch = pin("Stitch", { photo: jpeg("stitch-bytes") });
    await a.repo.putPins([stitch]);
    await a.sync();
    server.photos.clear(); // the object never made it to R2

    expect(await b.sync()).toMatchObject({ ok: true });
    const pending = (await b.repo.listPins())[0];
    expect(pending?.photo).toBeNull();
    expect(pending?.photoHash).toBe(await hashOf("stitch-bytes"));

    await a.sync(); // the uploader's missing-photos check sends it again
    await b.sync();
    expect(await (await b.repo.listPins())[0]?.photo?.text()).toBe("stitch-bytes");
  });

  describe("photos over 1 MiB", () => {
    const big = () => new Blob([new Uint8Array(MIB + 1)], { type: "image/jpeg" });

    it("shrinks them and replaces them locally before uploading, keeping updatedAt", async () => {
      const server = newServer();
      const a = await device(server, async () => jpeg("small"));
      const original = pin("Big", { photo: big() });
      await a.repo.putPins([original]);

      const outcome = await a.sync();

      expect(outcome).toMatchObject({ ok: true, skippedPhotos: 0 });
      const stored = (await a.repo.listPins())[0];
      expect(await stored?.photo?.text()).toBe("small");
      expect(stored?.photoHash).toBe(await hashOf("small"));
      expect(stored?.updatedAt).toBe(original.updatedAt);
      expect([...server.photos.keys()]).toEqual([await hashOf("small")]);
      expect(serverPins(server)[0]?.photoHash).toBe(await hashOf("small"));
    });

    it("skips and counts one that can't be shrunk, still backing up the pin", async () => {
      const server = newServer();
      const a = await device(server, async () => null);
      await a.repo.putPins([pin("Big", { photo: big() })]);

      const outcome = await a.sync();

      expect(outcome).toMatchObject({ ok: true, skippedPhotos: 1 });
      expect(server.photos.size).toBe(0);
      expect(serverPins(server).map((p) => p.name)).toEqual(["Big"]);
      expect((await a.repo.listPins())[0]?.photo?.size).toBe(MIB + 1);
    });
  });

  it("shrinks photos one at a time, to keep memory low on a phone", async () => {
    const server = newServer();
    const running = { now: 0, most: 0 };
    const a = await device(server, async () => {
      running.now += 1;
      running.most = Math.max(running.most, running.now);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running.now -= 1;
      return jpeg("small");
    });
    const big = () => new Blob([new Uint8Array(MIB + 1)], { type: "image/jpeg" });
    await a.repo.putPins([pin("One", { photo: big() }), pin("Two", { photo: big() })]);

    expect(await a.sync()).toMatchObject({ ok: true });
    expect(running.most).toBe(1);
  });

  it("stops with reason unsupported on a snapshot from a newer app, and changes nothing", async () => {
    const server = newServer();
    server.snapshot = JSON.stringify({ format: 2, pins: [], deleted: [] });
    server.version = 4;
    const a = await device(server);
    await a.repo.putPins([pin("Mine")]);
    const before = await summary(a.repo);

    const outcome = await a.sync();

    expect(outcome).toMatchObject({ ok: false, reason: "unsupported" });
    expect(server.puts).toBe(0);
    expect(server.snapshot).toBe(JSON.stringify({ format: 2, pins: [], deleted: [] }));
    expect(await summary(a.repo)).toEqual(before);
    expect(await a.repo.getMeta("lastSyncedAt")).toBeNull();
  });

  it("stops with reason unreadable on a malformed snapshot, and changes nothing", async () => {
    const server = newServer();
    server.snapshot = "not json";
    server.version = 2;
    const a = await device(server);
    await a.repo.putPins([pin("Mine")]);
    const before = await summary(a.repo);

    const outcome = await a.sync();

    expect(outcome).toMatchObject({ ok: false, reason: "unreadable" });
    expect(server.puts).toBe(0);
    expect(server.snapshot).toBe("not json");
    expect(await summary(a.repo)).toEqual(before);
    expect(await a.repo.getMeta("lastSyncedAt")).toBeNull();
  });

  it("fills in a missing photo hash before uploading", async () => {
    const server = newServer();
    const a = await device(server);
    await a.repo.putPins([pin("Stitch", { photo: jpeg("stitch-bytes") })]);
    expect(await a.sync()).toMatchObject({ ok: true });
    expect(serverPins(server)[0]?.photoHash).toBe(await hashOf("stitch-bytes"));
  });

  describe("a photo the server won't take", () => {
    const refusing = (server: Server) => failing(apiFor(server), "putPhoto", syncError("server", "Too many changes backed up today."));

    it("still backs up the pins and counts the photo, keeping the pin's photo hash", async () => {
      const server = newServer();
      const a = await device(server);
      await a.repo.putPins([pin("Stitch", { photo: jpeg("stitch-bytes") })]);

      const outcome = await a.sync(refusing(server));

      expect(outcome).toMatchObject({ ok: true, skippedPhotos: 1 });
      expect(serverPins(server).map((p) => [p.name, p.photoHash])).toEqual([["Stitch", await hashOf("stitch-bytes")]]);
      expect((await a.repo.listPins())[0]?.photoHash).toBe(await hashOf("stitch-bytes"));
      expect(await a.repo.getMeta("lastSyncedAt")).toBe(NOW.toISOString());
    });

    it("sends the photo on a later sync", async () => {
      const server = newServer();
      const a = await device(server);
      await a.repo.putPins([pin("Stitch", { photo: jpeg("stitch-bytes") })]);
      await a.sync(refusing(server));

      expect(await a.sync()).toMatchObject({ ok: true, skippedPhotos: 0 });
      expect([...server.photos.keys()]).toEqual([await hashOf("stitch-bytes")]);
    });

    it("lets another device wait for the photo without the pin flip-flopping between them", async () => {
      const server = newServer();
      const a = await device(server);
      const b = await device(server);
      await a.repo.putPins([pin("Stitch", { photo: jpeg("stitch-bytes") })]);
      await a.sync(refusing(server));

      await b.sync();
      expect((await b.repo.listPins())[0]).toMatchObject({ name: "Stitch", photo: null, photoHash: await hashOf("stitch-bytes") });

      await a.sync(); // the photo finally goes up
      await b.sync();
      expect(await (await b.repo.listPins())[0]?.photo?.text()).toBe("stitch-bytes");

      const puts = server.puts;
      await a.sync();
      await b.sync();
      expect(server.puts).toBe(puts); // nothing keeps changing the snapshot
      expect(await (await a.repo.listPins())[0]?.photo?.text()).toBe("stitch-bytes");
    });

    it("keeps a pin's photo hash when it can't be shrunk, rather than publishing a version with no photo", async () => {
      const server = newServer();
      const a = await device(server, async () => null);
      const big = new Blob([new Uint8Array(MIB + 1)], { type: "image/jpeg" });
      await a.repo.putPins([pin("Big", { photo: big })]);
      await a.sync();

      expect(serverPins(server)[0]?.photoHash).toBe((await a.repo.listPins())[0]?.photoHash);
      expect(server.photos.size).toBe(0);
    });
  });

  describe("two devices with different photos for the same edit", () => {
    const big = () => new Blob([new Uint8Array(MIB + 1)], { type: "image/jpeg" });
    const photoOn = async (repo: Repo) => (await repo.listPins())[0]?.photo?.text();

    it("settles on a photo shrunk after another device started waiting for the original", async () => {
      const server = newServer();
      const shrinks = { yet: false };
      const a = await device(server, async () => (shrinks.yet ? jpeg("small") : null));
      const b = await device(server);
      await a.repo.putPins([pin("Big", { photo: big() })]);
      await a.sync(); // too big to send: its hash goes up, the photo stays on A
      await b.sync(); // B waits for a photo that will never arrive

      shrinks.yet = true;
      await a.sync(); // same updatedAt, new photo
      await b.sync();
      expect(await photoOn(b.repo)).toBe("small");

      const puts = server.puts;
      await a.sync();
      await b.sync();
      expect(server.puts).toBe(puts); // nothing keeps changing the snapshot
    });

    it("never drops a photo for one the server doesn't have, and still settles on one", async () => {
      const server = newServer();
      const a = await device(server);
      const b = await device(server);
      const [high, low] =
        (await hashOf("photo-one")) > (await hashOf("photo-two")) ? ["photo-one", "photo-two"] : ["photo-two", "photo-one"];
      const shared = pin("Stitch");
      await a.repo.putPins([{ ...shared, photo: jpeg(high) }]);
      await b.repo.putPins([{ ...shared, photo: jpeg(low) }]);

      await a.sync(failing(apiFor(server), "putPhoto", syncError("server", "Too many changes backed up today.")));
      await b.sync(); // A's photo outranks B's but isn't on the server: B keeps its own
      expect(await photoOn(b.repo)).toBe(low);

      await a.sync();
      await b.sync();
      expect(await photoOn(a.repo)).toBe(high);
      expect(await photoOn(b.repo)).toBe(high);

      const puts = server.puts;
      await a.sync();
      await b.sync();
      expect(server.puts).toBe(puts);
    });
  });

  it("doesn't upload the snapshot when nothing changed", async () => {
    const server = newServer();
    const a = await device(server);
    await a.repo.putPins([pin("Mine", { photo: jpeg("bytes") })]);
    await a.sync();
    expect(server.puts).toBe(1);

    expect(await a.sync()).toMatchObject({ ok: true, changedLocally: false });
    expect(server.puts).toBe(1);

    const b = await device(server);
    await b.sync(); // downloads; the merged snapshot equals what is online
    expect(server.puts).toBe(1);

    await a.repo.putPins([pin("Another")]);
    await a.sync();
    expect(server.puts).toBe(2);
  });

  describe("an edit made while a sync is running", () => {
    const LATER = "2026-12-08T11:59:00.000Z";
    /**
     * Plays the user's edit after the sync has listed pins and deletions but before it writes the merge: the sync reads
     * the deletions right after the pins, so this hooks that read, once.
     */
    const editingAfterRead = (repo: Repo, edit: () => Promise<void>): Repo => {
      const state = { done: false };
      return {
        ...repo,
        listDeleted: async () => {
          const deleted = await repo.listDeleted();
          if (!state.done) {
            state.done = true;
            await edit();
          }
          return deleted;
        },
      };
    };

    it("isn't overwritten by an older remote version", async () => {
      const server = newServer();
      const original = pin("Original");
      const other = await device(server);
      await other.repo.putPins([{ ...original, name: "Remote edit", updatedAt: "2026-12-05T10:00:00.000Z" }]);
      await other.sync();
      const a = await device(server);
      await a.repo.putPins([original]);

      await a.sync(
        apiFor(server),
        editingAfterRead(a.repo, () => a.repo.putPins([{ ...original, name: "My edit", updatedAt: LATER }])),
      );
      expect((await a.repo.listPins())[0]?.name).toBe("My edit");

      await a.sync(); // the next sync uploads it
      expect(serverPins(server)[0]?.name).toBe("My edit");
    });

    it("isn't deleted by another device's older deletion", async () => {
      const server = newServer();
      const original = pin("Original");
      server.snapshot = JSON.stringify(toSnapshot([], [{ id: original.id, deletedAt: "2026-12-05T10:00:00.000Z" }]));
      server.version = 1;
      const a = await device(server);
      await a.repo.putPins([original]);

      await a.sync(
        apiFor(server),
        editingAfterRead(a.repo, () => a.repo.putPins([{ ...original, name: "My edit", updatedAt: LATER }])),
      );

      expect((await a.repo.listPins()).map((p) => p.name)).toEqual(["My edit"]);
      expect(await a.repo.listDeleted()).toEqual([]);
    });

    it("ignores a downloaded photo that doesn't match its hash, and keeps it pending", async () => {
      const server = newServer();
      const seed = await device(server);
      const shared = pin("Shared", { photo: jpeg("shared-bytes") });
      await seed.repo.putPins([shared]);
      await seed.sync();
      const a = await device(server);
      const base = apiFor(server);
      const truncated: SyncApi = { ...base, getPhoto: async () => jpeg("shared-by") };

      const outcome = await a.sync(truncated);

      expect(outcome.ok).toBe(true);
      expect((await a.repo.listPins())[0]).toMatchObject({ photo: null, photoHash: await hashOf("shared-bytes") });

      await a.sync(); // the real photo arrives next time
      expect(await (await a.repo.listPins())[0]?.photo?.text()).toBe("shared-bytes");
    });

    it("isn't overwritten by a photo download", async () => {
      const server = newServer();
      const seed = await device(server);
      const shared = pin("Shared", { photo: jpeg("shared-bytes") });
      await seed.repo.putPins([shared]);
      await seed.sync();
      const a = await device(server);
      await a.repo.putPins([{ ...shared, photo: null, photoHash: await hashOf("shared-bytes") }]);
      const base = apiFor(server);
      const editing: SyncApi = {
        ...base,
        getPhoto: async (hash) => {
          const blob = await base.getPhoto(hash);
          await a.repo.putPins([{ ...shared, photo: null, photoHash: await hashOf("shared-bytes"), name: "My edit", updatedAt: LATER }]);
          return blob;
        },
      };

      await a.sync(editing);
      expect((await a.repo.listPins())[0]).toMatchObject({ name: "My edit", photo: null });

      await a.sync(); // the photo still arrives next time
      expect(await (await a.repo.listPins())[0]?.photo?.text()).toBe("shared-bytes");
    });

    it("isn't overwritten by a photo shrink", async () => {
      const server = newServer();
      const big = pin("Big", { photo: new Blob([new Uint8Array(MIB + 1)], { type: "image/jpeg" }) });
      const a = await device(server, async () => {
        await a.repo.putPins([{ ...big, name: "My edit", updatedAt: LATER }]);
        return jpeg("small");
      });
      await a.repo.putPins([big]);

      await a.sync();

      expect((await a.repo.listPins())[0]).toMatchObject({ name: "My edit", updatedAt: LATER });
    });
  });
});
