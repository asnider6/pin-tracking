-- Each write stores the snapshot under a new key, and the version moves on only after the object is in R2. This column records
-- which object the current version is. NULL on an account written before this migration: its snapshot is at the old fixed key.

ALTER TABLE accounts ADD COLUMN snapshot_key TEXT;
