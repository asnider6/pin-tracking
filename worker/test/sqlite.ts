import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { type SqlDatabase, type SqlStatement } from "../d1Accounts";

/**
 * A D1-shaped database over node:sqlite in memory, with the real schema from the first migration.
 * It covers what d1Accounts uses: prepare().bind().first()/all()/run() and batch() (in one transaction, like D1).
 */
export const testDatabase = (): SqlDatabase => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(import.meta.dirname, "../migrations/0001_init.sql"), "utf8"));

  const statement = (sql: string, values: readonly unknown[]): SqlStatement & { runNow: () => { meta: { changes: number } } } => {
    const args = values as SQLInputValue[];
    const runNow = () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } });
    return {
      bind: (...next: unknown[]) => statement(sql, next),
      first: async <T>() => (db.prepare(sql).get(...args) as T | undefined) ?? null,
      all: async <T>() => ({ results: db.prepare(sql).all(...args) as T[] }),
      run: async () => runNow(),
      runNow,
    };
  };

  return {
    prepare: (sql: string) => statement(sql, []),
    batch: async (statements: readonly SqlStatement[]) => {
      db.exec("BEGIN");
      try {
        const results = statements.map((s) => (s as ReturnType<typeof statement>).runNow());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
};
