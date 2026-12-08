import { type Account, type Accounts } from "./ports";

/**
 * The part of D1's API this adapter uses. D1Database fits it; so does the node:sqlite shim the tests use.
 */
export type SqlStatement = {
  bind(...values: unknown[]): SqlStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
};

export type SqlDatabase = {
  prepare(sql: string): SqlStatement;
  batch(statements: SqlStatement[]): Promise<unknown[]>;
};

type AccountRow = { id: string; version: number };
type CountRow = { count: number };

export const d1Accounts = (db: SqlDatabase): Accounts => {
  const findAccount = async (sql: string, value: string): Promise<Account | null> => {
    const row = await db.prepare(sql).bind(value).first<AccountRow>();
    return row ? { id: row.id, version: Number(row.version) } : null;
  };

  const count = async (sql: string, ...values: unknown[]): Promise<number> => {
    const row = await db
      .prepare(sql)
      .bind(...values)
      .first<CountRow>();
    return Number(row?.count ?? 0);
  };

  const insertDevice = (device: { tokenHash: string; accountId: string; createdAt: string }) =>
    db
      .prepare("INSERT INTO devices (token_hash, account_id, created_at) VALUES (?, ?, ?)")
      .bind(device.tokenHash, device.accountId, device.createdAt);

  return {
    create: async ({ id, codeHash, tokenHash, createdAt }) => {
      await db.batch([
        db.prepare("INSERT INTO accounts (id, code_hash, version, created_at) VALUES (?, ?, 0, ?)").bind(id, codeHash, createdAt),
        insertDevice({ tokenHash, accountId: id, createdAt }),
      ]);
    },

    findByCodeHash: (codeHash) => findAccount("SELECT id, version FROM accounts WHERE code_hash = ?", codeHash),

    addDevice: async (device) => {
      await insertDevice(device).run();
    },

    findByTokenHash: (tokenHash) =>
      findAccount(
        "SELECT accounts.id, accounts.version FROM devices JOIN accounts ON accounts.id = devices.account_id WHERE devices.token_hash = ?",
        tokenHash,
      ),

    removeDevice: async (tokenHash) => {
      await db.prepare("DELETE FROM devices WHERE token_hash = ?").bind(tokenHash).run();
    },

    compareAndSetVersion: async (accountId, expected) => {
      const result = await db
        .prepare("UPDATE accounts SET version = version + 1 WHERE id = ? AND version = ?")
        .bind(accountId, expected)
        .run();
      return result.meta.changes === 1;
    },

    countAccounts: () => count("SELECT COUNT(*) AS count FROM accounts"),

    countPhotos: (accountId) => count("SELECT COUNT(*) AS count FROM photos WHERE account_id = ?", accountId),

    insertPhoto: async (accountId, hash) => {
      await db.prepare("INSERT OR IGNORE INTO photos (account_id, hash) VALUES (?, ?)").bind(accountId, hash).run();
    },

    // One bound parameter for the whole list (D1 allows only 100 per query): the hashes travel as a JSON array.
    missingPhotos: async (accountId, hashes) => {
      const { results } = await db
        .prepare(
          "SELECT value AS hash FROM json_each(?) WHERE value NOT IN (SELECT hash FROM photos WHERE account_id = ?) ORDER BY json_each.key",
        )
        .bind(JSON.stringify(hashes), accountId)
        .all<{ hash: string }>();
      return results.map((row) => row.hash);
    },

    bump: async (key, window, limit) => {
      const row = await db
        .prepare(
          'INSERT INTO counters (key, "window", count) VALUES (?, ?, 1) ON CONFLICT (key, "window") DO UPDATE SET count = count + 1 RETURNING count',
        )
        .bind(key, window)
        .first<CountRow>();
      return Number(row?.count ?? Infinity) <= limit;
    },

    hits: (key, window) => count('SELECT count FROM counters WHERE key = ? AND "window" = ?', key, window),
  };
};
