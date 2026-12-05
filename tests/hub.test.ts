import { describe, it, expect } from 'vitest';
import { Hub } from '../server/hub';
import { CONFIG } from '../shared/config';
import type { Conn } from '../server/ring';
import type { ServerMsg } from '../shared/protocol';
import { Ring } from '../server/ring';
import { MemoryStore } from '../server/store';
import { PERSONAS } from '../shared/content';

function conn(): Conn & { got: ServerMsg[] } {
  const got: ServerMsg[] = [];
  return { id: 'flood', ip: 'test', ringId: null, playerId: null, isHost: false, isRecipient: false, curtain: false, got, send: (m) => got.push(m), close: () => {} };
}

describe('flood guard', () => {
  it('a socket gets a burst, then is told to slow down once, not once per message', async () => {
    const hub = new Hub();
    const c = conn();
    for (let i = 0; i < 200; i++) await hub.onMessage(c, JSON.stringify({ t: 'trade', clientTradeId: `x${i}`, ideaId: 'a', spend: 1 }));
    const handled = c.got.filter((m) => m.t === 'error' && m.code === 'no_hello').length;
    const slowed = c.got.filter((m) => m.t === 'error' && m.code === 'slow').length;
    expect(handled).toBeGreaterThanOrEqual(CONFIG.msgBurst);
    expect(handled).toBeLessThan(CONFIG.msgBurst + 5);
    expect(slowed).toBe(1);
  });
  it('pings are never limited', async () => {
    const hub = new Hub();
    const c = conn();
    for (let i = 0; i < 200; i++) await hub.onMessage(c, JSON.stringify({ t: 'ping', at: i }));
    expect(c.got.filter((m) => m.t === 'pong').length).toBe(200);
  });
});

describe('reconnect after a restart', () => {
  it('trades sent right behind hello wait for the ring to load, instead of being refused', async () => {
    const store = new MemoryStore();
    const persona = PERSONAS[0];
    const svc = { store, onDirty: () => {}, onDeleted: () => {} };
    const { ring } = Ring.create({ recipient: persona.name, occasion: persona.occasion, budget: persona.budget, isSample: true, persona }, 'restart-ring', svc);
    await ring.setupSample(persona, 'trade');
    const playerToken = ring.addHostPlayer('Owen');
    const ideaId = ring.rec.ideas[0].id;
    await store.saveRing(ring.toRecord(), [], new Map());
    ring.dispose();
    // A fresh process: the ring is only in the store, so hello has to load it.
    const hub = new Hub();
    hub.store = store;
    const c = conn();
    const hello = hub.onMessage(c, JSON.stringify({ t: 'hello', ringId: 'restart-ring', playerToken }));
    const trade = hub.onMessage(c, JSON.stringify({ t: 'trade', clientTradeId: 'after-restart-1', ideaId, spend: 5 }));
    await Promise.all([hello, trade]);
    for (const r of hub.rings.values()) r.dispose();
    expect(c.got.some((m) => m.t === 'error')).toBe(false);
    expect(c.got.find((m) => m.t === 'tradeAck')).toMatchObject({ clientTradeId: 'after-restart-1', ok: true });
  });
});
