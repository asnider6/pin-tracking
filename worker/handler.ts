import { isValidCode, newCode, newToken, normalizeCode, sha256Hex } from "./code";
import { type Account, type Accounts, type Blobs } from "./ports";

/** The online backup API. Every /api request comes here; see the route table at the bottom. */

export type Caps = {
  readonly maxAccounts: number;
  readonly maxSnapshotBytes: number;
  readonly maxPhotoBytes: number;
  readonly maxPhotosPerAccount: number;
  readonly maxWritesPerDay: number;
  readonly maxFailedSignInsPerHour: number;
  readonly maxAccountCreationsPerIpPerDay: number;
};

export const defaultCaps: Caps = {
  maxAccounts: 4,
  maxSnapshotBytes: 5_000_000,
  maxPhotoBytes: 1_048_576,
  maxPhotosPerAccount: 3_000,
  maxWritesPerDay: 2_000,
  maxFailedSignInsPerHour: 10,
  maxAccountCreationsPerIpPerDay: 3,
};

export type Deps = {
  readonly accounts: Accounts;
  readonly blobs: Blobs;
  readonly caps: Caps;
  readonly now: () => Date;
  readonly ip: string;
};

type Context = Deps & { readonly request: Request; readonly params: readonly string[] };
type SignedIn = Context & { readonly account: Account; readonly tokenHash: string };

/** Small JSON bodies (account, sign-in and missing-photo requests) never need more than this. */
const MAX_JSON_BYTES = 64 * 1024;
const MAX_MISSING_HASHES = 500;
const HASH = /^[0-9a-f]{64}$/;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif"]);

// --- Responses ---

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

const fail = (status: number, error: string, headers: Record<string, string> = {}): Response => json(status, { error }, headers);

const notFound = () => fail(404, "Not found.");
const signInAgain = () => fail(401, "Please sign in again.");
const badRequest = () => fail(400, "The request wasn't understood.");
const tooManyWrites = () => fail(429, "Too many changes backed up today. Try again tomorrow.");

const etagOf = (version: number) => `"v${version}"`;

const withNoStore = (response: Response): Response => {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, headers });
};

// --- Request helpers ---

const hourWindow = (date: Date) => date.toISOString().slice(0, 13);
const dayWindow = (date: Date) => date.toISOString().slice(0, 10);

/** The body's bytes, or null once it passes `max` (it stops reading there, so a huge upload is never held in memory). */
const readBody = async (request: Request, max: number): Promise<ArrayBuffer | null> => {
  const declared = Number(request.headers.get("Content-Length") ?? 0);
  if (declared > max) return null;
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const step = async (chunks: readonly Uint8Array<ArrayBuffer>[], size: number): Promise<ArrayBuffer | null> => {
    const { done, value } = await reader.read();
    if (done) return new Blob([...chunks]).arrayBuffer();
    const next = size + value.byteLength;
    if (next > max) {
      await reader.cancel();
      return null;
    }
    return step([...chunks, value], next);
  };
  return step([], 0);
};

type JsonBody = { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly response: Response };

const readJson = async (request: Request): Promise<JsonBody> => {
  const bytes = await readBody(request, MAX_JSON_BYTES);
  if (!bytes) return { ok: false, response: fail(413, "The request is too big.") };
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { ok: false, response: badRequest() };
  }
};

const field = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>)[name] : undefined;

const bearerToken = (request: Request): string | null =>
  /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? null;

const signedIn =
  (run: (context: SignedIn) => Promise<Response>) =>
  async (context: Context): Promise<Response> => {
    const token = bearerToken(context.request);
    if (!token) return signInAgain();
    const tokenHash = await sha256Hex(token);
    const account = await context.accounts.findByTokenHash(tokenHash);
    return account ? run({ ...context, account, tokenHash }) : signInAgain();
  };

const countWrite = ({ accounts, account, caps, now }: SignedIn) =>
  accounts.bump(`writes:${account.id}`, dayWindow(now()), caps.maxWritesPerDay);

/** Where the first version of the server kept an account's only snapshot. Read (and then removed) for accounts it wrote. */
const legacySnapshotKey = (accountId: string) => `accounts/${accountId}/snapshot.json`;
/** Every write gets its own object, so two devices writing at once never overwrite each other's before the version decides. */
const newSnapshotKey = (accountId: string) => `accounts/${accountId}/snapshots/${crypto.randomUUID()}.json`;
const currentSnapshotKey = (account: Account): string => account.snapshotKey ?? legacySnapshotKey(account.id);
const photoKey = (accountId: string, hash: string) => `accounts/${accountId}/photos/${hash}`;

// --- Routes ---

const createAccount = async ({ request, accounts, caps, now, ip }: Context): Promise<Response> => {
  const body = await readJson(request);
  if (!body.ok) return body.response;
  if (!(await accounts.bump(`create:${ip}`, dayWindow(now()), caps.maxAccountCreationsPerIpPerDay))) {
    return fail(429, "Too many new backups from here today. Try again tomorrow.");
  }
  const code = newCode();
  const token = newToken();
  const created = await accounts.create(
    {
      id: crypto.randomUUID(),
      codeHash: await sha256Hex(normalizeCode(code)),
      tokenHash: await sha256Hex(token),
      createdAt: now().toISOString(),
    },
    caps.maxAccounts,
  );
  if (!created) return fail(403, "This backup service is full and can't take a new backup.");
  return json(201, { code, token });
};

const signIn = async ({ request, accounts, caps, now, ip }: Context): Promise<Response> => {
  const failures = { key: `signin-failed:${ip}`, window: hourWindow(now()) };
  if ((await accounts.hits(failures.key, failures.window)) >= caps.maxFailedSignInsPerHour) {
    return fail(429, "Too many wrong codes. Try again in an hour.");
  }
  const body = await readJson(request);
  if (!body.ok) return body.response;
  const code = field(body.value, "code");
  if (typeof code !== "string" || !isValidCode(code)) return fail(400, "That isn't a backup code. Check the 12 words and try again.");

  const account = await accounts.findByCodeHash(await sha256Hex(normalizeCode(code)));
  if (!account) {
    await accounts.bump(failures.key, failures.window, caps.maxFailedSignInsPerHour);
    return fail(401, "No backup uses that code.");
  }
  const token = newToken();
  await accounts.addDevice({ tokenHash: await sha256Hex(token), accountId: account.id, createdAt: now().toISOString() });
  return json(201, { token });
};

const signOut = async ({ accounts, tokenHash }: SignedIn): Promise<Response> => {
  await accounts.removeDevice(tokenHash);
  return new Response(null, { status: 204 });
};

const getSnapshot = async ({ blobs, account }: SignedIn): Promise<Response> => {
  const etag = etagOf(account.version);
  const blob = account.version > 0 ? await blobs.get(currentSnapshotKey(account)) : null;
  return blob
    ? new Response(blob.body, { status: 200, headers: { "Content-Type": "application/json", ETag: etag } })
    : fail(404, "Nothing is backed up yet.", { ETag: etag });
};

const putSnapshot = async (context: SignedIn): Promise<Response> => {
  const { request, accounts, blobs, caps, account } = context;
  const ifMatch = request.headers.get("If-Match");
  if (ifMatch === null) return fail(428, "The request needs an If-Match header.");
  if (!(await countWrite(context))) return tooManyWrites();

  const body = await readBody(request, caps.maxSnapshotBytes);
  if (!body) return fail(413, "The backup is too big.");

  const expected = /^"v(\d{1,15})"$/.exec(ifMatch)?.[1];
  const moved = () => fail(412, "The backup changed on another device. Sync again.");
  if (expected === undefined) return moved();
  // Store first, then move the version in D1 (the lock). The version never points at a snapshot that isn't fully written, and a
  // device that loses the race only leaves its own object behind, which it removes.
  const key = newSnapshotKey(account.id);
  await blobs.put(key, body, "application/json");
  const won = await accounts.compareAndSetVersion(account.id, Number(expected), key);
  if (won === null) {
    await blobs.delete(key);
    return moved();
  }
  // The replaced snapshot. A device reading it at this instant gets a 404 and an old ETag, so its next write is refused and retried.
  if (Number(expected) > 0) await blobs.delete(won.previousKey ?? legacySnapshotKey(account.id));
  const etag = etagOf(Number(expected) + 1);
  return json(200, { etag }, { ETag: etag });
};

const missingPhotos = async ({ request, accounts, account }: SignedIn): Promise<Response> => {
  const body = await readJson(request);
  if (!body.ok) return body.response;
  const hashes = field(body.value, "hashes");
  const valid =
    Array.isArray(hashes) && hashes.length <= MAX_MISSING_HASHES && hashes.every((hash) => typeof hash === "string" && HASH.test(hash));
  return valid ? json(200, { missing: await accounts.missingPhotos(account.id, hashes as string[]) }) : badRequest();
};

const putPhoto = async (context: SignedIn): Promise<Response> => {
  const { request, accounts, blobs, caps, account, params } = context;
  const hash = params[0] ?? "";
  if (!(await countWrite(context))) return tooManyWrites();

  const body = await readBody(request, caps.maxPhotoBytes);
  if (!body) return fail(413, "That photo is too big.");
  if ((await sha256Hex(body)) !== hash) return fail(422, "The photo didn't arrive whole. Try again.");

  // The row first, so the cap holds under simultaneous uploads; it is taken back if the bytes can't be stored.
  const recorded = await accounts.insertPhoto(account.id, hash, caps.maxPhotosPerAccount);
  if (recorded === "full") return fail(403, "This backup already holds as many photos as it can.");
  if (recorded === "exists") return new Response(null, { status: 201 });

  const type = request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  await blobs
    .put(photoKey(account.id, hash), body, PHOTO_TYPES.has(type) ? type : "application/octet-stream")
    .catch(async (error: unknown) => {
      await accounts.removePhoto(account.id, hash);
      throw error;
    });
  return new Response(null, { status: 201 });
};

// A row without its object (the Worker stopped between recording the row and writing R2) is dropped here, so the
// uploader's next missing-photos check lists the hash again and the photo gets sent. No extra R2 calls are needed.
const getPhoto = async ({ accounts, blobs, account, params }: SignedIn): Promise<Response> => {
  const hash = params[0] ?? "";
  const blob = await blobs.get(photoKey(account.id, hash));
  if (blob) return new Response(blob.body, { status: 200, headers: { "Content-Type": blob.type, "X-Content-Type-Options": "nosniff" } });
  await accounts.removePhoto(account.id, hash);
  return fail(404, "That photo isn't backed up.");
};

type Route = { readonly method: string; readonly path: RegExp; readonly run: (context: Context) => Promise<Response> };

const routes: readonly Route[] = [
  { method: "POST", path: /^\/api\/accounts$/, run: createAccount },
  { method: "POST", path: /^\/api\/sessions$/, run: signIn },
  { method: "DELETE", path: /^\/api\/sessions\/current$/, run: signedIn(signOut) },
  { method: "GET", path: /^\/api\/snapshot$/, run: signedIn(getSnapshot) },
  { method: "PUT", path: /^\/api\/snapshot$/, run: signedIn(putSnapshot) },
  { method: "POST", path: /^\/api\/photos\/missing$/, run: signedIn(missingPhotos) },
  { method: "PUT", path: /^\/api\/photos\/([0-9a-f]{64})$/, run: signedIn(putPhoto) },
  { method: "GET", path: /^\/api\/photos\/([0-9a-f]{64})$/, run: signedIn(getPhoto) },
];

const route = (request: Request, deps: Deps): Promise<Response> => {
  const path = new URL(request.url).pathname;
  const found = routes
    .filter((candidate) => candidate.method === request.method)
    .map((candidate) => ({ run: candidate.run, match: candidate.path.exec(path) }))
    .find((candidate) => candidate.match !== null);
  return found ? found.run({ ...deps, request, params: found.match?.slice(1) ?? [] }) : Promise.resolve(notFound());
};

/** Answers one /api request. Errors become a plain 500 that leaks nothing; every answer is marked no-store. */
export const handle = async (request: Request, deps: Deps): Promise<Response> =>
  withNoStore(
    await route(request, deps).catch((error: unknown) => {
      console.error("api error:", error instanceof Error ? `${error.name}: ${error.message}` : "unknown");
      return fail(500, "Something went wrong on the server. Try again later.");
    }),
  );
