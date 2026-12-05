import { upgradeWebSocket, type Context } from '@netlify/server';
import type { ServerMsg } from '../shared/protocol';
import { RING_ID_RE } from '../shared/names';
import { CONFIG } from '../shared/config';
import { hub } from './hub';
import type { Conn } from './ring';
import { RateLimiter, hashToken, log } from './util';

// Per-IP limits, sized for many people behind one address: a party on one Wi-Fi, or a whole office
// trying the sample ring at once. Per-socket flooding is handled separately in the hub.
const createLimiter = new RateLimiter(30, 60 * 60_000);
const sampleLimiter = new RateLimiter(150, 60 * 60_000);
const socketLimiter = new RateLimiter(240, 60_000);
let connSeq = 0;

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });

function ipOf(req: Request, ctx?: Partial<Context>) {
  return ctx?.ip ?? req.headers.get('x-nf-client-connection-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
}

/** A browser-style WebSocket from upgradeWebSocket, wrapped as a Conn. */
function wire(socket: WebSocket, ip: string): Conn {
  const c: Conn = {
    id: `s${++connSeq}`,
    ip,
    ringId: null,
    playerId: null,
    isHost: false,
    isRecipient: false,
    curtain: false,
    send(msg: ServerMsg) {
      if (socket.readyState !== 1) return;
      if (socket.bufferedAmount > 2_000_000) return; // slow client: skip, they'll resync on snapshot
      try {
        socket.send(JSON.stringify(msg));
      } catch {
        /* closed */
      }
    },
    close(code?: number, reason?: string) {
      try {
        socket.close(code, reason);
      } catch {
        /* already closed */
      }
    },
  };
  hub.addConn(c);
  socket.addEventListener('message', (ev: MessageEvent) => {
    if (typeof ev.data === 'string') void hub.onMessage(c, ev.data);
  });
  socket.addEventListener('close', () => hub.removeConn(c));
  socket.addEventListener('error', () => hub.removeConn(c));
  return c;
}

export async function handle(req: Request, ctx?: Context): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (ctx) {
    hub.meta.region = ctx.server?.region ?? hub.meta.region;
    hub.meta.deployId = ctx.deploy?.id ?? hub.meta.deployId;
  }

  try {
    if (path === '/api/ws') {
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'Connect with a WebSocket.' }, 426);
      const ip = ipOf(req, ctx);
      if (!socketLimiter.allow(ip)) return json({ error: 'Too many connections, slow down.' }, 429);
      const { socket, response } = upgradeWebSocket(req, { idleTimeout: 30 });
      wire(socket as unknown as WebSocket, ip);
      return response;
    }

    if (path === '/api/health') {
      return json({
        ok: true,
        instanceId: hub.instanceId,
        uptimeSec: Math.round(process.uptime()),
        rings: hub.rings.size,
        sockets: hub.conns.size,
        store: hub.store?.kind ?? 'starting',
      });
    }

    if (path === '/api/sample' && req.method === 'POST') {
      if (!sampleLimiter.allow(ipOf(req, ctx))) return json({ error: 'Lots of sample rings from here. Try again in a bit.' }, 429);
      const body = (await req.json().catch(() => ({}))) as { mode?: string; persona?: string };
      const mode = body.mode === 'recipient' ? 'recipient' : 'trade';
      return json(await hub.createSampleRing(mode, body.persona));
    }

    if (path === '/api/rings' && req.method === 'POST') {
      if (!createLimiter.allow(ipOf(req, ctx))) return json({ error: 'You’ve started a lot of rings. Try again later.' }, 429);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const ms = Number(body.marketSeconds);
      try {
        return json(
          await hub.createLiveRing({
            recipient: String(body.recipient ?? ''),
            occasion: String(body.occasion ?? ''),
            budget: String(body.budget ?? ''),
            handle: String(body.handle ?? ''),
            marketSeconds: (CONFIG.marketChoices as readonly number[]).includes(ms) ? ms : undefined,
          }),
        );
      } catch (e) {
        const msg = (e as Error).message;
        return json({ error: msg === 'busy' ? 'The sky is full right now. Try again shortly.' : msg }, msg === 'busy' ? 503 : 400);
      }
    }

    const m = path.match(/^\/api\/rings\/([a-z0-9-]+)$/);
    if (m) {
      const id = m[1];
      if (!RING_ID_RE.test(id)) return json({ error: 'Not found' }, 404);
      const ring = await hub.getRing(id);
      if (!ring) return json({ error: 'Not found' }, 404);
      if (req.method === 'DELETE') {
        const auth = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
        if (!auth || hashToken(auth) !== ring.rec.hostTokenHash) return json({ error: 'Only the host can delete this ring.' }, 403);
        ring.dispose('The host deleted this ring.');
        await hub.store.deleteRing(id);
        hub.rings.delete(id);
        return json({ ok: true });
      }
      return json({ id, recipient: ring.rec.recipient, phase: ring.phase, isSample: ring.rec.isSample });
    }

    return json({ error: 'Not found' }, 404);
  } catch (e) {
    log('request error', (e as Error).stack);
    return json({ error: 'Something wobbled on our side.' }, 500);
  }
}
