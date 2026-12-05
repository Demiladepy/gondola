/**
 * Records the 60-second judge path as a video, for the README and the submission (silent: add a voiceover).
 *   BASE=http://localhost:8888 node scripts/record.cjs   → evidence/demo/judge-path.mp4 (stays .webm without ffmpeg)
 */
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { renameSync, readdirSync, rmSync, mkdirSync } = require('node:fs');
const BASE = process.env.BASE || 'http://localhost:8888';
const DIR = 'evidence/demo';
const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy;

(async () => {
  mkdirSync(DIR + '/raw', { recursive: true });
  const b = await chromium.launch(PROXY && !BASE.includes('localhost') ? { proxy: { server: PROXY } } : {});
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, recordVideo: { dir: DIR + '/raw', size: { width: 1280, height: 720 } }, ignoreHTTPSErrors: true });
  const p = await ctx.newPage();
  const beat = (ms) => p.waitForTimeout(ms);
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-testid=try-sample]');
  await beat(3500);
  await p.mouse.wheel(0, 500); await beat(1800);
  await p.mouse.wheel(0, -500); await beat(900);
  await p.click('[data-testid=try-sample]');
  await p.waitForSelector('[data-testid=handle]'); await beat(800);
  await p.type('[data-testid=handle]', 'Rachel', { delay: 90 }); await beat(500);
  await p.click('[data-testid=join]');
  await p.waitForSelector('[data-testid=handle]', { state: 'detached' });
  await beat(4500); // watch the bots trade and the commentary
  const buys = p.locator('.idea .buy');
  await buys.nth(2).click(); await beat(1400);
  await p.click('[data-testid=confirm-buy]'); await beat(3500);
  await buys.nth(4).click(); await beat(1000);
  await p.click('[data-testid=confirm-buy]'); await beat(3000);
  await p.click('[data-testid=curtain]'); await beat(4000);
  await p.keyboard.press('Escape'); await beat(800);
  await p.click('[data-testid=ring-bell]');
  await beat(16000); // the bell, the envelope, the seal check
  await p.mouse.wheel(0, 600); await beat(3000);
  await p.mouse.wheel(0, 600); await beat(3000);
  await ctx.close();
  await b.close();
  const raw = readdirSync(DIR + '/raw').find((f) => f.endsWith('.webm'));
  renameSync(`${DIR}/raw/${raw}`, `${DIR}/judge-path.webm`);
  rmSync(DIR + '/raw', { recursive: true, force: true });
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${DIR}/judge-path.webm`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', '-movflags', '+faststart', `${DIR}/judge-path.mp4`]);
    rmSync(`${DIR}/judge-path.webm`); // the mp4 plays everywhere and is smaller
  } catch (e) {
    console.log('no mp4:', e.message);
  }
  console.log('recorded');
})();
