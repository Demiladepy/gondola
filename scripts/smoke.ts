import { TestClient, post } from './client';
import { verify } from '../shared/seal';

const base = process.argv[2] ?? 'http://localhost:8888';
const ok = (c: boolean, m: string) => {
  console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`);
  if (!c) process.exitCode = 1;
};

const t0 = Date.now();
const { data: s } = await post(base, '/api/sample', { mode: 'trade' });
ok(!!s.ringId, `sample ring created: ${s.ringId}`);
const a = new TestClient(base);
await a.connect();
a.send({ t: 'hello', ringId: s.ringId, hostToken: s.hostToken });
await a.wait((m) => m.t === 'snapshot');
ok(a.snap!.phase === 'market', `market open in ${Date.now() - t0}ms`);
ok(!!a.snap!.commitment && /^[0-9a-f]{64}$/.test(a.snap!.commitment), 'commitment published before trading');
ok(a.snap!.players.filter((p) => p.isBot).length === 4, 'four labelled bots');
ok(a.snap!.ideas.length === 6, 'six real ideas tradable (decoys never listed)');
a.send({ t: 'join', handle: 'Tester' });
const j: any = await a.wait((m) => m.t === 'joined');
ok(!!j.playerToken, 'joined with token');

const b = new TestClient(base);
await b.connect();
b.send({ t: 'hello', ringId: s.ringId });
await b.wait((m) => m.t === 'snapshot');
const idea = a.snap!.ideas[2].id;
const before = a.snap!.prices[2];
a.send({ t: 'trade', clientTradeId: 'trade-0001', ideaId: idea, spend: 20 });
const ack: any = await a.wait((m) => m.t === 'tradeAck');
ok(ack.ok && ack.shares > 0, `trade ok: ${ack.shares} shares for 20 points`);
const seen: any = await b.wait((m) => m.t === 'tape' && m.entries.some((e) => e.kind === 'trade' && e.handle === 'Tester'));
ok(!!seen, 'second browser saw the trade over its socket');
const pr: any = await b.wait((m) => m.t === 'prices');
ok(pr.prices[2] > before, `price moved ${(before * 100).toFixed(1)}% → ${(pr.prices[2] * 100).toFixed(1)}% on both screens`);
a.send({ t: 'trade', clientTradeId: 'trade-0001', ideaId: idea, spend: 20 });
const dup: any = await a.wait((m) => m.t === 'tradeAck' && (m as any).duplicate);
ok(dup.duplicate === true, 'duplicate client_trade_id ignored');
const you: any = a.msgs.filter((m) => m.t === 'you').at(-1);
ok(Math.abs(you.you.points - 80) < 0.01, `points after one trade: ${you.you.points}`);

a.send({ t: 'bell' });
await a.wait((m) => m.t === 'snapshot' && m.ring.phase === 'closed');
ok(true, 'bell rang, market closed');
const rev: any = await a.wait((m) => m.t === 'snapshot' && m.ring.phase === 'revealed', 12000);
const r = rev.ring.reveal;
ok(!!r, 'envelope opened');
const v = await verify({ ringId: s.ringId, ranking: r.ranking, salt: r.salt }, r.commitment);
ok(v && r.commitment === a.snap!.commitment, 'client re-verified the fingerprint: Verified');
ok(r.ranking.find((c: any) => c.real).id === r.winningIdeaId, 'winner = highest-ranked real idea');
ok(rev.ring.yourRank != null, `own rank delivered privately: ${JSON.stringify(rev.ring.yourRank)}`);
a.close();
b.close();
console.log('done in', Date.now() - t0, 'ms');
setTimeout(() => process.exit(), 100);
