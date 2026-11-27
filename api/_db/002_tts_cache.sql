-- Haunted Homework API, migration 002. Safe to run more than once.
-- Run with: npm run db:migrate --workspace @hlk/api (uses DATABASE_URL_UNPOOLED).

-- Voice clips made by /api/tts. `key` is the SHA-256 hash (hex) of the voice id and the spoken text, so each
-- unique line is generated once. The table holds lesson sentences only, never a student's input.
CREATE TABLE IF NOT EXISTS tts_cache (
  key         text PRIMARY KEY,
  audio       bytea NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
