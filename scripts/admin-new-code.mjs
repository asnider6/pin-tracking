// Gives an online-backup account a new sign-in code (for when the old one is lost or seen by someone else).
//
//   npm run admin:new-code -- <accountId>
//
// It changes nothing itself. It prints the new code and the `wrangler d1 execute` command that swaps the
// account's stored code hash; run that command, then give her the new code. Only the code's SHA-256 is stored.
// Devices already signed in stay signed in; the optional second command signs every device out.
import console from "node:console";
import { createHash } from "node:crypto";
import process from "node:process";
import { generateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

const accountId = process.argv[2] ?? "";

// Account ids are random UUIDs. Checking the shape also keeps anything else out of the SQL below.
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(accountId)) {
  console.error("Usage: npm run admin:new-code -- <accountId>   (the account's id, a UUID, from the accounts table)");
  process.exit(1);
}

// Same normalization as worker/code.ts: lowercase, trimmed, single spaces (a fresh code already is).
const code = generateMnemonic(wordlist, 128);
const codeHash = createHash("sha256").update(code.trim().toLowerCase().split(/\s+/).join(" ")).digest("hex");

const swap = `UPDATE accounts SET code_hash = '${codeHash}' WHERE id = '${accountId}'`;
const signOutAll = `DELETE FROM devices WHERE account_id = '${accountId}'`;

console.log(`New code (give this to her, keep it private):

  ${code}

Swap the stored code hash:

  npx wrangler d1 execute pin-ledger --remote --command "${swap}"

Optional, signs every device out (each one then needs the new code):

  npx wrangler d1 execute pin-ledger --remote --command "${signOutAll}"
`);
