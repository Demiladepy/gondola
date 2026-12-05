import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SCHEMA_SQL } from '../server/schema';

describe('schema', () => {
  it('server copy matches the migration file exactly', () => {
    expect(SCHEMA_SQL).toBe(readFileSync('netlify/database/migrations/0001_init.sql', 'utf8'));
  });
  it('every statement is idempotent', () => {
    const creates = SCHEMA_SQL.match(/\bCREATE\b/gi)?.length ?? 0;
    const safe = SCHEMA_SQL.match(/\bIF NOT EXISTS\b/gi)?.length ?? 0;
    expect(creates).toBe(safe);
  });
});
