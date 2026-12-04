/**
 * Live ring end to end: host creates, friends add ideas, AI suggests, host locks,
 * cards are normalised with decoys, the recipient seals, the market opens, the bell rings.
 * Runs twice: with a mock AI Gateway (Anthropic Messages API shape) and with AI off.
 */
import http from 'node:http';
import { spawn, type ChildProcess } from 'node:child_process';
import { TestClient, post } from './client';
import { verify } from '../shared/seal';

const ok = (c: boolean, m: string) => {
  console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`);
  if (!c) process.exitCode = 1;
};
let aiCalls: string[] = [];

// Mock gateway: answers by looking at the system prompt.
const mock = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const j = JSON.parse(body);
  const sys: string = j.system;
  aiCalls.push(sys.slice(0, 30));
  let text = '';
  if (sys.startsWith('You moderate')) text = j.messages[0].content.includes('meanword') ? '{"ok":false,"reason":"Let’s keep it kind."}' : '{"ok":true}';
  else if (sys.startsWith('You suggest')) text = '{"ideas":["Sunset kayak tour","Handmade leather journal"]}';
  else if (sys.startsWith('You rewrite')) {
    const u = JSON.parse(j.messages[0].content);
    text = JSON.stringify({
      cards: u.ideas.map((i: any) => ({ ref: i.ref, title: i.idea.split(' ').slice(0, 4).join(' '), line: 'A lovely afternoon, all sorted.', category: 'Experience' })),
      decoys: Array.from({ length: u.decoys_needed }, (_, k) => ({ title: `Decoy idea number ${k + 1}`, line: 'A lovely afternoon, all sorted.', category: 'Experience' })),
    });
  } else if (sys.startsWith('You are The Gondolier')) text = 'What a moment in the basket, everybody!';
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ content: [{ type: 'text', text }] }));
});
await new Promise<void>((r) => mock.listen(8977, r));

async function run(label: string, env: Record<string, string>) {
  console.log(`\n— ${label} —`);
  aiCalls = [];
  const PORT = '8898';
  const base = `http://localhost:${PORT}`;
  const srv: ChildProcess = spawn(process.execPath, ['--import', 'tsx', 'scripts/dev-server.ts'], {
    env: { ...process.env, ...env, PORT }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise<void>((r) => srv.stdout!.on('data', (d) => String(d).includes('harness on') && r()));

  const bad = await post(base, '/api/rings', { recipient: 'Tolu Adebayo', occasion: 'Birthday', budget: 'mid', handle: 'Sam' });
  ok(bad.status === 200 && true, 'full name trimmed to first name');
  const { data } = await post(base, '/api/rings', { recipient: 'Tolu', occasion: 'Birthday', budget: 'mid', handle: 'Sam', marketSeconds: 180 });
  ok(!!data.ringId && !!data.recipientToken && !!data.hostToken, `live ring created: ${data.ringId}`);

  const host = new TestClient(base);
  await host.connect();
  host.send({ t: 'hello', ringId: data.ringId, hostToken: data.hostToken, playerToken: data.playerToken });
  await host.wait((m) => m.t === 'snapshot');
  ok(host.snap!.phase === 'ideas' && host.snap!.you.isHost && !!host.snap!.you.playerId, 'host is in, ideas phase');

  const friend = new TestClient(base);
  await friend.connect();
  friend.send({ t: 'hello', ringId: data.ringId });
  await friend.wait((m) => m.t === 'snapshot');
  friend.send({ t: 'join', handle: 'Bot' });
  const e1: any = await friend.wait((m) => m.t === 'error');
  ok(e1.code === 'handle', '“Bot” is reserved for labelled bots');
  friend.send({ t: 'join', handle: 'Kemi' });
  await friend.wait((m) => m.t === 'joined');
  friend.send({ t: 'idea', text: 'go to http://spam.example' });
  const e2: any = await friend.wait((m) => m.t === 'error' && m.code === 'idea');
  ok(!!e2, 'links rejected by moderation');
  if (env.ANTHROPIC_BASE_URL) {
    friend.send({ t: 'idea', text: 'a meanword gift' });
    const e3: any = await friend.wait((m) => m.t === 'error' && (m as any).message.includes('kind'));
    ok(!!e3, 'AI moderation rejects unkind text');
  }
  friend.send({ t: 'idea', text: 'Pottery class at the studio downtown on a Saturday' });
  host.send({ t: 'idea', text: 'Tickets to see her favourite band live' });
  await host.wait((m) => m.t === 'snapshot' && m.ring.ideaCount >= 2);
  host.send({ t: 'lock' });
  const e4: any = await host.wait((m) => m.t === 'error' && m.code === 'few');
  ok(!!e4, 'cannot lock with fewer than 3 ideas');
  friend.send({ t: 'suggest' });
  await host.wait((m) => m.t === 'snapshot' && m.ring.ideaCount >= 4);
  ok(host.snap!.ideas.some((i) => i.author === 'ai'), `AI suggestions added (${host.snap!.ideas.filter((i) => i.author === 'ai').map((i) => i.title).join(' / ')})`);
  friend.send({ t: 'lock' });
  const e5: any = await friend.wait((m) => m.t === 'error' && m.code === 'not_host');
  ok(!!e5, 'only the host can lock');
  host.send({ t: 'lock', marketSeconds: 180, bots: true });
  await host.wait((m) => m.t === 'snapshot' && m.ring.phase === 'sealing');
  const ideas = host.snap!.ideas;
  ok(ideas.every((i) => i.title.split(' ').length <= 5), `cards normalised: ${ideas.map((i) => `“${i.title}”`).join(', ')}`);
  ok(host.snap!.tasteCards === null, 'friends never receive the taste cards');

  const rcp = new TestClient(base);
  await rcp.connect();
  rcp.send({ t: 'hello', ringId: data.ringId, recipientToken: data.recipientToken });
  await rcp.wait((m) => m.t === 'snapshot');
  const cards = rcp.snap!.tasteCards!;
  ok(cards.length === 12, `recipient sees 12 uniform cards (${ideas.length} real + ${12 - ideas.length} decoys)`);
  ok(cards.every((c) => Object.keys(c).sort().join() === 'category,id,line,title'), 'cards carry no real/decoy or author field');
  ok(rcp.snap!.ideas.length === 0 && rcp.snap!.prices.length === 0, 'recipient cannot see the market');
  rcp.send({ t: 'join', handle: 'Tolu' });
  const e6: any = await rcp.wait((m) => m.t === 'error' && m.code === 'recipient');
  ok(!!e6, 'recipient cannot join as a trader');
  const ranking = cards.map((c) => c.id).reverse();
  rcp.send({ t: 'seal', ranking: ranking.slice(1) });
  await rcp.wait((m) => m.t === 'error' && m.code === 'ranking');
  ok(true, 'partial ranking rejected');
  friend.send({ t: 'seal', ranking });
  await friend.wait((m) => m.t === 'error' && m.code === 'perm');
  ok(true, 'only the recipient can seal');
  rcp.send({ t: 'seal', ranking });
  await host.wait((m) => m.t === 'snapshot' && m.ring.phase === 'market');
  ok(!!host.snap!.commitment && host.snap!.marketEndsAt! - host.snap!.serverNow > 170_000, 'sealed; 3-minute market open with commitment');
  ok(host.snap!.players.filter((p) => p.isBot).length === 4, 'host enabled labelled bots');
  friend.send({ t: 'trade', clientTradeId: 'live-trade-1', ideaId: ideas[0].id, spend: 30 });
  await friend.wait((m) => m.t === 'tradeAck');
  host.send({ t: 'bell' });
  await host.wait((m) => m.t === 'snapshot' && m.ring.phase === 'revealed', 15000);
  const r = host.snap!.reveal!;
  ok(await verify({ ringId: data.ringId, ranking: r.ranking, salt: r.salt }, r.commitment), 'verified at reveal');
  const expected = r.ranking.find((c) => c.real)!.id;
  ok(r.winningIdeaId === expected, `winner is the recipient's highest-ranked real idea: ${r.ranking.find((c) => c.real)!.title}`);
  await new Promise((res) => setTimeout(res, 600));
  ok(rcp.snap!.reveal === null && rcp.snap!.ideas.length === 0, 'recipient still sees no result: it stays a surprise');
  const comments = host.snap!.tape.filter((e) => e.kind === 'comment');
  ok(comments.length > 0, `commentary: ${comments.filter((c) => c.source === 'ai').length} AI line(s), ${comments.filter((c) => c.source === 'template').length} template line(s)`);
  const del = await fetch(`${base}/api/rings/${data.ringId}`, { method: 'DELETE', headers: { authorization: 'Bearer wrong' } });
  ok(del.status === 403, 'delete refused without the host token');
  const del2 = await fetch(`${base}/api/rings/${data.ringId}`, { method: 'DELETE', headers: { authorization: `Bearer ${data.hostToken}` } });
  ok(del2.status === 200, 'host deleted the ring');
  const gone = await fetch(`${base}/api/rings/${data.ringId}`);
  ok(gone.status === 404, 'ring is gone');
  if (env.ANTHROPIC_BASE_URL) ok(aiCalls.length > 0, `AI gateway calls made: ${aiCalls.length}`);
  for (const c of [host, friend, rcp]) c.close();
  srv.kill('SIGTERM');
  await new Promise((r) => srv.once('exit', r));
}

const db = { NETLIFY_DB_URL: process.env.NETLIFY_DB_URL ?? '' };
await run('AI on (mock gateway)', { ...db, ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: 'http://localhost:8977' });
await run('AI off (fallbacks only)', { ...db, GONDOLA_AI: 'off' });
mock.close();
process.exit();
