-- Haunted Homework API, migration 001. Safe to run more than once.
-- Run with: npm run db:migrate --workspace api (uses DATABASE_URL_UNPOOLED).
-- Statements are separated by a line that holds only "--;" so the runner can send them one at a time.

-- Saved question packs. A pack never changes after it is saved.
CREATE TABLE IF NOT EXISTS packs (
  id          text PRIMARY KEY,
  pack        jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
--;

-- Counters for rate limits and the daily cap. `key` holds a salted hash of the client, never an IP.
CREATE TABLE IF NOT EXISTS rate_limits (
  key         text PRIMARY KEY,
  count       integer NOT NULL,
  expires_at  timestamptz NOT NULL
);
--;

-- Lets the cleanup of expired counters find old rows without scanning the table.
CREATE INDEX IF NOT EXISTS rate_limits_expires_at_idx ON rate_limits (expires_at);
