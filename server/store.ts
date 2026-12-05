import pg from 'pg';
import { SCHEMA_SQL } from './schema';
import type { Phase, TapeEntry } from '../shared/protocol';
import type { SealedCard } from '../shared/seal';
import type { ScoreRow } from '../shared/resolution';
import * as vault from './vault';
import { log } from './util';

export interface IdeaRecord {
  id: string;
  isDecoy: boolean;
  title: string;
  line: string;
  category: string;
  author: string;
  q: number;
  letter: string;
  position: number;
  raw: string;
}

export interface PlayerRecord {
  id: string;
  handle: string;
  isBot: boolean;
  botStyle: string | null;
  tokenHash: string | null;
  points: number;
  holdings: Record<string, number>;
  joinedAt: number;
}

export interface SealRecord {
  commitment: string;
  ranking: SealedCard[];
  salt: string;
  sealedAt: number;
  revealedAt: number | null;
}

export interface RingRecord {
  id: string;
  hostTokenHash: string;
  recipientTokenHash: string;
  recipient: string;
  occasion: string;
  budget: string;
  phase: Phase;
  b: number;
  marketSeconds: number;
  marketEndsAt: number | null;
  closedAt: number | null;
  revealedAt: number | null;
  createdAt: number;
  isSample: boolean;
  personaKey: string | null;
  botsEnabled: boolean;
  aiCalls: number;
  lastSeq: number;
  history: { t: number; p: number[] }[];
  deleteAfter: number | null;
  ideas: IdeaRecord[];
  players: PlayerRecord[];
  seal: SealRecord | null;
  tapeTail: TapeEntry[];
  tradeIds: string[];
  result: { winningIdeaId: string | null; scoreboard: ScoreRow[] } | null;
  /** The card the ring signs for the recipient. One note per player; signing again replaces it. */
  notes: NoteRecord[];
}

export interface NoteRecord {
  playerId: string;
  handle: string;
  text: string;
  at: number;
}

export interface Store {
  readonly kind: 'postgres' | 'memory';
  connected(): boolean;
  init(): Promise<void>;
  /** Upsert ring state and append new tape entries (idempotent). */
  saveRing(rec: RingRecord, newTape: TapeEntry[], tradeIdBySeq: Map<number, string>): Promise<void>;
  saveSeal(ringId: string, seal: SealRecord): Promise<void>;
  loadOpenRings(): Promise<RingRecord[]>;
  loadRing(id: string): Promise<RingRecord | null>;
  /** A gift link carries only the recipient's token: find its ring by the token's hash. */
  ringIdForRecipient(tokenHash: string): Promise<string | null>;
  deleteRing(id: string): Promise<void>;
  purgeExpired(): Promise<number>;
  close(): Promise<void>;
}

/* ------------------------------------------------------------------ */

export class MemoryStore implements Store {
  readonly kind = 'memory' as const;
  private rings = new Map<string, RingRecord>();
  private tapes = new Map<string, TapeEntry[]>();
  private trades = new Map<string, Set<string>>();
  connected() {
    return true;
  }
  async init() {}
  async saveRing(rec: RingRecord, newTape: TapeEntry[], tradeIdBySeq: Map<number, string>) {
    const prev = this.rings.get(rec.id);
    this.rings.set(rec.id, structuredClone({ ...rec, seal: prev?.seal ?? rec.seal, tapeTail: [], tradeIds: [] }));
    const tape = this.tapes.get(rec.id) ?? [];
    const seen = new Set(tape.map((t) => t.seq));
    for (const e of newTape) if (!seen.has(e.seq)) tape.push(structuredClone(e));
    this.tapes.set(rec.id, tape);
    const ids = this.trades.get(rec.id) ?? new Set<string>();
    for (const id of tradeIdBySeq.values()) ids.add(id);
    this.trades.set(rec.id, ids);
  }
  async saveSeal(ringId: string, seal: SealRecord) {
    const r = this.rings.get(ringId);
    if (r) r.seal = structuredClone(seal);
  }
  private hydrate(r: RingRecord): RingRecord {
    const rec = structuredClone(r);
    rec.tapeTail = structuredClone((this.tapes.get(r.id) ?? []).slice(-200));
    rec.tradeIds = [...(this.trades.get(r.id) ?? [])];
    return rec;
  }
  async loadOpenRings() {
    return [...this.rings.values()].filter((r) => r.phase !== 'revealed').map((r) => this.hydrate(r));
  }
  async loadRing(id: string) {
    const r = this.rings.get(id);
    return r ? this.hydrate(r) : null;
  }
  async ringIdForRecipient(tokenHash: string) {
    for (const r of this.rings.values()) if (!r.isSample && r.recipientTokenHash === tokenHash) return r.id;
    return null;
  }
  async deleteRing(id: string) {
    this.rings.delete(id);
    this.tapes.delete(id);
    this.trades.delete(id);
  }
  async purgeExpired() {
    let n = 0;
    const t = Date.now();
    for (const r of this.rings.values()) {
      if (r.deleteAfter && r.deleteAfter < t) {
        await this.deleteRing(r.id);
        n++;
      }
    }
    return n;
  }
  async close() {}
}

/* ------------------------------------------------------------------ */

const ts = (x: number | null) => (x == null ? null : new Date(x));
const ms = (x: Date | null) => (x == null ? null : new Date(x).getTime());

export class PgStore implements Store {
  readonly kind = 'postgres' as const;
  private pool: pg.Pool;
  private ok = false;
  constructor(connectionString: string) {
    // Outbound connections close after 60s idle on Netlify Server: keep the pool's idle timeout below that.
    this.pool = new pg.Pool({ connectionString, max: 6, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 8_000 });
    this.pool.on('error', (e) => log('pg pool error', e.message));
  }
  connected() {
    return this.ok;
  }
  async init() {
    await this.pool.query(SCHEMA_SQL);
    const { rows } = await this.pool.query(`SELECT to_regclass('public.rings') AS t`);
    if (!rows[0]?.t) throw new Error('Database tables missing after applying the schema');
    this.ok = true;
  }

  async saveRing(rec: RingRecord, newTape: TapeEntry[], tradeIdBySeq: Map<number, string>) {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(
        `INSERT INTO rings (id, host_token_hash, recipient_token_hash, recipient_name, occasion, budget_band, phase, b,
           market_seconds, market_ends_at, closed_at, revealed_at, created_at, is_sample, persona_key, bots_enabled,
           ai_calls, last_seq, history, delete_after, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
         ON CONFLICT (id) DO UPDATE SET phase=$7, market_seconds=$9, market_ends_at=$10, closed_at=$11,
           revealed_at=$12, bots_enabled=$16, ai_calls=$17, last_seq=$18, history=$19, delete_after=$20, notes=$21`,
        [
          rec.id, rec.hostTokenHash, rec.recipientTokenHash, rec.recipient, rec.occasion, rec.budget, rec.phase, rec.b,
          rec.marketSeconds, ts(rec.marketEndsAt), ts(rec.closedAt), ts(rec.revealedAt), ts(rec.createdAt), rec.isSample,
          rec.personaKey, rec.botsEnabled, rec.aiCalls, rec.lastSeq, JSON.stringify(rec.history), ts(rec.deleteAfter),
          JSON.stringify(rec.notes ?? []),
        ],
      );
      const ids = rec.ideas.map((i) => i.id);
      await c.query(`DELETE FROM ideas WHERE ring_id=$1 AND NOT (id = ANY($2::text[]))`, [rec.id, ids]);
      for (const i of rec.ideas) {
        await c.query(
          `INSERT INTO ideas (id, ring_id, is_decoy, title, line, category, budget_band, author, q, letter, position, raw)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (id) DO UPDATE SET is_decoy=$3, title=$4, line=$5, category=$6, author=$8, q=$9, letter=$10, position=$11`,
          [i.id, rec.id, i.isDecoy, i.title, i.line, i.category, rec.budget, i.author, i.q, i.letter, i.position, i.raw],
        );
      }
      for (const p of rec.players) {
        await c.query(
          `INSERT INTO players (id, ring_id, handle, is_bot, bot_style, token_hash, points, holdings, joined_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT (id) DO UPDATE SET points=$7, holdings=$8`,
          [p.id, rec.id, p.handle, p.isBot, p.botStyle, p.tokenHash, p.points, JSON.stringify(p.holdings), ts(p.joinedAt)],
        );
      }
      for (const e of newTape) {
        await c.query(
          `INSERT INTO tape (ring_id, seq, at, kind, player_id, idea_id, shares, cost, client_trade_id, data)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`,
          [rec.id, e.seq, ts(e.at), e.kind, e.playerId ?? null, e.ideaId ?? null, e.shares ?? null, e.cost ?? null,
           tradeIdBySeq.get(e.seq) ?? null, JSON.stringify(e)],
        );
      }
      if (rec.result) {
        await c.query(
          `INSERT INTO results (ring_id, winning_idea_id, scoreboard, resolved_at) VALUES ($1,$2,$3,$4)
           ON CONFLICT (ring_id) DO NOTHING`,
          [rec.id, rec.result.winningIdeaId, JSON.stringify(rec.result.scoreboard), ts(rec.revealedAt)],
        );
        if (rec.revealedAt) await c.query(`UPDATE seals SET revealed_at=$2 WHERE ring_id=$1 AND revealed_at IS NULL`, [rec.id, ts(rec.revealedAt)]);
      }
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }

  async saveSeal(ringId: string, s: SealRecord) {
    await this.pool.query(
      `INSERT INTO seals (ring_id, commitment, ranking_enc, salt_enc, sealed_at) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (ring_id) DO NOTHING`,
      [ringId, s.commitment, vault.seal(JSON.stringify(s.ranking)), vault.seal(s.salt), ts(s.sealedAt)],
    );
  }

  private async hydrate(row: any): Promise<RingRecord> {
    const id = row.id as string;
    const [ideas, players, seal, tape, trades, result] = await Promise.all([
      this.pool.query(`SELECT * FROM ideas WHERE ring_id=$1 ORDER BY position`, [id]),
      this.pool.query(`SELECT * FROM players WHERE ring_id=$1 ORDER BY joined_at`, [id]),
      this.pool.query(`SELECT * FROM seals WHERE ring_id=$1`, [id]),
      this.pool.query(`SELECT data FROM tape WHERE ring_id=$1 ORDER BY seq DESC LIMIT 200`, [id]),
      this.pool.query(`SELECT client_trade_id FROM tape WHERE ring_id=$1 AND client_trade_id IS NOT NULL`, [id]),
      this.pool.query(`SELECT * FROM results WHERE ring_id=$1`, [id]),
    ]);
    const s = seal.rows[0];
    return {
      id,
      hostTokenHash: row.host_token_hash,
      recipientTokenHash: row.recipient_token_hash,
      recipient: row.recipient_name,
      occasion: row.occasion ?? '',
      budget: row.budget_band ?? 'mid',
      phase: row.phase,
      b: Number(row.b),
      marketSeconds: row.market_seconds,
      marketEndsAt: ms(row.market_ends_at),
      closedAt: ms(row.closed_at),
      revealedAt: ms(row.revealed_at),
      createdAt: ms(row.created_at)!,
      isSample: row.is_sample,
      personaKey: row.persona_key,
      botsEnabled: row.bots_enabled,
      aiCalls: row.ai_calls,
      lastSeq: Number(row.last_seq),
      history: row.history ?? [],
      deleteAfter: ms(row.delete_after),
      ideas: ideas.rows.map((i) => ({
        id: i.id, isDecoy: i.is_decoy, title: i.title, line: i.line, category: i.category ?? 'Experience',
        author: i.author ?? 'ai', q: Number(i.q), letter: i.letter ?? '', position: i.position, raw: i.raw ?? '',
      })),
      players: players.rows.map((p) => ({
        id: p.id, handle: p.handle, isBot: p.is_bot, botStyle: p.bot_style, tokenHash: p.token_hash,
        points: Number(p.points), holdings: p.holdings ?? {}, joinedAt: ms(p.joined_at)!,
      })),
      seal: s
        ? {
            commitment: s.commitment,
            ranking: JSON.parse(vault.open(s.ranking_enc)),
            salt: vault.open(s.salt_enc),
            sealedAt: ms(s.sealed_at)!,
            revealedAt: ms(s.revealed_at),
          }
        : null,
      tapeTail: tape.rows.map((r) => r.data).reverse(),
      tradeIds: trades.rows.map((r) => r.client_trade_id),
      result: result.rows[0]
        ? { winningIdeaId: result.rows[0].winning_idea_id, scoreboard: result.rows[0].scoreboard }
        : null,
      notes: row.notes ?? [],
    };
  }

  async loadOpenRings() {
    const { rows } = await this.pool.query(
      `SELECT * FROM rings WHERE phase <> 'revealed' AND (delete_after IS NULL OR delete_after > now())
       ORDER BY created_at DESC LIMIT 300`,
    );
    const out: RingRecord[] = [];
    for (const r of rows) {
      try {
        out.push(await this.hydrate(r));
      } catch (e) {
        log('could not restore ring', r.id, (e as Error).message);
      }
    }
    return out;
  }

  async loadRing(id: string) {
    const { rows } = await this.pool.query(`SELECT * FROM rings WHERE id=$1 AND (delete_after IS NULL OR delete_after > now())`, [id]);
    return rows[0] ? this.hydrate(rows[0]) : null;
  }

  async ringIdForRecipient(tokenHash: string) {
    const { rows } = await this.pool.query(
      `SELECT id FROM rings WHERE recipient_token_hash=$1 AND is_sample = false AND (delete_after IS NULL OR delete_after > now()) LIMIT 1`,
      [tokenHash],
    );
    return (rows[0]?.id as string | undefined) ?? null;
  }

  async deleteRing(id: string) {
    await this.pool.query(`DELETE FROM rings WHERE id=$1`, [id]);
  }

  async purgeExpired() {
    const { rowCount } = await this.pool.query(`DELETE FROM rings WHERE delete_after IS NOT NULL AND delete_after < now()`);
    return rowCount ?? 0;
  }

  async close() {
    await this.pool.end();
  }
}

export async function createStore(): Promise<Store> {
  // Netlify Database injects NETLIFY_DB_URL; any other Postgres can be wired in with DATABASE_URL.
  const cs = process.env.NETLIFY_DB_URL || process.env.DATABASE_URL || null;
  if (!cs) {
    log('No database URL (NETLIFY_DB_URL or DATABASE_URL): using in-memory store (rings will not survive a restart).');
    const m = new MemoryStore();
    await m.init();
    return m;
  }
  const s = new PgStore(cs);
  try {
    await s.init();
    log(process.env.NETLIFY_DB_URL ? 'Netlify Database connected' : 'Postgres connected (DATABASE_URL)');
    return s;
  } catch (e) {
    log('Database unavailable, falling back to memory:', (e as Error).message);
    const m = new MemoryStore();
    await m.init();
    return m;
  }
}
