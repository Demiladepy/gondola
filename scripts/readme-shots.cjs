/**
 * The README's pictures, taken from the live site with WebGL on (SwiftShader), so the 3D views are what you see.
 *   BASE=https://gondola-ring.netlify.app node scripts/readme-shots.cjs → evidence/readme/*.jpg
 */
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8888';
const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy;
const OUT = 'evidence/readme';
(async () => {
  const b = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    ...(PROXY && !BASE.includes('localhost') ? { proxy: { server: PROXY } } : {}),
  });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, ignoreHTTPSErrors: true });
  await ctx.addInitScript(() => { for (const k of ['visitor', 'guest', 'recipient']) localStorage.setItem('gondola:howto:' + k, '1'); });
  const shot = (p, name, opts = {}) => p.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 82, ...opts });
  const p = await ctx.newPage();
  await p.goto(BASE + '/?3d'); // software WebGL here, which the site would answer with 2D art
  await p.waitForSelector('[data-testid=hero-3d]');
  await p.waitForTimeout(4500);
  await shot(p, 'hero');
  await p.click('[data-testid=try-sample]');
  await p.fill('[data-testid=handle]', 'Rachel');
  await p.click('[data-testid=join]');
  await p.waitForSelector('[data-testid=sky-race]');
  await p.waitForTimeout(9000);
  await shot(p, 'market');
  await p.locator('.chart-card').screenshot({ path: `${OUT}/sky-race.jpg`, type: 'jpeg', quality: 88 });
  const u = new URL(p.url());
  const tv = await ctx.newPage();
  await tv.goto(u.origin + u.pathname.replace(/\/$/, '') + '/tv?3d');
  await tv.waitForSelector('[data-testid=sky-race]');
  await tv.waitForTimeout(6000);
  await shot(tv, 'party-screen');
  await p.bringToFront();
  await p.click('[data-testid=ring-bell]');
  await p.waitForSelector('text=Verified', { timeout: 40000 });
  await p.waitForTimeout(2500);
  await shot(p, 'reveal');
  await b.close();
  console.log('done');
})();
