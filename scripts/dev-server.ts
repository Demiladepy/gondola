/**
 * Local Netlify Server harness. Mirrors how Netlify runs netlify/server/index.ts:
 * imports the entry file, runs onStart hooks, polls onHealthCheck hooks, routes requests
 * (static files first, SPA rewrites, then the server for its configured path), hands
 * WebSocket upgrades to upgradeWebSocket() through the same request primitives, and runs
 * onShutdown hooks with a `drained` promise on SIGTERM/SIGINT.
 *
 * Usage: tsx scripts/dev-server.ts [--static dist] [--port 8888]
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const PORT = Number(process.env.PORT ?? opt('--port', '8888'));
const STATIC = args.includes('--static') ? opt('--static', 'dist') : null;

const LIFECYCLE = Symbol.for('@netlify/server/lifecycle');
const PRIMITIVES = Symbol.for('$netlify.requestNodePrimitives');

const entry = await import('../netlify/server/index');
const handler = entry.default as (req: Request, ctx: any) => Promise<Response>;
const lifecycle = (globalThis as any)[LIFECYCLE] ?? { start: [], shutdown: [], health: [] };
const t0 = Date.now();
for (const h of lifecycle.start) await h();
lifecycle.started = true;
console.log(`[harness] start hooks done in ${Date.now() - t0}ms`);

let lastHealth: unknown = null;
for (const { hook, interval } of lifecycle.health) {
  setInterval(async () => {
    try {
      lastHealth = await hook();
    } catch {
      /* counted, ignored */
    }
  }, interval);
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.txt': 'text/plain',
};

async function tryStatic(pathname: string): Promise<{ body: Buffer; type: string } | null> {
  if (!STATIC) return null;
  const p = normalize(join(STATIC, decodeURIComponent(pathname)));
  if (!p.startsWith(normalize(STATIC))) return null;
  try {
    const s = await stat(p);
    const file = s.isDirectory() ? join(p, 'index.html') : p;
    return { body: await readFile(file), type: MIME[extname(file)] ?? 'application/octet-stream' };
  } catch {
    return null;
  }
}

let inflight = 0;
// --trust-xff (local load tests only): take the client IP from x-forwarded-for so each simulated
// player is rate-limited as its own client. On Netlify, context.ip is set by the platform.
const TRUST_XFF = args.includes('--trust-xff');
const ctx = (req: http.IncomingMessage) => ({
  ip: (TRUST_XFF && String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || (req.socket.remoteAddress ?? 'local'),
  server: { region: 'local' },
  deploy: { id: 'local-dev', context: 'dev', published: false },
  geo: {},
  requestId: Math.random().toString(36).slice(2),
});

function toRequest(req: http.IncomingMessage, body?: Buffer): Request {
  const url = `http://${req.headers.host ?? 'localhost'}${req.url}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  return new Request(url, { method: req.method, headers, body: body && body.length ? new Uint8Array(body) : undefined });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/__health') {
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify(lastHealth));
  }
  if (!url.pathname.startsWith('/api/')) {
    // Static first, then SPA rewrites (as in netlify.toml), exactly like the CDN.
    const s = (await tryStatic(url.pathname)) ?? (await tryStatic('/index.html'));
    if (s) {
      res.writeHead(200, { 'content-type': s.type });
      return res.end(s.body);
    }
    res.writeHead(404);
    return res.end('not found');
  }
  inflight++;
  try {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const r = await handler(toRequest(req, Buffer.concat(chunks)), ctx(req));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.writeHead(500);
    res.end(String(e));
  } finally {
    inflight--;
  }
});

server.on('upgrade', async (req, socket, head) => {
  const request = toRequest(req);
  (request as any)[PRIMITIVES] = { request: req, socket, head };
  try {
    await handler(request, ctx(req));
  } catch (e) {
    console.error('[harness] upgrade failed', e);
    socket.destroy();
  }
});

server.listen(PORT, () => console.log(`[harness] Netlify Server harness on http://localhost:${PORT}${STATIC ? ` (static: ${STATIC})` : ''}`));

let stopping = false;
async function stop(sig: string) {
  if (stopping) return;
  stopping = true;
  console.log(`[harness] ${sig}: running shutdown hooks`);
  server.close();
  const drained = new Promise<void>((resolve) => {
    const check = () => (inflight === 0 ? resolve() : setTimeout(check, 50));
    check();
  });
  await Promise.allSettled(lifecycle.shutdown.map((h: any) => h({ drained })));
  console.log('[harness] shutdown complete');
  process.exit(0);
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));
