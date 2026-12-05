/**
 * Long-ring proof on a deployed site: does a 1-hour ring's bell ring on time when nobody is connected?
 *
 *   tsx scripts/long-ring.ts start [base]   open a 1-hour ring, seal it, trade, sign the card, then disconnect everyone
 *   tsx scripts/long-ring.ts check [base]   run after the bell time: read when the bell actually rang
 *
 * The check reads `closedAt`, which the server stamps at the moment the bell rings. If the bell had waited
 * for this check to wake the server, closedAt would be the check time instead of the scheduled time.
 * Writes evidence/live/long-ring.json.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { TestClient, post } from './client';
import type { RingSnapshot, ServerMsg } from '../shared/protocol';

const [mode = 'start', base = 'https://gondola-ring.netlify.app'] = process.argv.slice(2);
const OUT = 'evidence/live/long-ring.json';
mkdirSync('evidence/live', { recursive: true });

const health = async () => (await (await fetch(`${base}/api/health`)).json()) as { instanceId: string; uptimeSec: number };
const snapOf = (c: TestClient, pred: (s: RingSnapshot) => boolean) =>
  c.wait<Extract<ServerMsg, { t: 'snapshot' }>>((m) => m.t === 'snapshot' && pred(m.ring), 30000).then((m) => m.ring);

async function start() {
  const { status, data } = await post(base, '/api/rings', { recipient: 'Isaac', occasion: 'Farewell', budget: 'mid', handle: 'Caleb', marketSeconds: 3600 });
  if (status !== 200) throw new Error(`create failed ${status} ${JSON.stringify(data)}`);
  const host = new TestClient(base);
  await host.connect();
  host.send({ t: 'hello', ringId: data.ringId, hostToken: data.hostToken, playerToken: data.playerToken });
  await snapOf(host, (s) => s.phase === 'ideas');
  for (const i of ['A night at a planetarium', 'A woodworking weekend', 'Vinyl from his first concert year']) host.send({ t: 'idea', text: i });
  await snapOf(host, (s) => s.ideaCount === 3);
  host.send({ t: 'lock', marketSeconds: 3600, bots: true });
  const sealing = await snapOf(host, (s) => s.phase === 'sealing');
  const rc = new TestClient(base);
  await rc.connect();
  rc.send({ t: 'hello', ringId: data.ringId, recipientToken: data.recipientToken });
  const taste = await snapOf(rc, (s) => !!s.tasteCards?.length);
  rc.send({ t: 'seal', ranking: taste.tasteCards!.map((c) => c.id) });
  const market = await snapOf(host, (s) => s.phase === 'market');
  host.send({ t: 'trade', clientTradeId: `long-${Date.now()}`, ideaId: market.ideas[1].id, spend: 20 });
  await host.wait((m) => m.t === 'tradeAck', 15000);
  host.send({ t: 'note', text: 'Safe travels, Isaac. The ring will miss you.' });
  await host.wait((m) => m.t === 'notes', 15000);
  const h = await health();
  host.close();
  rc.close();
  const rec = {
    ringId: data.ringId,
    startedAt: new Date().toISOString(),
    marketSeconds: market.marketSeconds,
    botsEnabled: market.botsEnabled,
    botsInRing: sealing.players.filter((p) => p.isBot).length,
    marketEndsAt: new Date(market.marketEndsAt!).toISOString(),
    instanceAtStart: h.instanceId,
    socketsLeftOpen: 0,
  };
  writeFileSync(OUT, JSON.stringify({ start: rec }, null, 2));
  console.log(rec);
}

async function check() {
  const prev = JSON.parse(readFileSync(OUT, 'utf8'));
  const checkedAt = Date.now();
  const before = await health(); // the first request: if the server was asleep, this wakes it
  const c = new TestClient(base);
  await c.connect();
  c.send({ t: 'hello', ringId: prev.start.ringId, spectate: true });
  const s = await snapOf(c, () => true);
  c.close();
  const endsAt = Date.parse(prev.start.marketEndsAt);
  const result = {
    checkedAt: new Date(checkedAt).toISOString(),
    phase: s.phase,
    closedAt: s.closedAt ? new Date(s.closedAt).toISOString() : null,
    bellLateBySec: s.closedAt ? Math.round((s.closedAt - endsAt) / 1000) : null,
    checkCameAfterBellBySec: Math.round((checkedAt - endsAt) / 1000),
    instanceAtCheck: before.instanceId,
    sameInstanceAsStart: before.instanceId === prev.start.instanceAtStart,
    uptimeAtCheckSec: before.uptimeSec,
    cardSignatures: s.noteCount,
    winningIdeaId: s.reveal?.winningIdeaId ?? null,
  };
  writeFileSync(OUT, JSON.stringify({ ...prev, check: result }, null, 2));
  console.log(result);
}

(mode === 'check' ? check() : start()).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
