/**
 * Accessibility sweep: axe-core (WCAG 2 A and AA rules, plus best practice) on every main screen.
 *   BASE=http://localhost:8888 node scripts/a11y.cjs > evidence/a11y.txt
 * Prints each screen with its violations; a screen with nothing under it passed.
 */
const { chromium, devices } = require('playwright');
const fs = require('fs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = process.env.BASE || 'http://localhost:8888';
async function audit(p, name) {
  await p.addScriptTag({ content: AXE });
  const r = await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'best-practice'] })).violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, t: v.nodes.slice(0, 3).map(x => x.target.join(' ') + ' :: ' + (x.failureSummary||'').split('\n')[1]) })));
  console.log('\n== ' + name); for (const v of r) console.log(`${v.impact} ${v.id} x${v.n}: ${v.help}\n   ${v.t.join('\n   ')}`);
}
(async () => {
  const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch(PROXY && !BASE.includes('localhost') ? { proxy: { server: PROXY } } : {});
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto(BASE + '/'); await p.waitForSelector('[data-testid=howto]'); await p.waitForTimeout(1500); await audit(p, 'how-to card');
  await p.click('[data-testid=howto-close]', { force: true }); await p.waitForTimeout(800); await audit(p, 'landing');
  await p.goto(BASE + '/new'); await p.waitForTimeout(1000); await audit(p, 'new');
  await p.goto(BASE + '/'); await p.click('[data-testid=try-sample]'); await p.waitForSelector('[data-testid=handle]'); await audit(p, 'join gate');
  await p.fill('[data-testid=handle]', 'Axe'); await p.click('[data-testid=join]'); await p.waitForSelector('.idea .buy'); await p.waitForTimeout(1500); await audit(p, 'market');
  await p.locator('.idea .buy').first().click(); await p.waitForTimeout(500); await audit(p, 'trade sheet');
  const id = new URL(p.url()).pathname.split('/')[2];
  await p.keyboard.press('Escape');
  const t = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await t.goto(BASE + '/r/' + id + '/tv'); await t.waitForTimeout(2500); await audit(t, 'party screen');
  await p.click('[data-testid=ring-bell]').catch(e => console.log('no bell', e.message));
  await p.waitForSelector('.plan, .reveal', { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(4000); await audit(p, 'reveal');
  await p.click('[data-testid=replay-open]').catch(() => {}); await p.waitForTimeout(1000); await audit(p, 'replay');
  for (const x of ['/privacy', '/how']) { await p.goto(BASE + x); await p.waitForTimeout(800); await audit(p, x); }
  const ph = await b.newPage({ ...devices['iPhone 13'] });
  await ph.goto(BASE + '/'); await ph.waitForTimeout(1500); await audit(ph, 'phone landing');
  // Keyboard only: how-to card → sample → join → buy → confirm, with no mouse.
  const k = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await k.goto(BASE + '/'); await k.waitForSelector('[data-testid=try-sample]');
  await k.waitForSelector('[data-testid=howto]');
  let steps = 0;
  const tabTo = async (sel) => {
    for (let i = 0; i < 80; i++) {
      await k.keyboard.press('Tab'); steps++;
      if (await k.evaluate((s) => document.activeElement?.matches(s), sel)) return true;
    }
    return false;
  };
  const ok = [];
  ok.push(['the how-to card opens with its button focused', await k.evaluate(() => document.activeElement?.matches('[data-testid=howto-cta]'))]);
  await k.keyboard.press('Tab'); await k.keyboard.press('Tab'); steps += 2;
  ok.push(['Tab stays inside the how-to card', await k.evaluate(() => !!document.activeElement?.closest('[data-testid=howto]'))]);
  ok.push(['tab back to its Try a sample ring button', await tabTo('[data-testid=howto-cta]')]);
  await k.keyboard.press('Enter');
  await k.waitForSelector('[data-testid=handle]');
  ok.push(['handle field focused on open', await k.evaluate(() => document.activeElement?.matches('[data-testid=handle]'))]);
  await k.keyboard.type('Keys'); await k.keyboard.press('Enter');
  await k.waitForSelector('[data-testid=handle]', { state: 'detached' });
  await k.waitForSelector('.idea .buy');
  ok.push(['the join dialog closed and handed focus back to the page', await k.evaluate(() => !document.activeElement || document.activeElement === document.body || !document.activeElement.closest('[role=dialog]'))]);
  ok.push(['tab to a Buy button', await tabTo('.idea .buy')]);
  const before = await k.locator('.points b').innerText();
  await k.keyboard.press('Enter');
  await k.waitForSelector('[data-testid=confirm-buy]');
  ok.push(['tab to Confirm', await tabTo('[data-testid=confirm-buy]')]);
  await k.keyboard.press('Enter');
  ok.push(['points changed', await k.waitForFunction((b) => document.querySelector('.points b')?.textContent !== b, before, { timeout: 10000 }).then(() => true, () => false)]);
  console.log('\n== keyboard only (' + steps + ' Tab presses)');
  for (const [n, v] of ok) console.log((v ? 'PASS  ' : 'FAIL  ') + n);
  await b.close();
  console.log('\naxe-core ' + require('axe-core/package.json').version + ', ' + new Date().toISOString());
})();
