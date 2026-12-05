/**
 * The schema from netlify/database/migrations (0001_init.sql, 0002_card_notes.sql, then 0003_gift_links.sql), applied by the
 * server itself at start. Every statement is idempotent (IF NOT EXISTS), so it is safe on every boot. This
 * lets Gondola use Netlify Database when it is enabled (NETLIFY_DB_URL) or any Postgres (DATABASE_URL) when
 * it is not. tests/schema.test.ts fails if this copy drifts from the migration files.
 */
export const SCHEMA_SQL = `-- Gondola schema. Rings are live markets; this is their durable copy.
CREATE TABLE IF NOT EXISTS rings (
  id text PRIMARY KEY,                    -- generated ridiculous name
  host_token_hash text NOT NULL,
  recipient_token_hash text NOT NULL,
  recipient_name text NOT NULL,           -- first name only
  occasion text,
  budget_band text,
  phase text NOT NULL,                    -- ideas|normalising|sealing|market|closed|revealed
  b numeric NOT NULL,
  market_seconds integer NOT NULL DEFAULT 300,
  market_ends_at timestamptz,
  closed_at timestamptz,
  revealed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  is_sample boolean NOT NULL DEFAULT false,
  persona_key text,
  bots_enabled boolean NOT NULL DEFAULT false,
  ai_calls integer NOT NULL DEFAULT 0,
  last_seq bigint NOT NULL DEFAULT 0,
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  delete_after timestamptz
);
CREATE INDEX IF NOT EXISTS rings_phase_idx ON rings (phase);
CREATE INDEX IF NOT EXISTS rings_delete_after_idx ON rings (delete_after);

CREATE TABLE IF NOT EXISTS ideas (
  id text PRIMARY KEY,
  ring_id text NOT NULL REFERENCES rings(id) ON DELETE CASCADE,
  is_decoy boolean NOT NULL,
  title text NOT NULL,
  line text NOT NULL,
  category text,
  budget_band text,
  author text,                            -- 'ai' or player handle
  q numeric NOT NULL DEFAULT 0,
  letter text,
  position integer NOT NULL DEFAULT 0,
  raw text
);
CREATE INDEX IF NOT EXISTS ideas_ring_idx ON ideas (ring_id);

CREATE TABLE IF NOT EXISTS seals (
  ring_id text PRIMARY KEY REFERENCES rings(id) ON DELETE CASCADE,
  commitment text NOT NULL,
  ranking_enc bytea NOT NULL,
  salt_enc bytea NOT NULL,
  sealed_at timestamptz NOT NULL,
  revealed_at timestamptz
);

CREATE TABLE IF NOT EXISTS players (
  id text PRIMARY KEY,
  ring_id text NOT NULL REFERENCES rings(id) ON DELETE CASCADE,
  handle text NOT NULL,
  is_bot boolean NOT NULL DEFAULT false,
  bot_style text,
  token_hash text,
  points numeric NOT NULL,
  holdings jsonb NOT NULL DEFAULT '{}'::jsonb,
  joined_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS players_ring_idx ON players (ring_id);

CREATE TABLE IF NOT EXISTS tape (
  ring_id text NOT NULL REFERENCES rings(id) ON DELETE CASCADE,
  seq bigint NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL,                     -- trade|phase|seal|reveal|comment|join|idea
  player_id text,
  idea_id text,
  shares numeric,
  cost numeric,
  client_trade_id text,                   -- idempotency
  data jsonb,
  PRIMARY KEY (ring_id, seq),
  UNIQUE (ring_id, client_trade_id)
);

CREATE TABLE IF NOT EXISTS results (
  ring_id text PRIMARY KEY REFERENCES rings(id) ON DELETE CASCADE,
  winning_idea_id text,
  scoreboard jsonb,
  resolved_at timestamptz
);
-- The card the ring signs for the recipient: [{ playerId, handle, text, at }].
ALTER TABLE rings ADD COLUMN IF NOT EXISTS notes jsonb NOT NULL DEFAULT '[]'::jsonb;
-- Gift links carry only the recipient's token, so a ring is found by the token's hash.
CREATE INDEX IF NOT EXISTS rings_recipient_token_hash ON rings (recipient_token_hash);
`;
