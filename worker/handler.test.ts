import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { d1Accounts } from "./d1Accounts";
import { type Caps, defaultCaps, handle } from "./handler";
import { memoryBlobs } from "./test/memoryBlobs";
import { testDatabase } from "./test/sqlite";

type Call = { method?: string; token?: string; body?: BodyInit; json?: unknown; headers?: Record<string, string>; ip?: string };

const server = (caps: Caps = defaultCaps, putDelayMs = 0) => {
  const db = testDatabase();
  const accounts = d1Accounts(db);
  const blobs = memoryBlobs(putDelayMs);
  let now = new Date("2026-12-07T12:00:00.000Z");
  const responses: Response[] = [];

  const call = async (path: string, { method = "GET", token, body, json, headers = {}, ip = "1.1.1.1" }: Call = {}) => {
    const request = new Request(`https://pins.test${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(json === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body: json === undefined ? body : JSON.stringify(json),
    });
    const response = await handle(request, { accounts, blobs, caps, now: () => now, ip });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    responses.push(response);
    return response;
  };

  const createAccount = async (ip = "1.1.1.1") => {
    const response = await call("/api/accounts", { method: "POST", json: {}, ip });
    expect(response.status).toBe(201);
    return (await response.json()) as { code: string; token: string };
  };

  const signIn = (code: string, ip = "1.1.1.1") => call("/api/sessions", { method: "POST", json: { code }, ip });

  const putSnapshot = (token: string, body: string, ifMatch?: string) =>
    call("/api/snapshot", { method: "PUT", token, body, headers: ifMatch === undefined ? {} : { "If-Match": ifMatch } });

  const putPhoto = (token: string, bytes: Uint8Array<ArrayBuffer>, hash = sha256(bytes)) =>
    call(`/api/photos/${hash}`, { method: "PUT", token, body: bytes, headers: { "Content-Type": "image/jpeg" } });

  return {
    accounts,
    blobs,
    call,
    createAccount,
    signIn,
    putSnapshot,
    putPhoto,
    responses,
    /** Makes an account look like one the first version of the server wrote (no snapshot key on record). */
    forgetSnapshotKey: (accountId: string) => db.prepare("UPDATE accounts SET snapshot_key = NULL WHERE id = ?").bind(accountId).run(),
    setNow: (date: string) => {
      now = new Date(date);
    },
  };
};

const sha256 = (bytes: Uint8Array<ArrayBuffer>) => createHash("sha256").update(bytes).digest("hex");
const errorOf = async (response: Response) => ((await response.json()) as { error: string }).error;
const unknownCode = `${"abandon ".repeat(11)}about`;

describe("accounts and sign-in", () => {
  it("signs in a second device with the code, and both devices read the same snapshot", async () => {
    const s = server();
    const { code, token } = await s.createAccount();
    expect(code.split(" ")).toHaveLength(12);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const signedIn = await s.signIn(`  ${code.toUpperCase()} `);
    expect(signedIn.status).toBe(201);
    const second = ((await signedIn.json()) as { token: string }).token;
    expect(second).not.toBe(token);

    expect((await s.putSnapshot(token, '{"pins":[1]}', '"v0"')).status).toBe(200);
    const fromFirst = await s.call("/api/snapshot", { token });
    const fromSecond = await s.call("/api/snapshot", { token: second });
    expect(await fromSecond.text()).toBe('{"pins":[1]}');
    expect(await fromFirst.text()).toBe('{"pins":[1]}');
    expect(fromSecond.headers.get("ETag")).toBe('"v1"');
  });

  it("answers an unknown code with 401, a malformed one with 400, and blocks an IP after 10 failures in an hour", async () => {
    const s = server();
    const { code } = await s.createAccount();

    const unknown = await s.signIn(unknownCode);
    expect(unknown.status).toBe(401);
    expect(await errorOf(unknown)).toBe("No backup uses that code.");

    expect((await s.signIn("apple banana")).status).toBe(400);
    expect((await s.signIn(`${"abandon ".repeat(11)}abandon`)).status).toBe(400);
    expect((await s.call("/api/sessions", { method: "POST", json: { code: 12 } })).status).toBe(400);
    expect((await s.call("/api/sessions", { method: "POST", body: "not json" })).status).toBe(400);

    for (let i = 1; i < 10; i++) expect((await s.signIn(unknownCode)).status).toBe(401);
    const blocked = await s.signIn(code);
    expect(blocked.status).toBe(429);
    expect(await errorOf(blocked)).toMatch(/\w/);

    expect((await s.signIn(code, "2.2.2.2")).status).toBe(201);
    s.setNow("2026-12-07T13:00:00.000Z");
    expect((await s.signIn(code)).status).toBe(201);
  });

  it("refuses the 5th account and a 4th creation from one IP in a day", async () => {
    const s = server();
    await s.createAccount("1.1.1.1");
    await s.createAccount("1.1.1.1");
    await s.createAccount("1.1.1.1");
    const fourthFromIp = await s.call("/api/accounts", { method: "POST", json: {}, ip: "1.1.1.1" });
    expect(fourthFromIp.status).toBe(429);

    await s.createAccount("2.2.2.2");
    const fifth = await s.call("/api/accounts", { method: "POST", json: {}, ip: "3.3.3.3" });
    expect(fifth.status).toBe(403);
    expect(await errorOf(fifth)).toMatch(/\w/);
    expect(await s.accounts.countAccounts()).toBe(4);

    s.setNow("2026-12-08T00:00:00.000Z");
    expect((await s.call("/api/accounts", { method: "POST", json: {}, ip: "1.1.1.1" })).status).toBe(403);
  });

  it("stores only hashes of codes and tokens", async () => {
    const s = server();
    const { code, token } = await s.createAccount();
    expect(await s.accounts.findByCodeHash(sha256(new TextEncoder().encode(code)))).not.toBeNull();
    expect(await s.accounts.findByTokenHash(sha256(new TextEncoder().encode(token)))).not.toBeNull();
    expect(await s.accounts.findByCodeHash(code)).toBeNull();
    expect(await s.accounts.findByTokenHash(token)).toBeNull();
  });

  it("signs out the current device only", async () => {
    const s = server();
    const { code, token } = await s.createAccount();
    const second = ((await (await s.signIn(code)).json()) as { token: string }).token;

    const signOut = await s.call("/api/sessions/current", { method: "DELETE", token });
    expect(signOut.status).toBe(204);

    const after = await s.call("/api/snapshot", { token });
    expect(after.status).toBe(401);
    expect(await errorOf(after)).toBe("Please sign in again.");
    expect((await s.call("/api/snapshot", { token: second })).status).toBe(404);
  });

  it("answers a missing, malformed or unknown token with the same 401", async () => {
    const s = server();
    const bodies = await Promise.all(
      [{}, { token: "made-up" }, { headers: { Authorization: "Basic abc" } }].map(async (options) => {
        const response = await s.call("/api/snapshot", options);
        expect(response.status).toBe(401);
        return response.text();
      }),
    );
    expect(new Set(bodies)).toEqual(new Set(['{"error":"Please sign in again."}']));
  });
});

describe("caps under simultaneous requests", () => {
  it("creates exactly 4 accounts when 10 creations arrive together, and refuses the rest with 403", async () => {
    const s = server();
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) => s.call("/api/accounts", { method: "POST", json: {}, ip: `10.0.0.${i}` })),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([201, 201, 201, 201, 403, 403, 403, 403, 403, 403]);
    expect(await s.accounts.countAccounts()).toBe(4);
  });

  it("stores no more photos than the cap when uploads arrive together", async () => {
    const s = server({ ...defaultCaps, maxPhotosPerAccount: 3 }, 20);
    const { token } = await s.createAccount();
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => s.putPhoto(token, new Uint8Array([i]))));
    expect(responses.filter((response) => response.status === 201)).toHaveLength(3);
    expect(responses.filter((response) => response.status === 403)).toHaveLength(7);
    expect(s.blobs.keys().filter((key) => key.includes("/photos/"))).toHaveLength(3);
  });
});

describe("a failed photo write", () => {
  it("leaves the photo listed as missing, so the next sync uploads it again", async () => {
    const db = testDatabase();
    const accounts = d1Accounts(db);
    const working = memoryBlobs();
    const failing = { ...working, put: () => Promise.reject(new Error("R2 down")) };
    const deps = (blobs: typeof working) => ({
      accounts,
      blobs,
      caps: defaultCaps,
      now: () => new Date("2026-12-07T12:00:00.000Z"),
      ip: "1.1.1.1",
    });
    const created = await handle(new Request("https://pins.test/api/accounts", { method: "POST", body: "{}" }), deps(working));
    const { token } = (await created.json()) as { token: string };
    const bytes = new Uint8Array([7, 7, 7]);
    const hash = sha256(bytes);
    const auth = { Authorization: `Bearer ${token}` };

    const errors: unknown[] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => errors.push(args);
    const put = await handle(
      new Request(`https://pins.test/api/photos/${hash}`, { method: "PUT", headers: auth, body: bytes }),
      deps(failing),
    );
    console.error = originalError;
    expect(put.status).toBe(500);
    expect(errors).toHaveLength(1);

    const missing = await handle(
      new Request("https://pins.test/api/photos/missing", { method: "POST", headers: auth, body: JSON.stringify({ hashes: [hash] }) }),
      deps(working),
    );
    expect(await missing.json()).toEqual({ missing: [hash] });
  });
});

describe("a photo row without its object", () => {
  it("a photo row without its object heals: GET returns 404, then missing lists the hash again", async () => {
    const s = server();
    const { token } = await s.createAccount();
    const accountId = (await s.accounts.findByTokenHash(sha256(new TextEncoder().encode(token))))!.id;
    const hash = "c".repeat(64);
    expect(await s.accounts.insertPhoto(accountId, hash, 3000)).toBe("added");

    const before = await s.call("/api/photos/missing", { method: "POST", token, json: { hashes: [hash] } });
    expect(await before.json()).toEqual({ missing: [] });

    expect((await s.call(`/api/photos/${hash}`, { token })).status).toBe(404);

    const after = await s.call("/api/photos/missing", { method: "POST", token, json: { hashes: [hash] } });
    expect(await after.json()).toEqual({ missing: [hash] });
  });
});

describe("snapshot", () => {
  it("starts empty, then moves on one version per write and refuses stale writes", async () => {
    const s = server();
    const { token } = await s.createAccount();

    const empty = await s.call("/api/snapshot", { token });
    expect(empty.status).toBe(404);
    expect(empty.headers.get("ETag")).toBe('"v0"');

    const first = await s.putSnapshot(token, '{"a":1}', '"v0"');
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ etag: '"v1"' });

    const stale = await s.putSnapshot(token, '{"a":2}', '"v0"');
    expect(stale.status).toBe(412);
    expect(await errorOf(stale)).toMatch(/\w/);

    const read = await s.call("/api/snapshot", { token });
    expect(read.status).toBe(200);
    expect(read.headers.get("ETag")).toBe('"v1"');
    expect(read.headers.get("Content-Type")).toBe("application/json");
    expect(await read.text()).toBe('{"a":1}');

    expect((await s.putSnapshot(token, '{"a":3}', "v1")).status).toBe(412);
    expect((await s.putSnapshot(token, '{"a":3}', '"v1"')).status).toBe(200);
  });

  it("needs If-Match and refuses a snapshot over 5,000,000 bytes", async () => {
    const s = server();
    const { token } = await s.createAccount();

    const noIfMatch = await s.putSnapshot(token, "{}");
    expect(noIfMatch.status).toBe(428);

    const tooBig = await s.putSnapshot(token, `"${"x".repeat(5_000_000)}"`, '"v0"');
    expect(tooBig.status).toBe(413);
    expect(await errorOf(tooBig)).toMatch(/\w/);

    expect((await s.putSnapshot(token, "x".repeat(5_000_000), '"v0"')).status).toBe(200);
  });

  it("never pairs a new version with the old snapshot while a write is still landing", async () => {
    const s = server(defaultCaps, 20);
    const { token } = await s.createAccount();
    expect((await s.putSnapshot(token, '{"n":1}', '"v0"')).status).toBe(200);

    const landing = s.putSnapshot(token, '{"n":2}', '"v1"');
    await new Promise((resolve) => setTimeout(resolve, 5));
    const during = await s.call("/api/snapshot", { token });
    expect([during.headers.get("ETag"), await during.text()]).toEqual(['"v1"', '{"n":1}']);

    expect((await landing).status).toBe(200);
    const after = await s.call("/api/snapshot", { token });
    expect([after.headers.get("ETag"), await after.text()]).toEqual(['"v2"', '{"n":2}']);
  });

  it("keeps the winner's snapshot when two devices write the same version at once", async () => {
    const s = server(defaultCaps, 20);
    const { token } = await s.createAccount();

    const [first, second] = await Promise.all([
      s.putSnapshot(token, '{"from":"phone"}', '"v0"'),
      s.putSnapshot(token, '{"from":"ipad"}', '"v0"'),
    ]);

    const winner = first.status === 200 ? '{"from":"phone"}' : '{"from":"ipad"}';
    expect([first.status, second.status].toSorted()).toEqual([200, 412]);
    expect(await (await s.call("/api/snapshot", { token })).text()).toBe(winner);
  });

  it("keeps one stored snapshot per account, not one per write", async () => {
    const s = server();
    const { token } = await s.createAccount();
    await s.putSnapshot(token, '{"n":1}', '"v0"');
    await s.putSnapshot(token, '{"n":2}', '"v1"');
    await s.putSnapshot(token, '{"n":3}', '"v0"'); // loses: stale
    await s.putSnapshot(token, '{"n":4}', '"v2"');
    expect(s.blobs.keys().filter((key) => key.includes("snapshot"))).toHaveLength(1);
  });

  it("still reads a snapshot stored by the first version of the server, and replaces it on the next write", async () => {
    const s = server();
    const { token } = await s.createAccount();
    expect((await s.putSnapshot(token, '{"n":1}', '"v0"')).status).toBe(200);
    const [account] = s.blobs.keys().filter((key) => key.includes("snapshot"));
    const accountId = account?.split("/")[1] ?? "";
    await s.blobs.put(`accounts/${accountId}/snapshot.json`, new TextEncoder().encode('{"old":true}').buffer, "application/json");
    await s.forgetSnapshotKey(accountId);
    await s.blobs.delete(account ?? "");

    expect(await (await s.call("/api/snapshot", { token })).text()).toBe('{"old":true}');
    expect((await s.putSnapshot(token, '{"n":2}', '"v1"')).status).toBe(200);
    expect(await (await s.call("/api/snapshot", { token })).text()).toBe('{"n":2}');
    expect(s.blobs.keys().filter((key) => key.includes("snapshot"))).toHaveLength(1);
  });

  it("keeps each account's snapshot to itself", async () => {
    const s = server();
    const a = await s.createAccount("1.1.1.1");
    const b = await s.createAccount("2.2.2.2");
    await s.putSnapshot(a.token, '{"who":"a"}', '"v0"');
    expect((await s.call("/api/snapshot", { token: b.token })).status).toBe(404);
  });
});

describe("photos", () => {
  const photo = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);

  it("stores a photo under its hash and serves it back with its type", async () => {
    const s = server();
    const { token } = await s.createAccount();
    const hash = sha256(photo);

    const stored = await s.putPhoto(token, photo);
    expect(stored.status).toBe(201);

    const read = await s.call(`/api/photos/${hash}`, { token });
    expect(read.status).toBe(200);
    expect(read.headers.get("Content-Type")).toBe("image/jpeg");
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(photo);
    expect((await s.call(`/api/photos/${"0".repeat(64)}`, { token })).status).toBe(404);
  });

  it("refuses bytes that don't match the hash, and photos over 1 MiB", async () => {
    const s = server();
    const { token } = await s.createAccount();

    const mismatch = await s.putPhoto(token, photo, "a".repeat(64));
    expect(mismatch.status).toBe(422);
    expect(await errorOf(mismatch)).toMatch(/\w/);

    const big = new Uint8Array(1_048_577);
    const tooBig = await s.putPhoto(token, big);
    expect(tooBig.status).toBe(413);
    expect((await s.putPhoto(token, new Uint8Array(1_048_576))).status).toBe(201);
    expect(s.blobs.keys().filter((key) => key.includes("/photos/"))).toHaveLength(1);
  });

  it("lists only the hashes it doesn't have", async () => {
    const s = server();
    const { token } = await s.createAccount();
    await s.putPhoto(token, photo);
    const unknown = "b".repeat(64);

    const response = await s.call("/api/photos/missing", { method: "POST", token, json: { hashes: [sha256(photo), unknown] } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ missing: [unknown] });

    const tooMany = Array.from({ length: 501 }, () => unknown);
    expect((await s.call("/api/photos/missing", { method: "POST", token, json: { hashes: tooMany } })).status).toBe(400);
    expect((await s.call("/api/photos/missing", { method: "POST", token, json: { hashes: ["xyz"] } })).status).toBe(400);
    expect((await s.call("/api/photos/missing", { method: "POST", token, json: {} })).status).toBe(400);
  });

  it("doesn't let one account read another's photo", async () => {
    const s = server();
    const a = await s.createAccount("1.1.1.1");
    const b = await s.createAccount("2.2.2.2");
    await s.putPhoto(a.token, photo);

    expect((await s.call(`/api/photos/${sha256(photo)}`, { token: b.token })).status).toBe(404);
    const missingForB = await s.call("/api/photos/missing", { method: "POST", token: b.token, json: { hashes: [sha256(photo)] } });
    expect(await missingForB.json()).toEqual({ missing: [sha256(photo)] });
  });

  it("refuses a new photo once the account has 3,000, but accepts one it already has", async () => {
    const s = server();
    const { token } = await s.createAccount();
    await s.putPhoto(token, photo);
    const accountId = (await s.accounts.findByTokenHash(sha256(new TextEncoder().encode(token))))!.id;
    for (let i = 1; i < 3000; i++) await s.accounts.insertPhoto(accountId, i.toString(16).padStart(64, "0"), 3000);

    const full = await s.putPhoto(token, new Uint8Array([9, 9, 9]));
    expect(full.status).toBe(403);
    expect(await errorOf(full)).toMatch(/\w/);
    expect((await s.putPhoto(token, photo)).status).toBe(201);
  });
});

describe("limits and routing", () => {
  it("refuses the 2,001st write in a UTC day, and allows writes again the next day", async () => {
    const s = server();
    const { token } = await s.createAccount();
    for (let version = 0; version < 2000; version++) {
      expect((await s.putSnapshot(token, "{}", `"v${version}"`)).status).toBe(200);
    }
    const over = await s.putSnapshot(token, "{}", '"v2000"');
    expect(over.status).toBe(429);
    expect(await errorOf(over)).toMatch(/\w/);
    expect((await s.putPhoto(token, new Uint8Array([1]))).status).toBe(429);

    s.setNow("2026-12-08T00:00:00.000Z");
    expect((await s.putSnapshot(token, "{}", '"v2000"')).status).toBe(200);
  });

  it("answers unknown /api paths and methods with a JSON 404, and never lets /api be cached", async () => {
    const s = server();
    const { token } = await s.createAccount();
    const nope = await s.call("/api/nope");
    expect(nope.status).toBe(404);
    expect(await errorOf(nope)).toMatch(/\w/);
    expect((await s.call("/api/accounts", { token })).status).toBe(404);
    expect((await s.call("/api/snapshot", { method: "POST", token })).status).toBe(404);
    expect((await s.call("/api/photos/xyz", { token })).status).toBe(404);

    expect(s.responses.length).toBeGreaterThan(4);
    s.responses.forEach((response) => expect(response.headers.get("Cache-Control")).toBe("no-store"));
  });
});
