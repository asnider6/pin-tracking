import { describe, expect, it } from "vitest";
import { d1Accounts } from "./d1Accounts";
import { testDatabase } from "./test/sqlite";

const at = "2026-12-07T12:00:00.000Z";

const withAccount = async (id = "acct-1") => {
  const accounts = d1Accounts(testDatabase());
  await accounts.create({ id, codeHash: `code-${id}`, tokenHash: `token-${id}`, createdAt: at });
  return accounts;
};

describe("d1Accounts", () => {
  it("creates an account with its first device, found by code hash and by token hash", async () => {
    const accounts = await withAccount();
    expect(await accounts.findByCodeHash("code-acct-1")).toEqual({ id: "acct-1", version: 0 });
    expect(await accounts.findByTokenHash("token-acct-1")).toEqual({ id: "acct-1", version: 0 });
    expect(await accounts.findByCodeHash("nope")).toBeNull();
    expect(await accounts.countAccounts()).toBe(1);
  });

  it("adds and removes device tokens", async () => {
    const accounts = await withAccount();
    await accounts.addDevice({ tokenHash: "second", accountId: "acct-1", createdAt: at });
    expect(await accounts.findByTokenHash("second")).toEqual({ id: "acct-1", version: 0 });
    await accounts.removeDevice("second");
    expect(await accounts.findByTokenHash("second")).toBeNull();
    expect(await accounts.findByTokenHash("token-acct-1")).not.toBeNull();
  });

  it("compare-and-set succeeds once from version 0 and the caller with the stale version fails", async () => {
    const accounts = await withAccount();
    expect(await accounts.compareAndSetVersion("acct-1", 0)).toBe(true);
    expect(await accounts.compareAndSetVersion("acct-1", 0)).toBe(false);
    expect(await accounts.findByTokenHash("token-acct-1")).toEqual({ id: "acct-1", version: 1 });
    expect(await accounts.compareAndSetVersion("acct-1", 1)).toBe(true);
    expect(await accounts.compareAndSetVersion("other", 0)).toBe(false);
  });

  it("counts hits up to the limit, separately per window", async () => {
    const accounts = await withAccount();
    expect(await accounts.bump("ip", "2026-12-07T12", 2)).toBe(true);
    expect(await accounts.bump("ip", "2026-12-07T12", 2)).toBe(true);
    expect(await accounts.bump("ip", "2026-12-07T12", 2)).toBe(false);
    expect(await accounts.hits("ip", "2026-12-07T12")).toBe(3);
    expect(await accounts.bump("ip", "2026-12-07T13", 2)).toBe(true);
    expect(await accounts.hits("ip", "2026-12-07T13")).toBe(1);
    expect(await accounts.hits("other", "2026-12-07T12")).toBe(0);
  });

  it("counts photos per account and lists the ones it lacks", async () => {
    const accounts = await withAccount("a");
    await accounts.create({ id: "b", codeHash: "code-b", tokenHash: "token-b", createdAt: at });
    await accounts.insertPhoto("a", "h1");
    await accounts.insertPhoto("a", "h2");
    await accounts.insertPhoto("a", "h2");
    await accounts.insertPhoto("b", "h3");
    expect(await accounts.countPhotos("a")).toBe(2);
    expect(await accounts.countPhotos("b")).toBe(1);
    expect(await accounts.missingPhotos("a", ["h3", "h1", "h4"])).toEqual(["h3", "h4"]);
    expect(await accounts.missingPhotos("a", [])).toEqual([]);
  });
});
