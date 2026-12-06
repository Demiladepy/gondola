/**
 * Records the judge path as a captioned video, for the README and the submission.
 *   BASE=http://localhost:8888 node scripts/record.cjs
 *   → evidence/demo/judge-path.mp4 (captions burned in) and judge-path.srt (the same captions, as a file)
 * Each caption is stamped at the moment its beat starts, so the text always matches what's on screen.
 */
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { renameSync, readdirSync, rmSync, mkdirSync, writeFileSync } = require('node:fs');
const BASE = process.env.BASE || 'http://localhost:8888';
const DIR = 'evidence/demo';
const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy;
const SITE = process.env.SITE || 'gondola-ring.netlify.app';

(async () => {
  mkdirSync(DIR + '/raw', { recursive: true });
  const b = await chromium.launch({
    // SwiftShader gives headless Chromium WebGL, so the 3D views record as a visitor sees them.
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    ...(PROXY && !BASE.includes('localhost') ? { proxy: { server: PROXY } } : {}),
  });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, recordVideo: { dir: DIR + '/raw', size: { width: 1280, height: 720 } }, ignoreHTTPSErrors: true });
  const p = await ctx.newPage();
  const t0 = Date.now();
  const caps = [];
  const cap = (text) => {
    const at = (Date.now() - t0) / 1000;
    if (caps.length) caps[caps.length - 1].end = at;
    caps.push({ start: at, end: null, text });
  };
  const beat = (ms) => p.waitForTimeout(ms);

  // ?3d: this headless browser renders WebGL in software, which Gondola would otherwise answer with the 2D art.
  await p.goto(BASE + '/?3d', { waitUntil: 'domcontentloaded' });
  cap('Gondola: friends trade points on what someone will love.\nA sealed ranking decides. Points, never money.');
  await p.waitForSelector('[data-testid=howto]');
  await beat(3200);
  cap('A first visit opens with a 20-second how-to.');
  await beat(2600);
  await p.click('[data-testid=howto-close]', { force: true });
  cap('The whole game on one screen. The balloons are live 3D (three.js).');
  await beat(3500);
  await p.mouse.wheel(0, 500); await beat(1800);
  await p.mouse.wheel(0, -500); await beat(700);
  cap('Try the sample ring: a fictional recipient, labelled bots, no signup.');
  await p.click('[data-testid=try-sample]');
  await p.waitForSelector('[data-testid=handle]'); await beat(800);
  await p.type('[data-testid=handle]', 'Rachel', { delay: 90 }); await beat(500);
  await p.click('[data-testid=join]');
  await p.waitForSelector('[data-testid=handle]', { state: 'detached' });
  cap('Every idea is a balloon. Its height is its price,\nupdated live over WebSockets on Netlify Server.');
  await beat(4500);
  const buys = p.locator('.idea .buy');
  cap('Spend points on the idea you think is their #1.');
  await buys.nth(2).click(); await beat(1400);
  await p.click('[data-testid=confirm-buy]');
  cap('Your trade lands in milliseconds, and every screen in the ring moves.');
  await beat(3500);
  await buys.nth(4).click(); await beat(1000);
  await p.click('[data-testid=confirm-buy]'); await beat(2600);
  cap('Behind the curtain: one Netlify Server process holds the market,\nevery socket and the AI loops. This panel shows it live.');
  await p.click('[data-testid=curtain]'); await beat(4500);
  await p.keyboard.press('Escape'); await beat(600);
  cap('The bell ends trading.');
  await p.click('[data-testid=ring-bell]');
  await beat(4500);
  cap('The envelope opens: the recipient’s sealed ranking.\nYour browser re-checks the salted seal itself.');
  await beat(6500);
  cap('Their top real idea becomes the gift.\nScores go to whoever read them best.');
  await beat(5000);
  await p.mouse.wheel(0, 600);
  cap('Then a gift plan, a plan B, and a card your friends signed.');
  await beat(3000);
  await p.mouse.wheel(0, 600); await beat(1500);
  cap(`Play it: ${SITE}`);
  await beat(2500);
  caps[caps.length - 1].end = (Date.now() - t0) / 1000;
  await ctx.close();
  await b.close();

  const raw = readdirSync(DIR + '/raw').find((f) => f.endsWith('.webm'));
  renameSync(`${DIR}/raw/${raw}`, `${DIR}/judge-path.webm`);
  rmSync(DIR + '/raw', { recursive: true, force: true });
  const ts = (s) => {
    const ms = Math.max(0, Math.round(s * 1000));
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
  };
  writeFileSync(`${DIR}/judge-path.srt`, caps.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end - 0.05)}\n${c.text}\n`).join('\n'));
  // Burn the captions from an ASS file sized to the video, so the box and type size are exact.
  const at = (x) => {
    const cs = Math.max(0, Math.round(x * 100));
    return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
  };
  const ass = [
    '[Script Info]', 'ScriptType: v4.00+', 'PlayResX: 1280', 'PlayResY: 720', 'WrapStyle: 0', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    // Cream text on a near-opaque night box (colours are &HAABBGGRR).
    'Style: Cap,Inter,30,&H00E3F4FF,&H00E3F4FF,&H1A1F0A12,&H1A1F0A12,1,0,0,0,100,100,0,0,3,12,0,2,80,80,44,1',
    '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...caps.map((c) => `Dialogue: 0,${at(c.start)},${at(c.end - 0.05)},Cap,,0,0,0,,${c.text.replace(/\n/g, '\\N')}`),
  ].join('\n');
  writeFileSync(`${DIR}/raw-captions.ass`, ass);
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${DIR}/judge-path.webm`, '-vf', `ass=${DIR}/raw-captions.ass`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', '-movflags', '+faststart', `${DIR}/judge-path.mp4`]);
    rmSync(`${DIR}/judge-path.webm`); // the mp4 plays everywhere and is smaller
  } catch (e) {
    console.log('no mp4:', e.message);
  }
  rmSync(`${DIR}/raw-captions.ass`, { force: true });
  console.log(`recorded, ${caps.length} captions, ${caps[caps.length - 1].end.toFixed(1)} s`);
})();
