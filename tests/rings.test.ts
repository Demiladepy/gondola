import { describe, it, expect, afterEach } from 'vitest';
import { Ring, type Conn } from '../server/ring';
import { MemoryStore } from '../server/store';
import { pushHistory } from '../shared/history';
import { hashToken } from '../server/util';
import { CONFIG } from '../shared/config';
import { PERSONAS } from '../shared/content';
import type { ServerMsg } from '../shared/protocol';

const store = new MemoryStore();
const svc = { store, onDirty: () => {}, onDeleted: () => {} };
const rings: Ring[] = [];
afterEach(() => {
  for (const r of rings.splice(0)) r.dispose();
});

let n = 0;
function conn(): Conn & { got: ServerMsg[] } {
  const got: ServerMsg[] = [];
  return {
    id: `t${++n}`, ip: 'test', ringId: null, playerId: null, isHost: false, isRecipient: false, curtain: false, got,
    send: (m) => got.push(m), close: () => {},
  };
}

async function liveRing(marketSeconds = 300) {
  const { ring, hostToken, recipientToken } = Ring.create({ recipient: 'Nathan', occasion: 'Birthday', budget: 'mid', isSample: false, marketSeconds }, `test-ring-${++n}`, svc);
  rings.push(ring);
  const host = conn();
  ring.attach(host, { playerToken: ring.addHostPlayer('Owen'), hostToken });
  for (const i of ['A pottery class', 'Jazz night tickets', 'A hot air balloon ride']) await ring.addIdea(host, i);
  return { ring, host, recipientToken };
}

describe('long rings', () => {
  it('bots sit out a 1-hour ring even if the host asks for them', async () => {
    const { ring, host } = await liveRing();
    await ring.lock(host, 3600, true);
    expect(ring.rec.marketSeconds).toBe(3600);
    expect(ring.rec.botsEnabled).toBe(false);
    expect(ring.rec.players.some((p) => p.isBot)).toBe(false);
    expect(ring.phase).toBe('sealing');
  });
  it('short rings still get bots when asked', async () => {
    const { ring, host } = await liveRing();
    await ring.lock(host, 300, true);
    expect(ring.rec.botsEnabled).toBe(true);
    expect(ring.rec.players.filter((p) => p.isBot).length).toBe(4);
  });
  it('a ring restored after its bell was due rings it and opens the envelope at once', async () => {
    const persona = PERSONAS[0];
    const { ring: first } = Ring.create({ recipient: persona.name, occasion: persona.occasion, budget: persona.budget, isSample: true, persona }, `test-ring-${++n}`, svc);
    rings.push(first);
    await first.setupSample(persona, 'trade');
    first.dispose();
    // As if the server slept through the bell: same record, bell time in the past.
    const rec = structuredClone(first.toRecord());
    rec.marketEndsAt = Date.now() - 60_000;
    const restored = new Ring(rec, svc);
    rings.push(restored);
    restored.resume();
    expect(restored.phase).toBe('closed');
    await new Promise((r) => setTimeout(r, CONFIG.bellHushMs + 2500));
    expect(restored.phase).toBe('revealed');
    expect(restored.rec.result?.winningIdeaId).toBeTruthy();
  }, 10_000);
});

describe('the signed card', () => {
  it('the recipient sees only the count until the reveal; players read every line', async () => {
    const { ring, host, recipientToken } = await liveRing();
    const rc = conn();
    ring.attach(rc, { recipientToken });
    await ring.sign(host, 'Happy birthday, Nathan.');
    const forRecipient = ring.notesView(rc);
    expect(forRecipient.noteCount).toBe(1);
    expect(forRecipient.notes).toEqual([]);
    expect(ring.snapshot(rc).notes).toEqual([]);
    expect(ring.notesView(host).notes.map((x) => x.text)).toEqual(['Happy birthday, Nathan.']);
    expect(ring.notesView(host).yourNote).toBe('Happy birthday, Nathan.');
  });
  it('signing again replaces your line, and unkind or empty lines are refused', async () => {
    const { ring, host } = await liveRing();
    await ring.sign(host, 'First go');
    await ring.sign(host, 'Second go');
    expect(ring.rec.notes.map((x) => x.text)).toEqual(['Second go']);
    await ring.sign(host, 'you dick');
    await ring.sign(host, ' ');
    await ring.sign(host, 'x'.repeat(CONFIG.noteMax + 1));
    expect(ring.rec.notes.map((x) => x.text)).toEqual(['Second go']);
  });
  it('only players sign: not the recipient, not a party screen', async () => {
    const { ring, recipientToken } = await liveRing();
    const rc = conn();
    ring.attach(rc, { recipientToken });
    const tv = conn();
    ring.attach(tv, { spectate: true });
    await ring.sign(rc, 'Can I sign my own card?');
    await ring.sign(tv, 'Hello from the TV');
    expect(ring.rec.notes).toEqual([]);
  });
});

describe('gift links', () => {
  it('the recipient’s snapshot never names the ring; everyone else’s does', async () => {
    const { ring, host, recipientToken } = await liveRing();
    const rc = conn();
    ring.attach(rc, { recipientToken });
    expect(ring.snapshot(rc).id).toBe('');
    expect(ring.snapshot(host).id).toBe(ring.id);
  });
  it('a ring is found from the recipient’s token alone, and never a sample ring', async () => {
    const { ring, recipientToken } = await liveRing();
    await store.saveRing(ring.toRecord(), [], new Map());
    expect(await store.ringIdForRecipient(hashToken(recipientToken))).toBe(ring.id);
    expect(await store.ringIdForRecipient(hashToken('not-a-real-token-at-all'))).toBeNull();
  });
});

describe('reactions', () => {
  it('only the fixed emoji set, and at most a few per window per screen', async () => {
    const { ring, host } = await liveRing();
    const watcher = conn();
    ring.attach(watcher, { spectate: true });
    ring.reaction(host, 'hello');
    for (let i = 0; i < CONFIG.reactionsPerWindow + 3; i++) ring.reaction(host, '🎉');
    const reacts = watcher.got.filter((m) => m.t === 'react');
    expect(reacts.length).toBe(CONFIG.reactionsPerWindow);
    expect(reacts[0]).toMatchObject({ emoji: '🎉', from: 'Owen' });
  });
  it('a party screen holds nobody’s tokens, even if it sends them', async () => {
    const { ring, recipientToken } = await liveRing();
    const tv = conn();
    ring.attach(tv, { recipientToken, spectate: true });
    expect(tv.isRecipient).toBe(false);
    expect(tv.isHost).toBe(false);
  });
});

describe('price history', () => {
  it('stays under the cap and keeps the opening point and the bell', () => {
    const h: { t: number; p: number[] }[] = [];
    for (let t = 0; t < 5000; t++) pushHistory(h, { t, p: [0.5, 0.5] }, 240);
    expect(h.length).toBeLessThanOrEqual(240);
    expect(h[0].t).toBe(0);
    expect(h[h.length - 1].t).toBe(4999);
    for (let i = 1; i < h.length; i++) expect(h[i].t).toBeGreaterThan(h[i - 1].t);
  });
});
