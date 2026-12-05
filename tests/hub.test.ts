import { describe, it, expect } from 'vitest';
import { Hub } from '../server/hub';
import { CONFIG } from '../shared/config';
import type { Conn } from '../server/ring';
import type { ServerMsg } from '../shared/protocol';

function conn(): Conn & { got: ServerMsg[] } {
  const got: ServerMsg[] = [];
  return { id: 'flood', ip: 'test', ringId: null, playerId: null, isHost: false, isRecipient: false, curtain: false, got, send: (m) => got.push(m), close: () => {} };
}

describe('flood guard', () => {
  it('a socket gets a burst, then is told to slow down once, not once per message', async () => {
    const hub = new Hub();
    const c = conn();
    for (let i = 0; i < 200; i++) await hub.onMessage(c, JSON.stringify({ t: 'trade', clientTradeId: `x${i}`, ideaId: 'a', spend: 1 }));
    const handled = c.got.filter((m) => m.t === 'error' && m.code === 'no_ring').length;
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
