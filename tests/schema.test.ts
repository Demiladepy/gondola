import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { SCHEMA_SQL } from '../server/schema';

describe('schema', () => {
  it('server copy matches the migration files exactly, in order', () => {
    const dir = 'netlify/database/migrations';
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    expect(files).toEqual(['0001_init.sql', '0002_card_notes.sql', '0003_gift_links.sql']);
    expect(SCHEMA_SQL).toBe(files.map((f) => readFileSync(`${dir}/${f}`, 'utf8')).join(''));
  });
  it('every statement is idempotent', () => {
    const creates = SCHEMA_SQL.match(/\bCREATE\b/gi)?.length ?? 0;
    const safe = SCHEMA_SQL.match(/\bIF NOT EXISTS\b/gi)?.length ?? 0;
    const adds = SCHEMA_SQL.match(/\bADD COLUMN\b/gi)?.length ?? 0;
    expect(creates + adds).toBe(safe);
  });
});
