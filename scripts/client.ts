/** Tiny Node client for the Gondola socket protocol (used by smoke, restore and load tests). */
import WebSocket from 'ws';
import { HttpsProxyAgent } from 'https-proxy-agent';

// When testing a deployed site from behind an HTTPS proxy (as in a sandbox), sockets must use it too.
const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy;
const agentFor = (url: string) => (PROXY && !/localhost|127\.0\.0\.1/.test(url) ? new HttpsProxyAgent(PROXY) : undefined);
import type { ClientMsg, ServerMsg, RingSnapshot } from '../shared/protocol';

export class TestClient {
  ws!: WebSocket;
  msgs: ServerMsg[] = [];
  snap: RingSnapshot | null = null;
  waiters: { pred: (m: ServerMsg) => boolean; res: (m: ServerMsg) => void }[] = [];
  constructor(public base: string, public headers: Record<string, string> = {}) {}
  connect(): Promise<void> {
    return new Promise((res, rej) => {
      this.ws = new WebSocket(this.base.replace(/^http/, 'ws') + '/api/ws', { headers: this.headers, agent: agentFor(this.base) });
      this.ws.on('open', () => res());
      this.ws.on('error', rej);
      this.ws.on('message', (d) => {
        const m = JSON.parse(String(d)) as ServerMsg;
        this.msgs.push(m);
        if (m.t === 'snapshot') this.snap = m.ring;
        this.waiters = this.waiters.filter((w) => (w.pred(m) ? (w.res(m), false) : true));
      });
    });
  }
  send(m: ClientMsg) {
    this.ws.send(JSON.stringify(m));
  }
  wait<T extends ServerMsg>(pred: (m: ServerMsg) => boolean, ms = 15000): Promise<T> {
    const hit = this.msgs.find(pred);
    if (hit) return Promise.resolve(hit as T);
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('timeout waiting')), ms);
      this.waiters.push({ pred, res: (m) => (clearTimeout(t), res(m as T)) });
    });
  }
  close() {
    this.ws.close();
  }
}

export async function post(base: string, path: string, body: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
}
