/**
 * Browser end-to-end run of the judge path and the live-ring path, plus a throttled-phone timing.
 * Needs the harness running: npm run build && npm run serve   (or set BASE to a deploy URL)
 * Usage: node scripts/e2e.cjs            → writes evidence/screens/*.png and evidence/e2e.json
 */
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8888';
const REMOTE = !/localhost|127\.0\.0\.1/.test(BASE);
const OUT = path.join(__dirname, '..', 'evidence', REMOTE ? 'live' : '');
const SHOTS = path.join(OUT, 'screens');
// In a sandbox whose traffic goes through an HTTPS proxy, Chromium must use it too.
const PROXY = REMOTE && (process.env.HTTPS_PROXY || process.env.https_proxy);
const CTX = PROXY ? { ignoreHTTPSErrors: true } : {};
fs.mkdirSync(SHOTS, { recursive: true });

const results = { base: BASE, ranAt: new Date().toISOString(), checks: [], timings: {} };
const check = (name, ok, detail) => { results.checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
const shot = (p, name, full) => p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: !!full });

async function page(browser, opts, { howto = true } = {}) {
  const ctx = await browser.newContext({ ...CTX, ...opts });
  // A first visit shows the how-to card. Pages that aren't testing it start as returning visitors.
  if (!howto) await ctx.addInitScript(() => ['visitor', 'guest', 'recipient'].forEach((k) => localStorage.setItem('gondola:howto:' + k, '1')));
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text()));
  return p;
}

async function judgePath(browser, tag, opts) {
  const p = await page(browser, opts);
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForSelector('[data-testid=try-sample]');
  await p.waitForSelector('[data-testid=howto]', { timeout: 10000 });
  await p.waitForTimeout(900);
  await shot(p, `${tag}-00-howto`);
  check(`${tag}: a first visit opens with the how-to card`, /Spend 100 points/.test(await p.locator('[data-testid=howto]').innerText()));
  await p.click('[data-testid=howto-close]', { force: true });
  await p.waitForSelector('[data-testid=howto]', { state: 'detached' });
  await p.waitForTimeout(800);
  await shot(p, `${tag}-01-landing`);
  const t0 = Date.now();
  await p.click('[data-testid=try-sample]');
  await p.waitForSelector('[data-testid=handle]');
  await p.fill('[data-testid=handle]', 'Judge');
  await p.click('[data-testid=join]');
  await p.waitForSelector('.idea .buy');
  results.timings[`${tag}_sample_click_to_market_ms`] = Date.now() - t0;
  await p.waitForTimeout(1500);
  await shot(p, `${tag}-02-market`);
  check(`${tag}: persona clues shown`, (await p.locator('.clues li').count()) >= 3);
  check(`${tag}: bots are labelled`, (await p.locator('.bot-tag').count()) > 0);
  const before = await p.locator('.points b').innerText();
  await p.locator('.idea .buy').first().click();
  await p.waitForSelector('[data-testid=confirm-buy]');
  await shot(p, `${tag}-03-trade-sheet`);
  await p.click('[data-testid=confirm-buy]');
  await p.waitForFunction((b) => document.querySelector('.points b')?.textContent !== b, before, { timeout: 5000 });
  check(`${tag}: trade spent points`, true, `${before} → ${await p.locator('.points b').innerText()}`);
  await p.click('[data-testid=curtain]');
  await p.waitForSelector('.curtain .mm');
  await p.waitForTimeout(2200);
  await shot(p, `${tag}-04-curtain`);
  check(`${tag}: curtain shows LMSR table`, (await p.locator('.curtain .mm tbody tr').count()) >= 3);
  await p.click('[data-testid=curtain-close]');
  await p.click('[data-testid=ring-bell]');
  await p.waitForSelector('.bell-overlay');
  await p.waitForTimeout(700);
  await shot(p, `${tag}-05-bell`);
  await p.waitForSelector('.stamp', { timeout: 20000 });
  check(`${tag}: browser verified the seal`, (await p.locator('.stamp.bad').count()) === 0 && /verified/i.test(await p.locator('.stamp').innerText()));
  await p.waitForSelector('.gift-found', { timeout: 15000 });
  await p.waitForSelector('[data-testid=verify-open]', { timeout: 15000 });
  await shot(p, `${tag}-06-reveal`, true);
  check(`${tag}: private rank shown`, await p.locator('.your-rank').count() > 0);
  await p.click('[data-testid=verify-open]');
  await p.waitForSelector('.verdict.ok', { timeout: 5000 });
  await shot(p, `${tag}-07-verify`);
  check(`${tag}: verify panel matches`, true);
  check(`${tag}: no console errors`, p.errors.length === 0, p.errors.join(' | '));
  await p.context().close();
}

async function liveRing(browser) {
  const host = await page(browser, { viewport: { width: 1440, height: 900 } });
  await host.goto(BASE + '/new', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await host.fill('#rcp', 'Nathan');
  await host.fill('#me', 'Owen');
  await host.click('button.btn-hero');
  await host.waitForSelector('#idea');
  for (const i of ['A pottery class on a Saturday', 'Tickets to a jazz night', 'A sunrise hot air balloon ride']) {
    await host.fill('#idea', i);
    await host.click('button:has-text("Add")');
    await host.waitForTimeout(200);
  }
  await shot(host, 'live-01-ideas');
  // The host link moves hosting to another device: the same host, the same player, keys gone from the address bar.
  const hostLink = await host.evaluate(() => {
    const id = location.pathname.split('/')[2];
    const k = JSON.parse(localStorage.getItem('gondola:ring:' + id));
    return location.origin + '/r/' + id + '#host=' + k.hostToken + '~' + k.playerToken;
  });
  const host2 = await page(browser, { ...devices['Pixel 7'] });
  await host2.goto(hostLink, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await host2.waitForSelector('button:has-text("Lock ideas")', { timeout: 20000 });
  check('host link: another device hosts as the same player, keys stripped from the address bar', !host2.url().includes('#') && (await host2.locator('[data-testid=join]').count()) === 0);
  await host2.context().close();
  await host.click('button:has-text("Lock ideas")');
  await host.waitForSelector('text=Waiting for Nathan', { timeout: 20000 });
  await shot(host, 'live-02-host-waiting');
  const ringUrl = host.url().split('?')[0];
  const rurl = await host.evaluate(() => {
    const id = location.pathname.split('/')[2];
    return location.origin + '/g#' + JSON.parse(localStorage.getItem('gondola:ring:' + id)).shareToken;
  });

  const rc = await page(browser, { ...devices['iPhone 13'] });
  await rc.goto(rurl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await rc.waitForSelector('[data-testid=howto]', { timeout: 20000 });
  check('live: the recipient is greeted with their own how-to card', /sealed/.test(await rc.locator('[data-testid=howto]').innerText()) && !/points/i.test(await rc.locator('[data-testid=howto]').innerText()));
  await rc.click('[data-testid=howto-close]', { force: true });
  await rc.waitForSelector('[data-testid=start-taste]');
  const ringName = ringUrl.split('/r/')[1];
  check('live: the gift link and the recipient’s screen never name the ring', !rurl.includes(ringName) && !(await rc.content()).includes(ringName) && !rc.url().includes('/r/'), ringName);
  await rc.click('[data-testid=start-taste]');
  const cards = await rc.locator('.taste-card').count();
  check('live: recipient ranks 12 cards (real + decoys)', cards === 12, `${cards} cards`);
  await shot(rc, 'live-03-taste');
  while (await rc.locator('.taste-card').count()) { await rc.locator('.taste-card').first().click(); await rc.waitForTimeout(60); }
  await rc.click('[data-testid=seal]');
  await rc.waitForSelector('text=Now look away', { timeout: 10000 });
  await shot(rc, 'live-04-recipient-sealed');
  check('live: recipient sees no market', (await rc.locator('.idea').count()) === 0);

  const guest = await page(browser, { ...devices['Pixel 7'] });
  await guest.goto(ringUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await guest.waitForSelector('[data-testid=howto]', { timeout: 20000 });
  check('live: a friend on the ring link gets the how-to card before the join box', (await guest.locator('[data-testid=handle]').count()) === 0 && /Nathan/.test(await guest.locator('[data-testid=howto]').innerText()));
  await guest.click('[data-testid=howto-close]', { force: true });
  await guest.fill('[data-testid=handle]', 'Rachel');
  await guest.click('[data-testid=join]');
  await guest.waitForSelector('.idea .buy');
  await guest.waitForTimeout(1200);
  await shot(guest, 'live-05-guest-market');
  check('live: guest market shows only real ideas', (await guest.locator('.idea').count()) === 3);

  // Party screen: a spectator with nobody's tokens.
  const tv = await page(browser, { viewport: { width: 1920, height: 1080 } });
  await tv.goto(ringUrl + '/tv', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await tv.waitForSelector('.tv-board li', { timeout: 20000 });
  check('tv: party screen shows the live board', (await tv.locator('.tv-board li').count()) === 3);
  check('tv: party screen shows a join QR code', (await tv.locator('.tv-qr svg').count()) > 0);

  // A trade, so the winning idea can have backers.
  await guest.locator('.idea .buy').first().click();
  await guest.click('[data-testid=confirm-buy]');
  await guest.waitForTimeout(800);

  // Sign the card: the recipient sees the count, never the words, until the reveal.
  const line = 'Happy birthday, Nathan. Saturday plans are on us.';
  await guest.locator('[data-testid=note]').fill(line);
  await guest.click('[data-testid=sign]');
  await rc.waitForSelector('[data-testid=card-count]', { timeout: 10000 });
  check('card: recipient sees the signature count', /1\s*friend has signed/.test(await rc.locator('[data-testid=card-count]').innerText()));
  check('card: recipient cannot read it before the reveal', !(await rc.content()).includes('Saturday plans are on us'));

  // Live reactions over the same WebSocket: a guest's reaction reaches the recipient and the party screen.
  const react = async (p, i) => {
    if (await p.locator('.react-toggle').isVisible()) await p.click('.react-toggle'); // phones: the row is folded
    await p.locator('.react-emoji-btn').nth(i).click();
  };
  await react(guest, 0);
  const seen = await Promise.all([rc, tv].map((p) => p.waitForSelector('.react-float', { timeout: 5000 }).then(() => true).catch(() => false)));
  check('reactions: reach the recipient and the party screen', seen.every(Boolean));
  await rc.waitForTimeout(4500);
  await react(rc, 4);
  check('reactions: the recipient can cheer back, marked as them', await guest.waitForSelector('.react-float.from-recipient', { timeout: 5000 }).then(() => true).catch(() => false));
  await shot(tv, 'live-05b-party-screen');

  await host.click('[data-testid=ring-bell]');
  await guest.waitForSelector('.gift-found', { timeout: 25000 });
  await rc.waitForSelector('text=found your gift', { timeout: 25000 });
  await tv.waitForSelector('.gift-found', { timeout: 25000 });
  await guest.waitForTimeout(3000);
  await guest.click('.reveal .skip').catch(() => {});
  await guest.waitForSelector('.plan', { timeout: 15000 });
  check('plan: gift plan shown after the reveal', (await guest.locator('.plan-get').count()) === 1);
  check('card: everyone reads the signed card after the reveal', (await guest.locator('.open-card').innerText()).includes(line));
  await rc.waitForSelector('.open-card', { timeout: 10000 });
  check('card: the recipient reads it on the surprise screen', (await rc.locator('.open-card').innerText()).includes(line));
  await shot(guest, 'live-06-guest-reveal', true);
  await shot(rc, 'live-07-recipient-surprise', true);
  check('live: recipient never sees the gift', (await rc.locator('.gift-found').count()) === 0 && (await rc.locator('.plan').count()) === 0);
  await guest.click('[data-testid=replay-open]');
  await guest.waitForSelector('.modal.replay');
  await guest.waitForSelector('.lead-log li:has-text("The bell")', { timeout: 15000 });
  check('replay: plays the saved history through to the bell', true);
  await shot(guest, 'live-08-replay');
  await tv.waitForTimeout(8000);
  await shot(tv, 'live-09-party-reveal');
  for (const [n, p] of [['host', host], ['recipient', rc], ['guest', guest], ['party screen', tv]]) check(`live: no console errors (${n})`, p.errors.length === 0, p.errors.join(' | '));
}

// The 3D views: a browser rendering WebGL in software (this headless one) gets the 2D art; ?3d still draws the scene.
async function threeD(browser) {
  const p = await page(browser, { viewport: { width: 1440, height: 900 } }, { howto: false });
  await p.goto(BASE + '/');
  await p.waitForSelector('[data-testid=try-sample]');
  await p.waitForTimeout(1200);
  check('3d: a software-rendered browser gets the 2D hero, not the 3D scene', (await p.locator('[data-testid=hero-3d]').count()) === 0 && (await p.locator('.hero-balloon svg').count()) > 0);
  await p.goto(BASE + '/?3d');
  await p.waitForSelector('[data-testid=hero-3d]', { timeout: 15000 });
  await p.waitForSelector('.hero-art.ready', { timeout: 15000 });
  check('3d: with ?3d the hero scene draws', true);
  await p.click('[data-testid=try-sample]');
  await p.fill('[data-testid=handle]', 'Owen');
  await p.click('[data-testid=join]');
  await p.waitForSelector('[data-testid=sky-race] canvas', { timeout: 20000 });
  await p.waitForTimeout(1500);
  const labels = await p.locator('.sky-label').count();
  const ideas = await p.locator('.idea').count();
  check('3d: the sky race shows one labelled balloon per idea', labels > 0 && labels === ideas, `${labels} labels, ${ideas} ideas`);
  await p.click('[data-testid=view-chart]');
  check('3d: Chart switches to the 2D line chart', (await p.locator('.chart svg').count()) > 0 && (await p.locator('[data-testid=sky-race]').count()) === 0);
  await p.context().close();
}

async function throttled(browser) {
  // Mid-range phone on a slow connection: 4x CPU slowdown, 150 ms RTT, 1.6 Mbps down.
  const p = await page(browser, { ...devices['Pixel 7'] }, { howto: false });
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now();
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForSelector('[data-testid=try-sample]');
  results.timings.throttled_landing_cta_visible_ms = Date.now() - t0;
  const fcp = await p.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime);
  results.timings.throttled_first_contentful_paint_ms = fcp ? Math.round(fcp) : null;
  const t1 = Date.now();
  await p.click('[data-testid=try-sample]');
  await p.waitForSelector('[data-testid=handle]');
  await p.fill('[data-testid=handle]', 'Slowphone');
  await p.click('[data-testid=join]');
  await p.waitForSelector('.idea .buy');
  results.timings.throttled_sample_click_to_market_ms = Date.now() - t1;
  const t2 = Date.now();
  const before = await p.locator('.points b').innerText();
  await p.locator('.idea .buy').first().click();
  await p.click('[data-testid=confirm-buy]');
  await p.waitForFunction((b) => document.querySelector('.points b')?.textContent !== b, before);
  results.timings.throttled_trade_tap_to_points_update_ms = Date.now() - t2;
  await shot(p, 'throttled-market');
  check('throttled: no console errors', p.errors.length === 0, p.errors.join(' | '));
  await p.context().close();
}

(async () => {
  const browser = await chromium.launch(PROXY ? { proxy: { server: PROXY } } : {});
  try {
    await judgePath(browser, 'desktop', { viewport: { width: 1440, height: 900 } });
    await judgePath(browser, 'phone', { ...devices['iPhone 13'] });
    await liveRing(browser);
    await threeD(browser);
    await throttled(browser);
  } catch (e) {
    check('run completed', false, e.message.split('\n')[0]);
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(OUT, 'e2e.json'), JSON.stringify(results, null, 2));
  console.log(results.timings);
  const failed = results.checks.filter((c) => !c.ok).length;
  console.log(failed ? `${failed} check(s) failed` : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})();
