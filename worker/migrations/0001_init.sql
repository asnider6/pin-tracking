-- Online backup: accounts, their devices, the photos each account has stored, and rate-limit counters.
-- Codes and tokens are never stored: only the SHA-256 hex of each.

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE devices (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  created_at TEXT NOT NULL
);

CREATE TABLE photos (
  account_id TEXT NOT NULL,
  hash TEXT NOT NULL,
  PRIMARY KEY(account_id, hash)
);

CREATE TABLE counters (
  key TEXT NOT NULL,
  window TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY(key, window)
);
