import type { Config } from '@netlify/functions';

/**
 * Keep-warm from the friends-and-family playtest (Dec 6) through judging (to Dec 17, 2026).
 * A server instance stops after 5 minutes without requests, so we ping /api/health every 4 minutes.
 * Outside the window it returns immediately. Set GONDOLA_KEEPWARM=off to disable, =always to force.
 */
const WINDOW_START = Date.parse('2026-12-06T00:00:00Z');
const WINDOW_END = Date.parse('2026-12-18T00:00:00Z');

export default async () => {
  const mode = process.env.GONDOLA_KEEPWARM ?? 'window';
  const t = Date.now();
  if (mode === 'off' || (mode !== 'always' && (t < WINDOW_START || t > WINDOW_END))) {
    return new Response('outside keep-warm window');
  }
  const base = process.env.URL;
  if (!base) return new Response('no site URL');
  const started = Date.now();
  try {
    const r = await fetch(`${base}/api/health`, { headers: { 'user-agent': 'gondola-keep-warm' } });
    const body = await r.text();
    console.log(`keep-warm ${r.status} in ${Date.now() - started}ms ${body.slice(0, 160)}`);
  } catch (e) {
    console.log('keep-warm failed', (e as Error).message);
  }
  return new Response('ok');
};

export const config: Config = {
  schedule: '*/4 * * * *',
};
