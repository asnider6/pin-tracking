/** What the handler needs from storage. The Worker wires these to D1 and R2; tests wire them to SQLite in memory and a Map. */

/** `snapshotKey` is the R2 key of the current version's snapshot; null when none was written since the key moved into D1. */
export type Account = { readonly id: string; readonly version: number; readonly snapshotKey: string | null };

export type Accounts = {
  /**
   * Adds an account and its first device in one step, unless there are already `maxAccounts` accounts (then false).
   * The cap is checked in the same statement as the insert, so simultaneous creations can't pass it.
   */
  readonly create: (
    account: { readonly id: string; readonly codeHash: string; readonly tokenHash: string; readonly createdAt: string },
    maxAccounts: number,
  ) => Promise<boolean>;
  readonly findByCodeHash: (codeHash: string) => Promise<Account | null>;
  readonly addDevice: (device: { readonly tokenHash: string; readonly accountId: string; readonly createdAt: string }) => Promise<void>;
  readonly findByTokenHash: (tokenHash: string) => Promise<Account | null>;
  readonly removeDevice: (tokenHash: string) => Promise<void>;
  /**
   * Moves the account from `expected` to `expected + 1` with its snapshot now at `snapshotKey`, and gives back the key it
   * replaced. Null when another device got there first.
   */
  readonly compareAndSetVersion: (
    accountId: string,
    expected: number,
    snapshotKey: string,
  ) => Promise<{ readonly previousKey: string | null } | null>;
  readonly countAccounts: () => Promise<number>;
  readonly countPhotos: (accountId: string) => Promise<number>;
  /**
   * Records a photo unless the account already holds `maxPhotos` (checked in the same statement, so simultaneous
   * uploads can't pass it). "exists" when the account already had this photo.
   */
  readonly insertPhoto: (accountId: string, hash: string, maxPhotos: number) => Promise<"added" | "exists" | "full">;
  readonly removePhoto: (accountId: string, hash: string) => Promise<void>;
  /** The hashes in `hashes` this account has not stored yet, in the order given. */
  readonly missingPhotos: (accountId: string, hashes: readonly string[]) => Promise<readonly string[]>;
  /** Counts one more hit for `key` in `window`; false once the count is over `limit`. */
  readonly bump: (key: string, window: string, limit: number) => Promise<boolean>;
  /** The hits counted so far for `key` in `window`. */
  readonly hits: (key: string, window: string) => Promise<number>;
};

export type Blob = { readonly body: ArrayBuffer; readonly type: string };

export type Blobs = {
  readonly get: (key: string) => Promise<Blob | null>;
  readonly put: (key: string, body: ArrayBuffer, type: string) => Promise<void>;
  readonly has: (key: string) => Promise<boolean>;
  readonly delete: (key: string) => Promise<void>;
};
