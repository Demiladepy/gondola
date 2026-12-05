/**
 * Cold-start check for a deployed site: call after the server has been idle long enough to stop
 * (Netlify Server stops after 5 minutes idle). Measures a fresh visitor's time to prices on screen.
 * Usage: BASE=https://<site> node scripts/cold-start.cjs   → evidence/live/cold-start.json
 */
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE;
const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy;
(async () => {
  const b = await chromium.launch(PROXY ? { proxy: { server: PROXY } } : {});
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: !!PROXY })).newPage();
  let health = null;
  p.on('response', async (r) => { if (r.url().endsWith('/api/health') && !health) health = await r.json().catch(() => null); });
  const t0 = Date.now();
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForSelector('[data-testid=try-sample]');
  const ctaMs = Date.now() - t0;
  await p.click('[data-testid=try-sample]');
  await p.waitForSelector('[data-testid=handle]', { timeout: 90000 });
  const firstPriceMs = await p.evaluate(() => performance.now()); // time since navigation start; prices are on screen behind the join card
  await p.waitForSelector('.idea-pct', { state: 'attached', timeout: 90000 });
  const totalMs = Date.now() - t0;
  await p.waitForTimeout(1500);
  const out = { base: BASE, ranAt: new Date().toISOString(), serverUptimeSecAtFirstHealth: health?.uptimeSec ?? null, instanceId: health?.instanceId ?? null, landingCtaVisibleMs: ctaMs, toFirstPricesOnScreenMs: totalMs, navToJoinCardMs: Math.round(firstPriceMs) };
  fs.mkdirSync('evidence/live/screens', { recursive: true });
  await p.screenshot({ path: 'evidence/live/screens/cold-start.png' });
  fs.writeFileSync('evidence/live/cold-start.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await b.close();
})();
