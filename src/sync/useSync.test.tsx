// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { newCode } from "../../worker/code";
import { d1Accounts } from "../../worker/d1Accounts";
import { defaultCaps, handle } from "../../worker/handler";
import { memoryBlobs } from "../../worker/test/memoryBlobs";
import { testDatabase } from "../../worker/test/sqlite";
import { newPin } from "../domain/pin";
import { openRepo, type Repo } from "../storage/repo";
import { useCollection } from "../ui/useCollection";
import { useSync } from "./useSync";

afterEach(cleanup);

/** The real Worker handler over an in-memory D1 and R2, so the hook and the server are tested together. */
type Controls = {
  offline: boolean;
  revoked: boolean;
  calls: number;
  snapshotPuts: number;
  snapshotGets: number;
  gate: Promise<void> | null;
};

const backend = () => {
  const accounts = d1Accounts(testDatabase());
  const blobs = memoryBlobs();
  const controls: Controls = { offline: false, revoked: false, calls: 0, snapshotPuts: 0, snapshotGets: 0, gate: null };
  const fetcher: typeof fetch = async (input, init) => {
    controls.calls += 1;
    if (controls.offline) throw new TypeError("Failed to fetch");
    const url = new URL(String(input), "https://pins.test");
    if (url.pathname === "/api/snapshot" && init?.method === "PUT") controls.snapshotPuts += 1;
    if (url.pathname === "/api/snapshot" && init?.method === undefined) {
      controls.snapshotGets += 1;
      await controls.gate;
    }
    if (controls.revoked && url.pathname !== "/api/sessions") return new Response(JSON.stringify({ error: "no" }), { status: 401 });
    return handle(new Request(url, init), { accounts, blobs, caps: defaultCaps, now: () => new Date(), ip: "1.1.1.1" });
  };
  return { fetcher, controls };
};

const mount = async (fetcher: typeof fetch, repo?: Repo) => {
  const used = repo ?? (await openRepo(`sync-${crypto.randomUUID()}`));
  const hook = renderHook(() => {
    const collection = useCollection(used);
    return { collection, sync: useSync(used, collection, { fetcher, debounceMs: 20 }) };
  });
  await waitFor(() => expect(hook.result.current.collection.loaded).toBe(true));
  await waitFor(() => expect(hook.result.current.sync.status).toBe("off"));
  return { ...hook, repo: used };
};

const jpeg = (text: string) => new Blob([text], { type: "image/jpeg" });
const pinNamed = (name: string, photo: Blob | null = null) => newPin({ name, photo });

describe("useSync", () => {
  it("is off, and makes no requests, until she turns it on", async () => {
    const { fetcher, controls } = backend();
    const { result } = await mount(fetcher);
    expect(result.current.sync).toMatchObject({ status: "off", code: null, message: null });
    expect(controls.calls).toBe(0);
  });

  it("turns on, gets a code, backs up what's there, then backs up a new pin within the debounce", async () => {
    const { fetcher, controls } = backend();
    const { result, repo } = await mount(fetcher);
    await act(() => result.current.collection.save(pinNamed("First")));
    await act(() => result.current.sync.turnOn());
    await waitFor(() => expect(result.current.sync.status).toBe("ok"));
    expect(result.current.sync.code?.split(" ")).toHaveLength(12);
    expect(await repo.getMeta("syncCode")).toBe(result.current.sync.code);
    expect(controls.snapshotPuts).toBe(1);
    expect(result.current.sync.pending).toBe(0);

    await act(() => result.current.collection.save(pinNamed("Second")));
    expect(result.current.sync.pending).toBe(1);
    await waitFor(() => expect(controls.snapshotPuts).toBe(2));
    await waitFor(() => expect(result.current.sync.pending).toBe(0));
    expect(result.current.sync.status).toBe("ok");
  });

  it("lets a second device sign in with the code and receive the pin and its photo", async () => {
    const { fetcher } = backend();
    const first = await mount(fetcher);
    await act(() => first.result.current.collection.save(pinNamed("Stitch", jpeg("stitch-bytes"))));
    await act(() => first.result.current.sync.turnOn());
    await waitFor(() => expect(first.result.current.sync.status).toBe("ok"));
    const code = first.result.current.sync.code ?? "";

    const second = await mount(fetcher);
    let answer: string | undefined;
    await act(async () => {
      answer = await second.result.current.sync.useCode(`  ${code.toUpperCase()}  `);
    });
    expect(answer).toBe("ok");
    await waitFor(() => expect(second.result.current.collection.pins.map((pin) => pin.name)).toEqual(["Stitch"]));
    await waitFor(() => expect(second.result.current.collection.pins[0]?.photo).not.toBeNull());
    expect(await second.result.current.collection.pins[0]?.photo?.text()).toBe("stitch-bytes");
  });

  it("rejects a code with a wrong word without asking the server, and says when no backup uses a code", async () => {
    const { fetcher, controls } = backend();
    const { result } = await mount(fetcher);
    const answer = (code: string) => act(() => result.current.sync.useCode(code));
    expect(await answer("abandon abandon")).toBe("bad-code");
    expect(await answer(newCode().split(" ").slice(0, 11).concat("zoo").join(" "))).toBe("bad-code");
    expect(controls.calls).toBe(0);
    expect(await answer(newCode())).toBe("unknown-code");
    expect(result.current.sync.status).toBe("off");
  });

  it("reports offline when the code can't be checked", async () => {
    const { fetcher, controls } = backend();
    const { result } = await mount(fetcher);
    controls.offline = true;
    expect(await act(() => result.current.sync.useCode(newCode()))).toBe("offline");
    expect(result.current.sync.status).toBe("off");
  });

  it("fails while offline, keeps what's waiting, and finishes when the connection returns", async () => {
    const { fetcher, controls } = backend();
    const { result } = await mount(fetcher);
    await act(() => result.current.sync.turnOn());
    await waitFor(() => expect(result.current.sync.status).toBe("ok"));
    controls.offline = true;
    await act(() => result.current.collection.save(pinNamed("Offline pin")));
    await waitFor(() => expect(result.current.sync.status).toBe("failed"));
    expect(result.current.sync.pending).toBe(1);
    expect(result.current.sync.message).toMatch(/offline/i);
    expect(result.current.collection.pins).toHaveLength(1);

    controls.offline = false;
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(result.current.sync.status).toBe("ok"));
    expect(result.current.sync.pending).toBe(0);
  });

  it("syncs again when the page becomes visible", async () => {
    const { fetcher, controls } = backend();
    const { result } = await mount(fetcher);
    await act(() => result.current.sync.turnOn());
    await waitFor(() => expect(result.current.sync.status).toBe("ok"));
    const before = controls.calls;
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(controls.calls).toBeGreaterThan(before));
  });

  it("never runs two syncs at once; a request during a run schedules exactly one more", async () => {
    const { fetcher, controls } = backend();
    const { result } = await mount(fetcher);
    await act(() => result.current.sync.turnOn());
    await waitFor(() => expect(result.current.sync.status).toBe("ok"));

    const before = controls.snapshotGets;
    const opener = { open: () => {} };
    controls.gate = new Promise<void>((resolve) => {
      opener.open = resolve;
    });
    const requests = [result.current.sync.syncNow(), result.current.sync.syncNow(), result.current.sync.syncNow()];
    await waitFor(() => expect(controls.snapshotGets).toBe(before + 1));
    opener.open();
    await act(() => Promise.all(requests));
    expect(controls.snapshotGets).toBe(before + 2);
    expect(result.current.sync.status).toBe("ok");
  });

  it("turns off with a server that already forgot the device, and clears the token and code", async () => {
    const { fetcher, controls } = backend();
    const { result, repo } = await mount(fetcher);
    await act(() => result.current.sync.turnOn());
    await waitFor(() => expect(result.current.sync.status).toBe("ok"));
    controls.revoked = true;
    await act(() => result.current.sync.turnOff());
    expect(result.current.sync).toMatchObject({ status: "off", code: null });
    expect(await repo.getMeta("syncToken")).toBe("");
    expect(await repo.getMeta("syncCode")).toBe("");
    expect(result.current.collection.pins).toHaveLength(0);
  });

  it("still turns off when the connection is down, and keeps her pins", async () => {
    const { fetcher, controls } = backend();
    const { result, repo } = await mount(fetcher);
    await act(() => result.current.collection.save(pinNamed("Keep me")));
    await act(() => result.current.sync.turnOn());
    await waitFor(() => expect(result.current.sync.status).toBe("ok"));
    controls.offline = true;
    await act(() => result.current.sync.turnOff());
    expect(result.current.sync.status).toBe("off");
    expect(await repo.getMeta("syncToken")).toBe("");
    expect((await repo.listPins()).map((pin) => pin.name)).toEqual(["Keep me"]);
  });

  it("goes off with the signed-out message when the server stops recognising the device", async () => {
    const { fetcher, controls } = backend();
    const { result, repo } = await mount(fetcher);
    await act(() => result.current.sync.turnOn());
    await waitFor(() => expect(result.current.sync.status).toBe("ok"));
    controls.revoked = true;
    await act(() => result.current.sync.syncNow());
    await waitFor(() => expect(result.current.sync.status).toBe("off"));
    expect(result.current.sync.message).toBe("This device was signed out of online backup. Enter your code to turn it back on.");
    expect(result.current.sync.code).toBeNull();
    expect(await repo.getMeta("syncToken")).toBe("");
  });

  it("picks up where it left off on the next launch, and syncs on load", async () => {
    const { fetcher, controls } = backend();
    const first = await mount(fetcher);
    await act(() => first.result.current.sync.turnOn());
    await waitFor(() => expect(first.result.current.sync.status).toBe("ok"));
    const code = first.result.current.sync.code;
    first.unmount();
    const before = controls.calls;

    const hook = renderHook(() => {
      const collection = useCollection(first.repo);
      return useSync(first.repo, collection, { fetcher, debounceMs: 20 });
    });
    await waitFor(() => expect(controls.calls).toBeGreaterThan(before));
    await waitFor(() => expect(hook.result.current.status).toBe("ok"));
    expect(hook.result.current.code).toBe(code);
    expect(hook.result.current.lastSyncedAt).not.toBeNull();
  });
});
