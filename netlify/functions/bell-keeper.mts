import type { Config } from '@netlify/functions';
import pg from 'pg';

/**
 * Bell keeper for long rings (1 hour, 1 day).
 *
 * A Netlify Server instance stops after 5 minutes without requests, and a long ring's friends are often
 * all offline when its bell is due. Every minute this function asks Netlify Database whether any ring's
 * bell is due (or overdue, or a reveal was interrupted). Only then does it call the server, which wakes
 * it: onStart restores open rings from the database, and a ring whose market has ended rings its bell
 * and opens the envelope straight away. When nothing is due, the server is left asleep.
 */
export default async () => {
  const cs = process.env.NETLIFY_DB_URL || process.env.DATABASE_URL;
  const base = process.env.URL;
  if (!cs || !base) return new Response('not configured');
  const client = new pg.Client({ connectionString: cs, connectionTimeoutMillis: 8000 });
  let due = 0;
  try {
    await client.connect();
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM rings
        WHERE (phase = 'market' AND market_ends_at <= now() + interval '75 seconds')
           OR phase = 'closed'`,
    );
    due = rows[0]?.n ?? 0;
  } catch (e) {
    console.log('bell-keeper: database check failed', (e as Error).message);
    return new Response('db error', { status: 500 });
  } finally {
    await client.end().catch(() => {});
  }
  if (!due) return new Response('nothing due');
  const started = Date.now();
  try {
    const r = await fetch(`${base}/api/health`, { headers: { 'user-agent': 'gondola-bell-keeper' } });
    console.log(`bell-keeper: ${due} ring(s) due, server answered ${r.status} in ${Date.now() - started}ms`);
  } catch (e) {
    console.log('bell-keeper: wake failed', (e as Error).message);
  }
  return new Response(`woke server for ${due} ring(s)`);
};

export const config: Config = {
  schedule: '* * * * *',
};
