-- The card the ring signs for the recipient: [{ playerId, handle, text, at }].
ALTER TABLE rings ADD COLUMN IF NOT EXISTS notes jsonb NOT NULL DEFAULT '[]'::jsonb;
