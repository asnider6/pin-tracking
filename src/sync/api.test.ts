import { describe, expect, it, vi } from "vitest";
import { createApi, isSyncError } from "./api";

const TOKEN = "t".repeat(43);
const HASH = "a".repeat(64);

const reply = (status: number, body: BodyInit | null = null, headers: Record<string, string> = {}) =>
  new Response(body, { status, headers });

const apiWith = (respond: (request: Request) => Response | Promise<Response>, token: string | null = TOKEN) => {
  const seen: Request[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(new URL(String(input), "https://pins.test"), init);
    seen.push(request);
    return respond(request);
  });
  return { api: createApi(fetcher as unknown as typeof fetch, token), seen };
};

const failure = async (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => error,
  );

describe("createApi", () => {
  it("sends the bearer token", async () => {
    const { api, seen } = apiWith(() => reply(200, "{}", { ETag: '"v1"' }));
    await api.getSnapshot();
    expect(seen[0]?.headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
  });

  it("creates an account and returns the code and token", async () => {
    const { api, seen } = apiWith(() => reply(201, JSON.stringify({ code: "a b c", token: "tok" })), null);
    expect(await api.createAccount()).toEqual({ code: "a b c", token: "tok" });
    expect(seen[0]?.method).toBe("POST");
    expect(new URL(seen[0]!.url).pathname).toBe("/api/accounts");
    expect(seen[0]?.headers.get("Authorization")).toBeNull();
  });

  it("signs in with a code and returns the token, or null on 401", async () => {
    const good = apiWith(() => reply(201, JSON.stringify({ token: "tok" })), null);
    expect(await good.api.signIn("some code")).toBe("tok");
    expect(await good.seen[0]?.json()).toEqual({ code: "some code" });
    const bad = apiWith(() => reply(401, JSON.stringify({ error: "No backup uses that code." })), null);
    expect(await bad.api.signIn("some code")).toBeNull();
  });

  it("signs out", async () => {
    const { api, seen } = apiWith(() => reply(204));
    await api.signOut();
    expect(seen[0]?.method).toBe("DELETE");
    expect(new URL(seen[0]!.url).pathname).toBe("/api/sessions/current");
  });

  it("reads a snapshot with its etag, and an empty one on 404", async () => {
    const found = apiWith(() => reply(200, '{"format":1}', { ETag: '"v3"' }));
    expect(await found.api.getSnapshot()).toEqual({ text: '{"format":1}', etag: '"v3"' });
    const none = apiWith(() => reply(404, JSON.stringify({ error: "x" }), { ETag: '"v0"' }));
    expect(await none.api.getSnapshot()).toEqual({ text: null, etag: '"v0"' });
  });

  it("puts a snapshot with If-Match and returns the new etag", async () => {
    const { api, seen } = apiWith(() => reply(200, JSON.stringify({ etag: '"v4"' }), { ETag: '"v4"' }));
    expect(await api.putSnapshot("body", '"v3"')).toEqual({ ok: true, etag: '"v4"' });
    expect(seen[0]?.method).toBe("PUT");
    expect(seen[0]?.headers.get("If-Match")).toBe('"v3"');
    expect(await seen[0]?.text()).toBe("body");
  });

  it("reports a 412 as a conflict, not an error", async () => {
    const { api } = apiWith(() => reply(412, JSON.stringify({ error: "changed" })));
    expect(await api.putSnapshot("body", '"v3"')).toEqual({ ok: false, conflict: true });
  });

  it("asks which photos are missing", async () => {
    const { api, seen } = apiWith(() => reply(200, JSON.stringify({ missing: [HASH] })));
    expect(await api.missingPhotos([HASH, "b".repeat(64)])).toEqual([HASH]);
    expect(await seen[0]?.json()).toEqual({ hashes: [HASH, "b".repeat(64)] });
  });

  it("asks about photos in batches of 500", async () => {
    const hashes = Array.from({ length: 1200 }, (_, index) => index.toString(16).padStart(64, "0"));
    const { api, seen } = apiWith(async (request) =>
      reply(200, JSON.stringify({ missing: ((await request.json()) as { hashes: string[] }).hashes.slice(0, 1) })),
    );
    expect(await api.missingPhotos(hashes)).toHaveLength(3);
    expect(seen).toHaveLength(3);
  });

  it("uploads a photo keeping its type", async () => {
    const { api, seen } = apiWith(() => reply(201));
    await api.putPhoto(HASH, new Blob(["abc"], { type: "image/jpeg" }));
    expect(seen[0]?.method).toBe("PUT");
    expect(new URL(seen[0]!.url).pathname).toBe(`/api/photos/${HASH}`);
    expect(seen[0]?.headers.get("Content-Type")).toBe("image/jpeg");
    expect(await seen[0]?.text()).toBe("abc");
  });

  it("downloads a photo, or null on 404", async () => {
    const found = apiWith(() => reply(200, "abc", { "Content-Type": "image/jpeg" }));
    const blob = await found.api.getPhoto(HASH);
    expect(blob?.type).toBe("image/jpeg");
    expect(await blob?.text()).toBe("abc");
    const none = apiWith(() => reply(404, JSON.stringify({ error: "x" })));
    expect(await none.api.getPhoto(HASH)).toBeNull();
  });

  it("strips a weak validator prefix a proxy may add to the etag", async () => {
    const { api } = apiWith(() => reply(200, "{}", { ETag: 'W/"v3"' }));
    expect(await api.getSnapshot()).toEqual({ text: "{}", etag: '"v3"' });
  });

  it("maps a connection that drops mid-download to offline", async () => {
    const dropping = () =>
      new Response(new ReadableStream({ pull: (controller) => controller.error(new TypeError("network lost")) }), {
        status: 200,
        headers: { ETag: '"v1"' },
      });
    const { api } = apiWith(dropping);
    expect(await failure(api.getSnapshot())).toMatchObject({ kind: "offline" });
    expect(await failure(api.getPhoto(HASH))).toMatchObject({ kind: "offline" });
  });

  it("maps a rejected fetch to offline", async () => {
    const api = createApi((() => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch, TOKEN);
    expect(await failure(api.getSnapshot())).toMatchObject({ kind: "offline" });
  });

  it("maps 401 to signed-out", async () => {
    const { api } = apiWith(() => reply(401, JSON.stringify({ error: "Please sign in again." })));
    expect(await failure(api.getSnapshot())).toMatchObject({ kind: "signed-out" });
    expect(await failure(api.putPhoto(HASH, new Blob(["x"])))).toMatchObject({ kind: "signed-out" });
  });

  it("maps other failures to server, carrying the server's message", async () => {
    const { api } = apiWith(() => reply(429, JSON.stringify({ error: "Too many changes backed up today. Try again tomorrow." })));
    const error = await failure(api.putPhoto(HASH, new Blob(["x"])));
    expect(error).toMatchObject({ kind: "server", message: "Too many changes backed up today. Try again tomorrow." });
    expect(isSyncError(error)).toBe(true);
  });

  it("falls back to a plain message when the server's reply isn't JSON", async () => {
    const { api } = apiWith(() => reply(502, "<html>bad gateway</html>"));
    expect(await failure(api.getSnapshot())).toMatchObject({ kind: "server", message: expect.stringContaining("502") });
  });
});
