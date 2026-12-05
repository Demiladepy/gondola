-- Gift links carry only the recipient's token, so a ring is found by the token's hash.
CREATE INDEX IF NOT EXISTS rings_recipient_token_hash ON rings (recipient_token_hash);
