/**
 * Concurrent-socket load test. Opens RINGS sample rings with PER_RING human players each, all trading
 * for DURATION seconds, and measures what a player feels:
 *   - ack latency: trade sent → tradeAck received by the trader
 *   - fan-out latency: trade sent → the same trade arriving on another player's socket in that ring
 * Local runs need the harness started with --trust-xff so each simulated player is its own client.
 * Usage: tsx scripts/load.ts [base] [rings] [perRing] [seconds]   → evidence/load.json
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { TestClient, post } from './client';

const base = process.argv[2] ?? 'http://localhost:8888';
const RINGS = Number(process.argv[3] ?? 5);
const PER_RING = Number(process.argv[4] ?? 36);
const DURATION = Number(process.argv[5] ?? 30);
const fakeIp = (i: number) => `10.9.${(i >> 8) & 255}.${i & 255}`;

const acks: number[] = [];
const fanout: number[] = [];
const errors: Record<string, number> = {};
const bump = (k: string) => (errors[k] = (errors[k] ?? 0) + 1);
let sent = 0;
const timedOut: { p: Player; id: string; ideaId: string }[] = [];
let ok = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Player = { c: TestClient; handle: string; ideas: string[]; sentAt: number[] };
const healthSamples: any[] = [];

async function setupRing(r: number): Promise<Player[]> {
  const { status, data } = await post(base, '/api/sample', { mode: 'trade' }, { 'x-forwarded-for': fakeIp(5000 + r) });
  if (status !== 200) throw new Error(`sample ring ${r}: HTTP ${status} ${JSON.stringify(data)}`);
  const players: Player[] = [];
  for (let i = 0; i < PER_RING; i++) {
    const n = r * PER_RING + i;
    const c = new TestClient(base, { 'x-forwarded-for': fakeIp(n) });
    await c.connect();
    c.send({ t: 'hello', ringId: data.ringId });
    await c.wait((m) => m.t === 'snapshot');
    const handle = `Load${n}`;
    c.send({ t: 'join', handle });
    await c.wait((m) => m.t === 'joined');
    players.push({ c, handle, ideas: c.snap!.ideas.map((x) => x.id), sentAt: [] });
  }
  // Player 0 is the observer for fan-out: it sees every other player's trades on its own socket.
  const obs = players[0];
  const byHandle = new Map(players.map((p) => [p.handle, p]));
  obs.c.ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.t !== 'tape') return;
    for (const e of m.entries) {
      if (e.kind !== 'trade' || e.handle === obs.handle) continue;
      const p = byHandle.get(e.handle);
      const t = p?.sentAt.shift();
      if (t != null) fanout.push(performance.now() - t);
    }
  });
  return players;
}

async function trader(p: Player, until: number) {
  let k = 0;
  await sleep(Math.random() * 2000);
  while (performance.now() < until) {
    const id = `${p.handle}-${k++}`;
    const t0 = performance.now();
    p.sentAt.push(t0);
    sent++;
    const lastIdea = p.ideas[Math.floor(Math.random() * p.ideas.length)];
    p.c.send({ t: 'trade', clientTradeId: id, ideaId: lastIdea, spend: 1 });
    try {
      const a: any = await p.c.wait((m: any) => m.t === 'tradeAck' && m.clientTradeId === id, 10000);
      acks.push(performance.now() - t0);
      if (a.ok) ok++;
      else bump(a.error ?? 'rejected'), p.sentAt.pop();
    } catch {
      bump('ack timeout');
      timedOut.push({ p, id, ideaId: lastIdea });
    }
    p.c.msgs.length = 0; // keep memory flat
    await sleep(1500 + Math.random() * 2000);
  }
}

const pct = (a: number[], q: number) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))] * 10) / 10;
};

const tSetup = performance.now();
const rings = [];
for (let r = 0; r < RINGS; r++) rings.push(await setupRing(r));
const setupMs = Math.round(performance.now() - tSetup);
const all = rings.flat();
console.log(`${all.length} sockets open across ${RINGS} rings in ${setupMs}ms. Trading for ${DURATION}s…`);

const until = performance.now() + DURATION * 1000;
const hp = setInterval(async () => {
  try {
    healthSamples.push(await (await fetch(base + '/api/health')).json());
  } catch {}
}, 2000);
const t0 = performance.now();
await Promise.all(all.map((p) => trader(p, until)));
const elapsed = (performance.now() - t0) / 1000;
clearInterval(hp);
await sleep(500);

// Any trade whose ack never arrived: resend the same id. "duplicate" means the server had settled it and
// only the ack was lost on the way back; a fresh accept means the trade itself never reached the server.
const unacked = { total: timedOut.length, settledAckLost: 0, neverReachedServer: 0, unknown: 0 };
for (const t of timedOut) {
  t.p.c.send({ t: 'trade', clientTradeId: t.id, ideaId: t.ideaId, spend: 1 });
  try {
    const a: any = await t.p.c.wait((m: any) => m.t === 'tradeAck' && m.clientTradeId === t.id, 10000);
    if (a.duplicate) unacked.settledAckLost++;
    else unacked.neverReachedServer++;
  } catch {
    unacked.unknown++;
  }
}

const result = {
  base,
  ranAt: new Date().toISOString(),
  sockets: all.length,
  rings: RINGS,
  playersPerRing: PER_RING,
  durationSec: Math.round(elapsed * 10) / 10,
  setupMs,
  tradesSent: sent,
  tradesAccepted: ok,
  tradesPerSec: Math.round((sent / elapsed) * 10) / 10,
  errors,
  unacked,
  ackMs: { p50: pct(acks, 0.5), p95: pct(acks, 0.95), p99: pct(acks, 0.99), max: pct(acks, 1) },
  fanoutMs: { samples: fanout.length, p50: pct(fanout, 0.5), p95: pct(fanout, 0.95), p99: pct(fanout, 0.99), max: pct(fanout, 1) },
  serverReportedSockets: Math.max(0, ...healthSamples.map((h) => h.sockets ?? 0)),
};
console.log(JSON.stringify(result, null, 2));
const outDir = /localhost|127\.0\.0\.1/.test(base) ? 'evidence' : 'evidence/live';
mkdirSync(outDir, { recursive: true });
writeFileSync(outDir + '/load.json', JSON.stringify(result, null, 2));
for (const p of all) p.c.close();
process.exit(Object.keys(errors).length ? 1 : 0);
