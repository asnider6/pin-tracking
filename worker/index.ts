import { d1Accounts } from "./d1Accounts";
import { type Caps, defaultCaps, handle } from "./handler";
import { r2Blobs } from "./r2Blobs";

/**
 * The Worker's entry point. Requests for /api/* reach it first (assets.run_worker_first in wrangler.jsonc);
 * everything else is the app's static files.
 *
 * Env is written by hand rather than generated with `wrangler types`: the D1 and R2 bindings and the caps
 * vars go into wrangler.jsonc only once the database and bucket exist. Keep the two in step.
 */
type Env = {
  readonly DB: D1Database;
  readonly BUCKET: R2Bucket;
  readonly ASSETS: Fetcher;
  readonly MAX_ACCOUNTS?: string;
  readonly MAX_SNAPSHOT_BYTES?: string;
  readonly MAX_PHOTO_BYTES?: string;
  readonly MAX_PHOTOS_PER_ACCOUNT?: string;
  readonly MAX_WRITES_PER_DAY?: string;
  readonly MAX_FAILED_SIGN_INS_PER_HOUR?: string;
  readonly MAX_ACCOUNT_CREATIONS_PER_IP_PER_DAY?: string;
};

/** A var as a positive whole number, or the default when it is missing or not a number. */
const cap = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return value !== undefined && Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const capsFrom = (env: Env): Caps => ({
  maxAccounts: cap(env.MAX_ACCOUNTS, defaultCaps.maxAccounts),
  maxSnapshotBytes: cap(env.MAX_SNAPSHOT_BYTES, defaultCaps.maxSnapshotBytes),
  maxPhotoBytes: cap(env.MAX_PHOTO_BYTES, defaultCaps.maxPhotoBytes),
  maxPhotosPerAccount: cap(env.MAX_PHOTOS_PER_ACCOUNT, defaultCaps.maxPhotosPerAccount),
  maxWritesPerDay: cap(env.MAX_WRITES_PER_DAY, defaultCaps.maxWritesPerDay),
  maxFailedSignInsPerHour: cap(env.MAX_FAILED_SIGN_INS_PER_HOUR, defaultCaps.maxFailedSignInsPerHour),
  maxAccountCreationsPerIpPerDay: cap(env.MAX_ACCOUNT_CREATIONS_PER_IP_PER_DAY, defaultCaps.maxAccountCreationsPerIpPerDay),
});

export default {
  fetch: (request, env) =>
    new URL(request.url).pathname.startsWith("/api/")
      ? handle(request, {
          accounts: d1Accounts(env.DB),
          blobs: r2Blobs(env.BUCKET),
          caps: capsFrom(env),
          now: () => new Date(),
          ip: request.headers.get("CF-Connecting-IP") ?? "unknown",
        })
      : env.ASSETS.fetch(request),
} satisfies ExportedHandler<Env>;
