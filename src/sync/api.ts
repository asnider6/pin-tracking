/** The online backup API as the app sees it. Failures surface as SyncError, so the engine only has three kinds to handle. */

export type SyncErrorKind = "offline" | "signed-out" | "server";
export type SyncError = Error & { readonly kind: SyncErrorKind };

const DEFAULT_MESSAGES: Readonly<Record<SyncErrorKind, string>> = {
  offline: "You're offline.",
  "signed-out": "This device was signed out of online backup.",
  server: "Online backup had a problem. Try again later.",
};

export const syncError = (kind: SyncErrorKind, message: string = DEFAULT_MESSAGES[kind]): SyncError =>
  Object.assign(new Error(message), { name: "SyncError", kind });

export const isSyncError = (value: unknown): value is SyncError => value instanceof Error && value.name === "SyncError" && "kind" in value;

export type SnapshotReply = { readonly text: string | null; readonly etag: string };
export type PutSnapshotReply = { readonly ok: true; readonly etag: string } | { readonly ok: false; readonly conflict: true };

export type SyncApi = {
  readonly createAccount: () => Promise<{ readonly code: string; readonly token: string }>;
  /** The new device token, or null when no backup uses the code. */
  readonly signIn: (code: string) => Promise<string | null>;
  readonly signOut: () => Promise<void>;
  readonly getSnapshot: () => Promise<SnapshotReply>;
  readonly putSnapshot: (text: string, etag: string) => Promise<PutSnapshotReply>;
  /** The hashes the server doesn't hold yet. */
  readonly missingPhotos: (hashes: readonly string[]) => Promise<readonly string[]>;
  readonly putPhoto: (hash: string, blob: Blob) => Promise<void>;
  readonly getPhoto: (hash: string) => Promise<Blob | null>;
};

/** The server accepts at most this many hashes per missing-photos request. */
const MISSING_BATCH = 500;

const serverMessage = async (response: Response): Promise<string> => {
  const body: unknown = await response.json().catch(() => null);
  const message = typeof body === "object" && body !== null ? (body as Record<string, unknown>).error : undefined;
  return typeof message === "string" ? message : `Online backup had a problem (${response.status}). Try again later.`;
};

/** Turns any reply outside `accepted` into a SyncError. */
const checked = async (response: Response, accepted: readonly number[]): Promise<Response> => {
  if (accepted.includes(response.status)) return response;
  throw response.status === 401 ? syncError("signed-out") : syncError("server", await serverMessage(response));
};

/** A body that stops arriving partway is a lost connection, like a failed fetch. */
const readBody = <T>(read: () => Promise<T>): Promise<T> =>
  read().catch(() => {
    throw syncError("offline");
  });

/** A proxy may weaken an etag to W/"vN"; the server only recognises the plain form. */
const plainEtag = (etag: string): string => etag.replace(/^W\//, "");

const readJson = async (response: Response): Promise<unknown> =>
  response.json().catch(() => {
    throw syncError("server");
  });

const field = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[name] : undefined;

const stringField = (value: unknown, name: string): string => {
  const found = field(value, name);
  if (typeof found !== "string") throw syncError("server");
  return found;
};

const chunks = <T>(items: readonly T[], size: number): readonly (readonly T[])[] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

export const createApi = (fetcher: typeof fetch, token: string | null): SyncApi => {
  const send = (path: string, init: RequestInit = {}): Promise<Response> =>
    fetcher(path, {
      ...init,
      headers: { ...(token === null ? {} : { Authorization: `Bearer ${token}` }), ...init.headers },
    }).catch(() => {
      throw syncError("offline");
    });

  const sendJson = (method: string, path: string, body: unknown) =>
    send(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  return {
    createAccount: async () => {
      const body = await readJson(await checked(await sendJson("POST", "/api/accounts", {}), [201]));
      return { code: stringField(body, "code"), token: stringField(body, "token") };
    },
    signIn: async (code) => {
      const response = await sendJson("POST", "/api/sessions", { code });
      // A wrong code is a 401 here, not a signed-out device.
      return response.status === 401 ? null : stringField(await readJson(await checked(response, [201])), "token");
    },
    signOut: async () => {
      await checked(await send("/api/sessions/current", { method: "DELETE" }), [204]);
    },
    getSnapshot: async () => {
      const response = await checked(await send("/api/snapshot"), [200, 404]);
      const etag = response.headers.get("ETag");
      if (etag === null) throw syncError("server");
      return { text: response.status === 404 ? null : await readBody(() => response.text()), etag: plainEtag(etag) };
    },
    putSnapshot: async (text, etag) => {
      const response = await checked(
        await send("/api/snapshot", { method: "PUT", headers: { "If-Match": etag, "Content-Type": "application/json" }, body: text }),
        [200, 412],
      );
      return response.status === 412 ? { ok: false, conflict: true } : { ok: true, etag: stringField(await readJson(response), "etag") };
    },
    missingPhotos: async (hashes) => {
      const batches = await Promise.all(
        chunks(hashes, MISSING_BATCH).map(async (batch) => {
          const body = await readJson(await checked(await sendJson("POST", "/api/photos/missing", { hashes: batch }), [200]));
          const missing = field(body, "missing");
          if (!Array.isArray(missing)) throw syncError("server");
          return missing as readonly string[];
        }),
      );
      return batches.flat();
    },
    putPhoto: async (hash, blob) => {
      await checked(
        await send(`/api/photos/${hash}`, {
          method: "PUT",
          headers: { "Content-Type": blob.type || "application/octet-stream" },
          body: blob,
        }),
        [201],
      );
    },
    getPhoto: async (hash) => {
      const response = await checked(await send(`/api/photos/${hash}`), [200, 404]);
      return response.status === 404 ? null : readBody(() => response.blob());
    },
  };
};
