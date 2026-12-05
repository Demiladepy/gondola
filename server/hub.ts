import { randomBytes } from 'node:crypto';
import { CONFIG, OCCASIONS, BUDGET_BANDS } from '../shared/config';
import { ringName } from '../shared/names';
import { cleanFirstName } from '../shared/moderation';
import type { ClientMsg, CurtainStats } from '../shared/protocol';
import { Ring, pickPersona, type Conn } from './ring';
import { createStore, type Store } from './store';
import * as ai from './ai';
import { hashToken, log, now } from './util';

export interface Meta {
  region: string | null;
  deployId: string | null;
}

/** Everything this one process is holding right now. */
export class Hub {
  rings = new Map<string, Ring>();
  conns = new Set<Conn>();
  store!: Store;
  readonly instanceId = randomBytes(4).toString('hex');
  readonly startedAt = now();
  meta: Meta = { region: null, deployId: null };
  private dirty = new Set<Ring>();
  private flushing = false;
  private loops: ReturnType<typeof setInterval>[] = [];
  persistedSeq = 0;
  tradesAtLastMinute: { t: number; n: number }[] = [];

  async start() {
    this.store = await createStore();
    await this.restore();
    this.loops.push(setInterval(() => void this.flush(), CONFIG.persistEveryMs));
    this.loops.push(setInterval(() => this.pushCurtains(), 2000));
    this.loops.push(setInterval(() => void this.housekeeping(), 10 * 60_000));
    void this.housekeeping();
  }

  private services() {
    return {
      store: this.store,
      onDirty: (r: Ring, urgent?: boolean) => {
        this.dirty.add(r);
        if (urgent) this.flushSoon();
      },
      onDeleted: (r: Ring) => {
        this.rings.delete(r.id);
        this.dirty.delete(r);
      },
    };
  }

  /** onStart: load open rings back into memory and resume their timers and bots. */
  async restore() {
    try {
      const recs = await this.store.loadOpenRings();
      for (const rec of recs) {
        const ring = new Ring(rec, this.services());
        this.rings.set(rec.id, ring);
        ring.resume();
      }
      if (recs.length) log(`restored ${recs.length} open ring(s)`);
    } catch (e) {
      log('restore failed', (e as Error).message);
    }
  }

  private soon: ReturnType<typeof setTimeout> | null = null;
  private flushSoon() {
    if (this.soon) return;
    this.soon = setTimeout(() => {
      this.soon = null;
      if (this.flushing) this.flushSoon(); // a batch is mid-write: try again right after it
      else void this.flush();
    }, 30);
  }

  /** Persist every ring that changed: on a 1s batch, right away for human trades, and on shutdown. */
  async flush() {
    if (this.flushing) return;
    this.flushing = true;
    try {
      const batch = [...this.dirty];
      this.dirty.clear();
      for (const r of batch) {
        const tape = r.pendingTape.splice(0);
        const ids = new Map(r.pendingTradeIds);
        r.pendingTradeIds.clear();
        try {
          await this.store.saveRing(r.toRecord(), tape, ids);
          this.persistedSeq = Math.max(this.persistedSeq, tape.at(-1)?.seq ?? 0);
        } catch (e) {
          log('persist failed for', r.id, (e as Error).message);
          r.pendingTape.unshift(...tape);
          for (const [k, v] of ids) r.pendingTradeIds.set(k, v);
          this.dirty.add(r);
        }
      }
    } finally {
      this.flushing = false;
    }
  }

  async housekeeping() {
    try {
      const n = await this.store.purgeExpired();
      if (n) log(`purged ${n} expired ring(s)`);
    } catch (e) {
      log('purge failed', (e as Error).message);
    }
    const t = now();
    for (const r of this.rings.values()) {
      const expired = r.rec.deleteAfter != null && r.rec.deleteAfter < t;
      const idleRevealed = r.phase === 'revealed' && r.conns.size === 0 && t - r.lastActivity > 30 * 60_000;
      const idleSample = r.rec.isSample && r.conns.size === 0 && t - r.lastActivity > 2 * 3600_000 && r.phase !== 'market';
      if (expired || idleRevealed || idleSample) {
        r.dispose();
        this.rings.delete(r.id);
      }
    }
  }

  async getRing(id: string): Promise<Ring | null> {
    const r = this.rings.get(id);
    if (r) return r;
    const rec = await this.store.loadRing(id).catch(() => null);
    if (!rec) return null;
    const ring = new Ring(rec, this.services());
    this.rings.set(id, ring);
    ring.resume();
    return ring;
  }

  /** A gift link (/g#token) never names the ring: find it from the recipient's token. */
  async ringForRecipient(token: string): Promise<Ring | null> {
    if (token.length < 16 || token.length > 128) return null;
    const h = hashToken(token);
    for (const r of this.rings.values()) if (!r.rec.isSample && r.rec.recipientTokenHash === h) return r;
    const id = await this.store.ringIdForRecipient(h).catch(() => null);
    return id ? this.getRing(id) : null;
  }

  private uniqueName(): string {
    for (let i = 0; i < 20; i++) {
      const n = ringName();
      if (!this.rings.has(n)) return n;
    }
    return `${ringName()}-${randomBytes(2).toString('hex')}`;
  }

  private capacityCheck() {
    if (this.rings.size >= CONFIG.maxRingsInMemory) throw new Error('busy');
  }

  async createLiveRing(input: { recipient: string; occasion: string; budget: string; handle: string; marketSeconds?: number }) {
    this.capacityCheck();
    const recipient = cleanFirstName(input.recipient);
    if (!recipient) throw new Error('Recipient: first name only, letters please.');
    const occasion = (OCCASIONS as readonly string[]).includes(input.occasion) ? input.occasion : 'Just because';
    const budget = BUDGET_BANDS.some((b) => b.id === input.budget) ? input.budget : 'mid';
    const { cleanHandle } = await import('../shared/moderation');
    const handle = cleanHandle(input.handle);
    if (!handle) throw new Error('Your name: short, letters and numbers.');
    const mod = await ai.moderate(`${recipient} ${handle}`, 'names');
    if (!mod.ok) throw new Error(mod.reason ?? 'Try different names.');
    const { ring, hostToken, recipientToken } = Ring.create(
      { recipient, occasion, budget, isSample: false, marketSeconds: input.marketSeconds },
      this.uniqueName(),
      this.services(),
    );
    const playerToken = ring.addHostPlayer(handle);
    this.rings.set(ring.id, ring);
    await this.store.saveRing(ring.toRecord(), [], new Map());
    return { ringId: ring.id, hostToken, recipientToken, playerToken };
  }

  async createSampleRing(mode: 'trade' | 'recipient', personaKey?: string) {
    this.capacityCheck();
    const persona = pickPersona(personaKey);
    const { ring, hostToken, recipientToken } = Ring.create(
      { recipient: persona.name, occasion: persona.occasion, budget: persona.budget, isSample: true, persona },
      this.uniqueName(),
      this.services(),
    );
    this.rings.set(ring.id, ring);
    await ring.setupSample(persona, mode);
    this.dirty.add(ring);
    return { ringId: ring.id, hostToken, recipientToken: mode === 'recipient' ? recipientToken : undefined };
  }

  /* ---------------- sockets ---------------- */

  addConn(c: Conn) {
    this.conns.add(c);
  }

  removeConn(c: Conn) {
    this.conns.delete(c);
    if (c.ringId) this.rings.get(c.ringId)?.detach(c);
  }

  /**
   * Per-socket flood guard: a token bucket (burst CONFIG.msgBurst, refilled at CONFIG.msgPerSec), with
   * hellos counted at ten times the cost since a gift-link hello can reach the database. One process runs
   * every ring, so one noisy socket must not slow the others. Pings are free.
   */
  private buckets = new WeakMap<Conn, { tokens: number; at: number; warned: number }>();
  private allow(c: Conn, cost: number) {
    const t = now();
    const b = this.buckets.get(c) ?? { tokens: CONFIG.msgBurst, at: t, warned: 0 };
    b.tokens = Math.min(CONFIG.msgBurst, b.tokens + ((t - b.at) / 1000) * CONFIG.msgPerSec);
    b.at = t;
    this.buckets.set(c, b);
    if (b.tokens < cost) {
      if (t - b.warned > 2000) {
        b.warned = t;
        c.send({ t: 'error', code: 'slow', message: 'Easy there: too many messages at once.' });
      }
      return false;
    }
    b.tokens -= cost;
    return true;
  }

  private hellos = new WeakMap<Conn, Promise<void>>();

  private async hello(c: Conn, m: Extract<ClientMsg, { t: 'hello' }>) {
    if (c.ringId) this.rings.get(c.ringId)?.detach(c);
    const ring =
      typeof m.ringId === 'string' ? await this.getRing(m.ringId)
      : typeof m.recipientToken === 'string' ? await this.ringForRecipient(m.recipientToken)
      : null;
    if (!ring) return c.send({ t: 'error', code: 'no_ring', message: 'This ring has floated away (or never existed).' });
    c.playerId = null;
    ring.attach(c, m);
  }

  async onMessage(c: Conn, raw: string) {
    if (raw.length > 4096) return c.send({ t: 'error', code: 'size', message: 'Message too large.' });
    let m: ClientMsg;
    try {
      m = JSON.parse(raw);
    } catch {
      return c.send({ t: 'error', code: 'json', message: 'Bad message.' });
    }
    if (!m || typeof m !== 'object' || typeof (m as { t?: unknown }).t !== 'string') return;
    try {
      if (m.t === 'ping') return c.send({ t: 'pong', at: m.at, serverNow: now() });
      if (!this.allow(c, m.t === 'hello' ? 10 : 1)) return;
      if (m.t === 'hello') {
        const done = this.hello(c, m);
        this.hellos.set(c, done);
        try {
          return await done;
        } finally {
          if (this.hellos.get(c) === done) this.hellos.delete(c);
        }
      }
      // A client sends hello and then, at once, any trades it never saw acknowledged. Hello may still be
      // loading the ring (from the database after a restart): wait for it, so those trades land in the ring.
      const pendingHello = this.hellos.get(c);
      if (pendingHello) await pendingHello.catch(() => {});
      if (m.t === 'curtain') {
        c.curtain = !!m.on;
        if (c.curtain) this.pushCurtain(c);
        return;
      }
      const ring = c.ringId ? this.rings.get(c.ringId) : null;
      // Not 'no_ring': the client reads that as "this ring is gone" and stops reconnecting.
      if (!ring) return c.send({ t: 'error', code: 'no_hello', message: 'Say hello to a ring first.' });
      await ring.handle(c, m);
    } catch (e) {
      log('message error', (e as Error).stack);
      c.send({ t: 'error', code: 'server', message: 'Something wobbled. Try again.' });
    }
  }

  /* ---------------- behind the curtain ---------------- */

  stats(ring: Ring | null): CurtainStats {
    const u = ai.aiUsage();
    return {
      instanceId: this.instanceId,
      instanceStartedAt: this.startedAt,
      uptimeSec: Math.round(process.uptime()),
      region: this.meta.region,
      deployId: this.meta.deployId,
      openSockets: this.conns.size,
      ringsInMemory: this.rings.size,
      ringSockets: ring?.conns.size ?? 0,
      aiCallsRing: ring ? ring.commentBudget.aiCalls : 0,
      aiCapRing: CONFIG.llmCallsPerRing,
      aiCallsToday: u.today,
      aiCapDay: u.cap,
      aiEnabled: u.enabled,
      dbConnected: this.store.kind === 'postgres' && this.store.connected(),
      persistedSeq: this.persistedSeq,
      memoryMb: Math.round(process.memoryUsage().rss / 1048576),
      b: ring?.rec.b ?? CONFIG.liquidityB,
      q: ring ? ring.q.map((x) => Math.round(x * 100) / 100) : [],
      prices: ring ? ring.prices : [],
      tradesTotal: ring?.tradesTotal ?? 0,
    };
  }

  private pushCurtain(c: Conn) {
    const ring = c.ringId ? this.rings.get(c.ringId) ?? null : null;
    const s = this.stats(ring);
    if (c.isRecipient && ring && !ring.rec.isSample) {
      s.q = [];
      s.prices = [];
    }
    c.send({ t: 'curtain', stats: s });
  }

  private pushCurtains() {
    for (const c of this.conns) if (c.curtain) this.pushCurtain(c);
  }

  health() {
    return {
      utilization: {
        websockets: Math.min(1, this.conns.size / CONFIG.wsSoftLimit),
        rings: Math.min(1, this.rings.size / CONFIG.maxRingsInMemory),
      },
      namedMetrics: {
        rings_in_memory: this.rings.size,
        open_sockets: this.conns.size,
        dirty_rings: this.dirty.size,
      },
    };
  }

  /** onShutdown: tell clients to reconnect, stop timers, flush everything. */
  async shutdown() {
    for (const l of this.loops) clearInterval(l);
    for (const r of this.rings.values()) r.dispose('The gondola is changing balloons. Reconnecting…');
    for (const c of this.conns) c.close(1012, 'Server restarting');
    for (const r of this.rings.values()) this.dirty.add(r);
    await this.flush();
  }
}

export const hub = new Hub();
