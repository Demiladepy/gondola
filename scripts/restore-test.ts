/** Kill the server mid-market, restart it, and check the ring resumes with the same prices. */
import { spawn, type ChildProcess } from 'node:child_process';
import { TestClient, post } from './client';

const PORT = 8899;
const base = `http://localhost:${PORT}`;
const env = { ...process.env, PORT: String(PORT) };
const ok = (c: boolean, m: string) => {
  console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`);
  if (!c) process.exitCode = 1;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function startServer(): Promise<ChildProcess> {
  return new Promise((res) => {
    const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/dev-server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
    p.stdout!.on('data', (d) => {
      const s = String(d);
      if (s.includes('restored')) process.stdout.write('   server: ' + s);
      if (s.includes('harness on')) res(p);
    });
  });
}

async function snapshotOf(ringId: string, playerToken?: string) {
  const c = new TestClient(base);
  await c.connect();
  c.send({ t: 'hello', ringId, playerToken });
  await c.wait((m) => m.t === 'snapshot');
  const s = c.snap!;
  c.close();
  return s;
}

for (const signal of ['SIGTERM', 'SIGKILL'] as const) {
  console.log(`\n— ${signal} mid-market —`);
  let srv = await startServer();
  const { data } = await post(base, '/api/sample', { mode: 'trade' });
  const c = new TestClient(base);
  await c.connect();
  c.send({ t: 'hello', ringId: data.ringId });
  await c.wait((m) => m.t === 'snapshot');
  c.send({ t: 'join', handle: 'Restorer' });
  const j: any = await c.wait((m) => m.t === 'joined');
  c.send({ t: 'trade', clientTradeId: 'restore-1', ideaId: c.snap!.ideas[0].id, spend: 25 });
  await c.wait((m) => m.t === 'tradeAck');
  await sleep(2500); // let bots trade, and let the 1s persistence batch run
  c.close();
  // Bots keep trading, so freeze the comparison point right before the kill:
  // with SIGTERM the shutdown hook flushes; with SIGKILL we lose at most the last batch.
  const before = await snapshotOf(data.ringId, j.playerToken);
  srv.kill(signal);
  await new Promise((r) => srv.once('exit', r));
  const t0 = Date.now();
  srv = await startServer();
  const after = await snapshotOf(data.ringId, j.playerToken);
  console.log(`   back up and snapshot served in ${Date.now() - t0}ms`);
  ok(after.phase === 'market', 'ring resumed in market phase');
  ok(after.commitment === before.commitment, 'same commitment after restart');
  ok(after.you.playerId === before.you.playerId && Math.abs(after.you.points - 75) < 0.01, `player restored with ${after.you.points} points`);
  ok(Math.abs((after.you.holdings[before.ideas[0].id] ?? 0) - (before.you.holdings[before.ideas[0].id] ?? 0)) < 0.01, 'holdings restored');
  const maxDiff = Math.max(...after.prices.map((p, i) => Math.abs(p - before.prices[i])));
  const seqGap = before.lastSeq - after.lastSeq;
  if (signal === 'SIGTERM') {
    // Bots trade right up to shutdown and resume right after restart, so replay every trade on the tape
    // between the two snapshots onto the pre-kill state. Nothing lost, nothing doubled = exact match.
    const q = new Map(before.ideas.map((i) => [i.id, i.q]));
    const between = after.tape.filter((e) => e.kind === 'trade' && e.seq > before.lastSeq);
    for (const e of between) q.set(e.ideaId!, (q.get(e.ideaId!) ?? 0) + (e.shares ?? 0));
    const qDiff = Math.max(...after.ideas.map((i) => Math.abs(i.q - (q.get(i.id) ?? 0))));
    ok(qDiff < 1e-6 && seqGap <= 0, `market state exact after graceful restart (replayed ${between.length} trades across the restart; max q diff ${qDiff.toExponential(1)})`);
  }
  else ok(seqGap <= 4, `hard kill lost ${Math.max(0, seqGap)} tape entries (≤ one 1s batch); price diff ${(maxDiff * 100).toFixed(2)}pp`);
  const c2 = new TestClient(base);
  await c2.connect();
  c2.send({ t: 'hello', ringId: data.ringId, playerToken: j.playerToken });
  await c2.wait((m) => m.t === 'snapshot');
  c2.send({ t: 'trade', clientTradeId: 'restore-1', ideaId: before.ideas[0].id, spend: 25 });
  const dup: any = await c2.wait((m) => m.t === 'tradeAck');
  ok(dup.duplicate === true, 'idempotency survives restart (same client_trade_id ignored)');
  const botTrade = await c2.wait((m) => m.t === 'tape' && m.entries.some((e) => e.kind === 'trade' && e.isBot), 20000).then(() => true, () => false);
  ok(botTrade, 'bots resumed trading after restart');
  c2.close();
  srv.kill('SIGTERM');
  await new Promise((r) => srv.once('exit', r));
}
process.exit();
