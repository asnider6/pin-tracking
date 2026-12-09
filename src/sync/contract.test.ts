import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { newCode } from "../../worker/code";
import { d1Accounts } from "../../worker/d1Accounts";
import { defaultCaps, handle } from "../../worker/handler";
import { memoryBlobs } from "../../worker/test/memoryBlobs";
import { testDatabase } from "../../worker/test/sqlite";
import { newPin } from "../domain/pin";
import { openRepo } from "../storage/repo";
import { createApi, isSyncError } from "./api";
import { syncOnce } from "./engine";

/** The client against the real Worker handler (in-memory D1 and R2), so a mismatch in routes, headers or status codes shows up here. */
const NOW = new Date("2026-12-08T12:00:00.000Z");

const backend = (): typeof fetch => {
  const accounts = d1Accounts(testDatabase());
  const blobs = memoryBlobs();
  return async (input, init) =>
    handle(new Request(new URL(String(input), "https://pins.test"), init), {
      accounts,
      blobs,
      caps: defaultCaps,
      now: () => NOW,
      ip: "1.1.1.1",
    });
};

const jpeg = (text: string) => new Blob([text], { type: "image/jpeg" });

const device = async (fetcher: typeof fetch, token: string) => {
  const repo = await openRepo(`test-${crypto.randomUUID()}`);
  const api = createApi(fetcher, token);
  return { repo, api, sync: () => syncOnce({ repo, api, now: () => NOW, shrink: async (blob) => blob }) };
};

describe("sync client against the real Worker", () => {
  it("backs up pins and photos from one device and restores them on another signed in with the code", async () => {
    const fetcher = backend();
    const { code, token } = await createApi(fetcher, null).createAccount();
    const a = await device(fetcher, token);
    const stitch = newPin({ name: "Stitch", photo: jpeg("stitch-bytes"), updatedAt: "2026-12-01T10:00:00.000Z" });
    await a.repo.putPins([stitch, newPin({ name: "Plain", updatedAt: "2026-12-01T10:00:00.000Z" })]);
    expect(await a.sync()).toMatchObject({ ok: true });

    const secondToken = await createApi(fetcher, null).signIn(code);
    expect(secondToken).not.toBeNull();
    const b = await device(fetcher, secondToken ?? "");
    expect(await b.sync()).toMatchObject({ ok: true, changedLocally: true });

    const restored = (await b.repo.listPins()).find((pin) => pin.id === stitch.id);
    expect(await restored?.photo?.text()).toBe("stitch-bytes");
    expect((await b.repo.listPins()).map((pin) => pin.name).toSorted()).toEqual(["Plain", "Stitch"]);
  });

  it("keeps working on the second and third sync, as the etag moves on", async () => {
    const fetcher = backend();
    const { token } = await createApi(fetcher, null).createAccount();
    const a = await device(fetcher, token);
    await a.repo.putPins([newPin({ name: "One", updatedAt: "2026-12-01T10:00:00.000Z" })]);
    expect(await a.sync()).toMatchObject({ ok: true });
    await a.repo.putPins([newPin({ name: "Two", updatedAt: "2026-12-02T10:00:00.000Z" })]);
    expect(await a.sync()).toMatchObject({ ok: true });
    await a.repo.putPins([newPin({ name: "Three", updatedAt: "2026-12-03T10:00:00.000Z" })]);
    expect(await a.sync()).toMatchObject({ ok: true });
    expect((await a.api.getSnapshot()).etag).toBe('"v3"');
  });

  it("rejects a signed-out device's token, and a wrong code is null rather than an error", async () => {
    const fetcher = backend();
    const anonymous = createApi(fetcher, null);
    const { code, token } = await anonymous.createAccount();
    const signedIn = createApi(fetcher, token);
    await signedIn.signOut();
    const error = await signedIn.getSnapshot().then(
      () => null,
      (failure: unknown) => failure,
    );
    expect(isSyncError(error) && error.kind).toBe("signed-out");
    expect(code).not.toBe(newCode());
    expect(await anonymous.signIn(newCode())).toBeNull();
  });
});
