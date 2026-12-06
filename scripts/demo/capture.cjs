/**
 * Demo video, step 1 of 2: capture.
 * Plays the judge path once in a real browser and saves every painted frame (Chrome's screencast). It records at 1x:
 * at 2x a GPU-less browser paints only 2 to 6 frames a second and the balloons stutter. A second browser shows the
 * party screen during the trade. It also logs "marks": when each beat happened and where its subject sits on screen,
 * so the editor (compose.py) can zoom to it and time captions and sound to it.
 *
 *   BASE=https://gondola-ring.netlify.app node scripts/demo/capture.cjs   → demo-build/capture/
 *
 * Nothing is staged: it is one continuous run of the live product. The editor only holds frames, crops and cuts.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE || 'http://localhost:8888';
const OUT = process.env.OUT || 'demo-build/capture';
const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy;
const DPR = 1;
const VIEW = { width: 1280, height: 720 };

fs.rmSync(OUT, { recursive: true, force: true });
for (const d of ['A', 'B']) fs.mkdirSync(path.join(OUT, d), { recursive: true });
const marks = [];
const frames = { A: [], B: [] };

async function screencast(ctx, page, key) {
  const cdp = await ctx.newCDPSession(page);
  cdp.on('Page.screencastFrame', async (f) => {
    const t = Math.round(f.metadata.timestamp * 1000);
    const file = `${key}/${t}.jpg`;
    fs.writeFileSync(path.join(OUT, file), Buffer.from(f.data, 'base64'));
    frames[key].push({ t, file });
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  return {
    start: () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: VIEW.width * DPR, maxHeight: VIEW.height * DPR }),
    stop: () => cdp.send('Page.stopScreencast').catch(() => {}),
  };
}

async function rect(page, sel) {
  const b = await page.locator(sel).first().boundingBox();
  return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
}

(async () => {
  const b = await chromium.launch({
    // SwiftShader gives this GPU-less browser WebGL; ?3d asks Gondola to use it, as a visitor's GPU would.
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    ...(PROXY && !BASE.includes('localhost') ? { proxy: { server: PROXY } } : {}),
  });
  const ctxA = await b.newContext({ viewport: VIEW, deviceScaleFactor: DPR, ignoreHTTPSErrors: true });
  const A = await ctxA.newPage();
  const mark = async (name, sel, extra = {}) => {
    const m = { name, t: Date.now(), rect: sel ? await rect(A, sel) : null, ...extra };
    marks.push(m);
    console.log(`${((m.t - marks[0].t) / 1000).toFixed(1).padStart(5)} s  ${name}`);
    return m;
  };
  const castA = await screencast(ctxA, A, 'A');
  const beat = (ms) => A.waitForTimeout(ms);

  // A first visit: the 3D landing with the how-to card.
  await A.goto(BASE + '/?3d');
  await castA.start();
  await A.waitForSelector('.hero-art.ready', { timeout: 30000 });
  await mark('start');
  await A.waitForSelector('[data-testid=howto]');
  await beat(1200);
  await mark('howto', '[data-testid=howto]');
  await beat(5000);
  await mark('try', '[data-testid=howto-cta]');
  await beat(700);
  await A.click('[data-testid=howto-cta]', { force: true });

  // Join the sample ring.
  await A.waitForSelector('[data-testid=handle]');
  await beat(600);
  await mark('join', '.modal');
  await A.type('[data-testid=handle]', 'Rachel', { delay: 110 });
  await beat(500);
  await A.click('[data-testid=join]');
  await A.waitForSelector('[data-testid=handle]', { state: 'detached' });
  await A.waitForSelector('[data-testid=sky-race] canvas', { timeout: 30000 });
  await beat(1500);
  await mark('market');
  await beat(1500);
  await mark('seal', '.sealed-strip', { text: await A.locator('.sealed-strip').innerText() });
  await beat(3000);
  await mark('sky', '.chart-card');
  await beat(3500);

  // The party screen, in its own browser holding no tokens, for the trade.
  const ringPath = new URL(A.url()).pathname.replace(/\/$/, '');
  const ctxB = await b.newContext({ viewport: VIEW, deviceScaleFactor: DPR, ignoreHTTPSErrors: true });
  const B = await ctxB.newPage();
  const castB = await screencast(ctxB, B, 'B');
  await B.goto(BASE + ringPath + '/tv?3d');
  await B.waitForSelector('[data-testid=sky-race] canvas', { timeout: 30000 });
  await B.waitForTimeout(1500);
  await castB.start();

  // One trade: everything on the idea the ring rates lowest, so the climb is easy to see.
  const prices = await A.locator('.idea').evaluateAll((els) => els.map((e) => parseFloat(e.querySelector('.idea-pct')?.textContent || '0')));
  let k = prices.indexOf(Math.min(...prices));
  if (k < 0) k = 2;
  const card = `.idea >> nth=${k}`;
  const letter = (await A.locator(card).locator('.letter').first().innerText().catch(() => '')) || '';
  await A.locator(card).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  await beat(900);
  // Captions quote the screen, so read the price as it shows now (labelled bots keep trading).
  await mark('card', card, { letter, price: parseFloat(await A.locator(card).locator('.idea-pct').innerText()) });
  await beat(1500);
  await A.locator(card).locator('.buy').click();
  await A.waitForSelector('[data-testid=confirm-buy]');
  await beat(900);
  await A.locator('.presets .chip', { hasText: 'All in' }).click();
  await beat(900);
  await mark('sheet', '.modal.sheet');
  await beat(2600);
  const moves = await A.locator('.modal.sheet div', { hasText: 'Price moves' }).last().locator('b').innerText();
  await mark('confirm', '[data-testid=confirm-buy]', { moves });
  await beat(600);
  await A.click('[data-testid=confirm-buy]');
  // Back up to the sky, to watch the balloon climb.
  await A.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await beat(700);
  await mark('traded', '[data-testid=sky-race]', { price: parseFloat(await A.locator(card).locator('.idea-pct').innerText()) });
  await beat(5500);
  await mark('traded-end', card, { price: parseFloat(await A.locator(card).locator('.idea-pct').innerText()) });
  await castB.stop();
  await ctxB.close();

  // Behind the curtain.
  await A.click('[data-testid=curtain]');
  await A.waitForSelector('.curtain .mm');
  await beat(800);
  await mark('curtain', '.curtain');
  await beat(4500);
  await A.keyboard.press('Escape');
  await beat(800);

  // The bell, the envelope, the check, the gift.
  await mark('bell-click', '[data-testid=ring-bell]');
  await beat(600);
  await A.click('[data-testid=ring-bell]');
  await mark('bell');
  await A.waitForSelector('.reveal .ranking', { timeout: 30000 });
  await beat(1500);
  await mark('ranking', '.reveal .ranking');
  await A.waitForSelector('.stamp.ok', { timeout: 30000 });
  await A.locator('.stamp').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  await beat(900);
  await mark('verified', '.stamp', { text: await A.locator('.stamp').innerText() });
  await A.waitForSelector('.gift-found', { timeout: 30000 });
  await beat(300);
  await A.locator('.gift-found').scrollIntoViewIfNeeded();
  await beat(600);
  await mark('gift', '.gift-found', { text: await A.locator('.gf-title').innerText() });
  await beat(4000);

  // Verify it yourself: the same fingerprint as the sealed envelope before trading.
  await A.waitForSelector('[data-testid=verify-open]', { timeout: 30000 });
  await A.locator('[data-testid=verify-open]').scrollIntoViewIfNeeded();
  await beat(500);
  await A.click('[data-testid=verify-open]');
  await A.waitForSelector('.modal');
  await beat(1000);
  await mark('verify', '.modal');
  await beat(4500);
  await A.keyboard.press('Escape');

  // The next step: start a ring for someone.
  await A.goto(BASE + '/?3d');
  await A.waitForSelector('.hero-art.ready', { timeout: 30000 });
  await beat(800);
  await mark('cta', '.hero-sub', { link: await rect(A, 'a.hero-link') });
  await beat(4500);
  await mark('end');
  await castA.stop();
  await ctxA.close();
  await b.close();

  fs.writeFileSync(path.join(OUT, 'capture.json'), JSON.stringify({ base: BASE, dpr: DPR, view: VIEW, marks, frames }, null, 1));
  console.log(`frames: A ${frames.A.length}, B ${frames.B.length}`);
})();
