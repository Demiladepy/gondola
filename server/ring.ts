import { CONFIG, BUDGET_BANDS } from '../shared/config';
import { prices as lmsrPrices, sharesForSpend } from '../shared/lmsr';
import { commit, randomSaltHex, verify, type SealedCard } from '../shared/seal';
import { winningIdeaId, scoreboard, round2, type ScoreRow } from '../shared/resolution';
import { templateLine } from '../shared/commentary';
import { PERSONAS, CURATED_IDEAS, CURATED_DECOYS, BOT_STYLES, type Persona, type CardSeed, type BotStyle } from '../shared/content';
import { cleanHandle, cleanIdea, cleanNote } from '../shared/moderation';
import { pushHistory } from '../shared/history';
import { LETTERS, type CardNote, type ClientMsg, type Phase, type PublicIdea, type RevealData, type RingSnapshot, type ServerMsg, type TapeEntry, type YouState } from '../shared/protocol';
import type { IdeaRecord, PlayerRecord, RingRecord, SealRecord, Store } from './store';
import * as ai from './ai';
import { hashToken, log, now, rand, shortId, shuffle, token } from './util';

export interface Conn {
  id: string;
  ip: string;
  ringId: string | null;
  playerId: string | null;
  isHost: boolean;
  isRecipient: boolean;
  /** A party screen: watches the ring without anyone's tokens. */
  spectator?: boolean;
  curtain: boolean;
  send(msg: ServerMsg): void;
  close(code?: number, reason?: string): void;
}

export interface RingServices {
  store: Store;
  onDirty(ring: Ring, urgent?: boolean): void;
  onDeleted(ring: Ring): void;
}

const budgetLabel = (b: string) => BUDGET_BANDS.find((x) => x.id === b)?.label ?? 'Mid-range';
const cardId = () => shortId('c');

/** One ring: a live market held in this process. One authority settles every trade. */
export class Ring {
  rec: RingRecord;
  conns = new Set<Conn>();
  /** Tape entries not yet persisted. */
  pendingTape: TapeEntry[] = [];
  pendingTradeIds = new Map<number, string>();
  tape: TapeEntry[] = [];
  tradeIds = new Map<string, { ok: boolean; shares?: number; cost?: number }>();
  aiBudget = { aiCalls: 0 };
  commentBudget = { aiCalls: 0 };
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private botTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private lastCommentAt = 0;
  private commentInFlight = false;
  private timeMarks = new Set<number>();
  private lastHistoryAt = 0;
  private tradeTimes = new Map<string, number[]>();
  tradesTotal = 0;
  lastActivity = now();
  suggestCalls = 0;
  private busy = false; // normalising / sealing / revealing
  private reactTimes = new Map<string, number[]>();

  constructor(rec: RingRecord, private svc: RingServices) {
    this.rec = rec;
    this.tape = rec.tapeTail.slice();
    for (const id of rec.tradeIds) this.tradeIds.set(id, { ok: true });
    this.aiBudget.aiCalls = rec.aiCalls;
    rec.notes ??= [];
  }

  get id() {
    return this.rec.id;
  }
  get phase() {
    return this.rec.phase;
  }
  get realIdeas(): IdeaRecord[] {
    return this.rec.ideas.filter((i) => !i.isDecoy).sort((a, b) => a.position - b.position);
  }
  get q(): number[] {
    return this.realIdeas.map((i) => i.q);
  }
  get prices(): number[] {
    return lmsrPrices(this.q, this.rec.b);
  }
  player(id: string | null | undefined) {
    return id ? this.rec.players.find((p) => p.id === id) ?? null : null;
  }

  /* ---------------- creation ---------------- */

  static create(
    opts: { recipient: string; occasion: string; budget: string; isSample: boolean; persona?: Persona; marketSeconds?: number },
    id: string,
    svc: RingServices,
  ) {
    const hostToken = token();
    const recipientToken = token();
    const t = now();
    const rec: RingRecord = {
      id,
      hostTokenHash: hashToken(hostToken),
      recipientTokenHash: hashToken(recipientToken),
      recipient: opts.recipient,
      occasion: opts.occasion,
      budget: opts.budget,
      phase: 'ideas',
      b: CONFIG.liquidityB,
      marketSeconds: opts.marketSeconds ?? CONFIG.marketSeconds,
      marketEndsAt: null,
      closedAt: null,
      revealedAt: null,
      createdAt: t,
      isSample: opts.isSample,
      personaKey: opts.persona?.key ?? null,
      botsEnabled: opts.isSample,
      aiCalls: 0,
      lastSeq: 0,
      history: [],
      deleteAfter: t + (opts.isSample ? CONFIG.retentionHoursSample : CONFIG.retentionHoursLive) * 3600_000,
      ideas: [],
      players: [],
      seal: null,
      tapeTail: [],
      tradeIds: [],
      result: null,
      notes: [],
    };
    return { ring: new Ring(rec, svc), hostToken, recipientToken };
  }

  /** Sample rings: persona ideas, uniform cards already written, bots on. */
  async setupSample(persona: Persona, mode: 'trade' | 'recipient') {
    const seeds: CardSeed[] = [...persona.real, ...persona.decoys];
    const ids = seeds.map(() => cardId());
    // Display order of cards is shuffled so position never hints at real vs decoy.
    const order = shuffle(seeds.map((_, i) => i));
    this.rec.ideas = seeds.map((s, i) => ({
      id: ids[i],
      isDecoy: i >= persona.real.length,
      title: s.title,
      line: s.line,
      category: s.category,
      author: i >= persona.real.length ? 'decoy' : 'ai',
      q: 0,
      letter: i < persona.real.length ? LETTERS[i] : '',
      position: i < persona.real.length ? i : 100 + order.indexOf(i),
      raw: s.title,
    }));
    this.addBots();
    this.recordPhase('sealing');
    if (mode === 'trade') {
      const ranking = persona.ranking.map((i) => ids[i]);
      await this.sealWith(ranking);
    }
  }

  /* ---------------- tape + broadcast ---------------- */

  private append(e: Omit<TapeEntry, 'seq' | 'at'>, clientTradeId?: string, urgent = false): TapeEntry {
    const entry: TapeEntry = { ...e, seq: ++this.rec.lastSeq, at: now() };
    this.tape.push(entry);
    if (this.tape.length > 400) this.tape.splice(0, this.tape.length - 400);
    this.pendingTape.push(entry);
    if (clientTradeId) this.pendingTradeIds.set(entry.seq, clientTradeId);
    this.svc.onDirty(this, urgent);
    return entry;
  }

  broadcast(msg: ServerMsg, filter?: (c: Conn) => boolean) {
    for (const c of this.conns) if (!filter || filter(c)) c.send(msg);
  }

  /** The recipient of a live ring must not see the market or the result: it's a surprise. */
  private hidesMarket(c: Conn) {
    return c.isRecipient && !this.rec.isSample;
  }

  private pushTape(entries: TapeEntry[]) {
    this.broadcast({ t: 'tape', entries }, (c) => !this.hidesMarket(c));
  }

  private recordPhase(phase: Phase) {
    this.rec.phase = phase;
    const e = this.append({ kind: 'phase', phase });
    this.pushTape([e]);
    this.sendSnapshots();
  }

  sendSnapshots() {
    for (const c of this.conns) c.send({ t: 'snapshot', ring: this.snapshot(c) });
  }

  comment(text: string, source: 'ai' | 'template') {
    this.lastCommentAt = now();
    const e = this.append({ kind: 'comment', text, source });
    this.pushTape([e]);
  }

  get isLong() {
    return this.rec.marketSeconds > CONFIG.longRingSeconds;
  }

  private sampleHistory(force = false) {
    const t = now();
    if (!force && t - this.lastHistoryAt < 700) return;
    this.lastHistoryAt = t;
    pushHistory(this.rec.history, { t, p: this.prices.map((x) => Math.round(x * 10000) / 10000) }, CONFIG.historyPoints);
  }

  /* ---------------- snapshots ---------------- */

  you(c: Conn): YouState {
    const p = this.player(c.playerId);
    return {
      playerId: p?.id ?? null,
      handle: p?.handle ?? null,
      points: p ? round2(p.points) : 0,
      holdings: p ? Object.fromEntries(Object.entries(p.holdings).map(([k, v]) => [k, round2(v)])) : {},
      isHost: c.isHost,
      isRecipient: c.isRecipient,
    };
  }

  publicIdeas(): PublicIdea[] {
    return this.realIdeas.map((i) => ({
      id: i.id, letter: i.letter, title: i.title, line: i.line, category: i.category, author: i.author, q: round2(i.q),
    }));
  }

  revealData(): RevealData | null {
    const s = this.rec.seal;
    if (this.rec.phase !== 'revealed' || !s || !this.rec.result) return null;
    const pricesAtBell = this.rec.history.length ? this.rec.history[this.rec.history.length - 1].p : this.prices;
    return {
      ranking: s.ranking,
      salt: s.salt,
      commitment: s.commitment,
      winningIdeaId: this.rec.result.winningIdeaId,
      pricesAtBell,
      top: this.rec.result.scoreboard.filter((r) => r.rank <= 3).slice(0, 5),
      totalPlayers: this.rec.result.scoreboard.length,
      runnerUpId: s.ranking.filter((c) => c.real)[1]?.id ?? null,
      backers: this.backersOf(this.rec.result.winningIdeaId),
      openedAt: s.sealedAt,
    };
  }

  /** Who held the winning idea at the bell, biggest stake first. Shares only, never points left. */
  private backersOf(ideaId: string | null) {
    if (!ideaId) return [];
    return this.rec.players
      .filter((p) => (p.holdings[ideaId] ?? 0) > 0.005)
      .map((p) => ({ handle: p.handle, isBot: p.isBot, shares: round2(p.holdings[ideaId]) }))
      .sort((a, b) => b.shares - a.shares)
      .slice(0, 8);
  }

  /** The card: a live recipient sees only how many friends signed, until the reveal opens it. */
  notesView(c: Conn): { notes: CardNote[]; noteCount: number; yourNote: string | null } {
    const sealedFromRecipient = c.isRecipient && !this.rec.isSample && this.rec.phase !== 'revealed';
    const mine = c.playerId ? this.rec.notes.find((n) => n.playerId === c.playerId) : undefined;
    return {
      notes: sealedFromRecipient ? [] : this.rec.notes.map((n) => ({ handle: n.handle, text: n.text, at: n.at })),
      noteCount: this.rec.notes.length,
      yourNote: mine?.text ?? null,
    };
  }

  snapshot(c: Conn, lastSeq?: number): RingSnapshot {
    const hide = this.hidesMarket(c);
    const persona = this.rec.personaKey ? PERSONAS.find((p) => p.key === this.rec.personaKey) : undefined;
    const myRow = this.rec.result?.scoreboard.find((r) => r.playerId === c.playerId);
    const tape =
      lastSeq != null && lastSeq > 0
        ? this.tape.filter((e) => e.seq > lastSeq)
        : this.tape.slice(-60);
    const tasteCards =
      c.isRecipient && this.rec.phase === 'sealing'
        ? this.rec.ideas
            .slice()
            // Card ids are random, so sorting by id is a uniform shuffle that never hints at real vs decoy.
            .sort((a, b) => a.id.localeCompare(b.id))
            .map((i) => ({ id: i.id, title: i.title, line: i.line, category: i.category }))
        : null;
    return {
      id: hide ? '' : this.id, // a live recipient never learns the ring's address: their gift link doesn't carry it either
      recipient: this.rec.recipient,
      occasion: this.rec.occasion,
      budget: budgetLabel(this.rec.budget),
      phase: this.rec.phase,
      isSample: this.rec.isSample,
      persona: persona ? { key: persona.key, tagline: persona.tagline, bio: persona.bio } : undefined,
      b: this.rec.b,
      ideas: hide ? [] : this.publicIdeas(),
      prices: hide ? [] : this.prices,
      history: hide ? [] : this.rec.history,
      players: this.rec.players.map((p) => ({
        id: p.id, handle: p.handle, isBot: p.isBot, botStyle: p.botStyle ?? undefined,
        online: p.isBot || [...this.conns].some((x) => x.playerId === p.id),
      })),
      commitment: this.rec.seal?.commitment ?? null,
      sealedAt: this.rec.seal?.sealedAt ?? null,
      marketSeconds: this.rec.marketSeconds,
      marketEndsAt: this.rec.marketEndsAt,
      closedAt: this.rec.closedAt,
      serverNow: now(),
      tape: hide ? [] : tape,
      lastSeq: this.rec.lastSeq,
      you: this.you(c),
      reveal: hide ? null : this.revealData(),
      yourRank: !hide && myRow ? { rank: myRow.rank, of: this.rec.result!.scoreboard.length, score: myRow.score } : null,
      botsEnabled: this.rec.botsEnabled,
      ideaCount: this.realIdeas.length,
      tasteCards,
      createdAt: this.rec.createdAt,
      ...this.notesView(c),
      isLong: this.isLong,
    };
  }

  /* ---------------- connections ---------------- */

  attach(c: Conn, auth: { playerToken?: string; hostToken?: string; recipientToken?: string; lastSeq?: number; spectate?: boolean }) {
    c.ringId = this.id;
    c.spectator = !!auth.spectate;
    if (c.spectator) auth = { lastSeq: auth.lastSeq }; // a party screen is nobody: no player, no host, never the recipient
    c.isHost = !!auth.hostToken && hashToken(auth.hostToken) === this.rec.hostTokenHash;
    c.isRecipient = !!auth.recipientToken && hashToken(auth.recipientToken) === this.rec.recipientTokenHash;
    if (auth.playerToken) {
      const h = hashToken(auth.playerToken);
      const p = this.rec.players.find((x) => x.tokenHash === h);
      if (p) c.playerId = p.id;
    }
    this.conns.add(c);
    this.lastActivity = now();
    c.send({ t: 'snapshot', ring: this.snapshot(c, auth.lastSeq) });
    this.broadcastPresence();
  }

  detach(c: Conn) {
    this.conns.delete(c);
    this.broadcastPresence();
  }

  private presenceTimer: ReturnType<typeof setTimeout> | null = null;
  private broadcastPresence() {
    if (this.presenceTimer) return;
    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = null;
      this.sendSnapshotsLight();
    }, 400);
  }
  /** Presence changes: a full snapshot is cheap at ring scale and keeps clients simple. */
  private sendSnapshotsLight() {
    for (const c of this.conns) c.send({ t: 'snapshot', ring: this.snapshot(c, this.rec.lastSeq) });
  }

  /* ---------------- messages ---------------- */

  async handle(c: Conn, m: ClientMsg) {
    this.lastActivity = now();
    switch (m.t) {
      case 'join':
        return this.join(c, m.handle);
      case 'trade':
        return this.tradeFromClient(c, m.clientTradeId, m.ideaId, m.spend);
      case 'idea':
        return this.addIdea(c, m.text);
      case 'suggest':
        return this.suggest(c);
      case 'removeIdea':
        return this.removeIdea(c, m.ideaId);
      case 'lock':
        return this.lock(c, m.marketSeconds, m.bots);
      case 'seal':
        return this.sealFromRecipient(c, m.ranking);
      case 'bell':
        if (!c.isHost) return c.send({ t: 'error', code: 'not_host', message: 'Only the host can ring the bell early.' });
        return this.bell('host');
      case 'react':
        return this.reaction(c, m.emoji);
      case 'note':
        return this.sign(c, m.text);
    }
  }

  /* ---------------- reactions + the card ---------------- */

  /** Live reactions: a fixed set of emoji, rate-limited, never stored. Everyone sees them, the recipient too. */
  reaction(c: Conn, emoji: string) {
    if (!(CONFIG.reactions as readonly string[]).includes(emoji)) return;
    const t = now();
    const times = (this.reactTimes.get(c.id) ?? []).filter((x) => t - x < CONFIG.reactionWindowMs);
    if (times.length >= CONFIG.reactionsPerWindow) return;
    times.push(t);
    this.reactTimes.set(c.id, times);
    if (this.reactTimes.size > 500) this.reactTimes.delete(this.reactTimes.keys().next().value!);
    const p = this.player(c.playerId);
    const from = c.isRecipient && !this.rec.isSample ? this.rec.recipient : p?.handle ?? (c.spectator ? 'The party screen' : 'Someone watching');
    this.broadcast({ t: 'react', emoji, from, recipient: c.isRecipient && !this.rec.isSample ? true : undefined });
  }

  /** Sign the card. One note per player, replaced if signed again, open until the envelope opens. */
  async sign(c: Conn, raw: string) {
    const p = this.player(c.playerId);
    if (!p || p.isBot) return c.send({ t: 'error', code: 'join', message: 'Join the ring to sign the card.' });
    if (this.rec.phase === 'revealed') return c.send({ t: 'error', code: 'phase', message: 'The card was delivered with the reveal.' });
    if (typeof raw !== 'string') return;
    const text = cleanNote(raw, CONFIG.noteMax);
    if (!text) return c.send({ t: 'error', code: 'note', message: `A line or two: up to ${CONFIG.noteMax} characters.` });
    const mod = await ai.moderate(text, 'note', this.aiBudget);
    if (!mod.ok) return c.send({ t: 'error', code: 'note', message: mod.reason ?? 'Try different words.' });
    if ((this.rec.phase as string) === 'revealed') return; // the envelope may have opened while the AI was reading
    const existing = this.rec.notes.find((n) => n.playerId === p.id);
    if (existing) {
      existing.text = text;
      existing.at = now();
    } else {
      this.rec.notes.push({ playerId: p.id, handle: p.handle, text, at: now() });
    }
    this.svc.onDirty(this);
    for (const x of this.conns) x.send({ t: 'notes', ...this.notesView(x) });
    c.send({ t: 'notice', message: existing ? 'Card updated.' : `Signed. ${this.rec.recipient} reads it after the reveal.` });
  }

  async join(c: Conn, raw: string) {
    if (c.isRecipient && !this.rec.isSample) {
      return c.send({ t: 'error', code: 'recipient', message: 'You’re the recipient! Your job is the envelope, not the market.' });
    }
    if (c.playerId) return c.send({ t: 'you', you: this.you(c) });
    if (this.rec.players.filter((p) => !p.isBot).length >= CONFIG.maxPlayersPerRing) {
      return c.send({ t: 'error', code: 'full', message: 'This basket is full.' });
    }
    if (this.rec.phase === 'revealed') return c.send({ t: 'error', code: 'over', message: 'This ring has already opened its envelope.' });
    let handle = cleanHandle(raw);
    if (!handle) return c.send({ t: 'error', code: 'handle', message: 'Pick a short name (letters and numbers, and no “bot”).' });
    // Handles are one short word of letters and numbers, already through the word filter in cleanHandle,
    // so joining never waits on an AI call.
    const taken = new Set(this.rec.players.map((p) => p.handle.toLowerCase()));
    let n = 2;
    const base = handle;
    while (taken.has(handle.toLowerCase())) handle = `${base} ${n++}`;
    const playerToken = token();
    const p: PlayerRecord = {
      id: shortId('p'), handle, isBot: false, botStyle: null, tokenHash: hashToken(playerToken),
      points: CONFIG.startingPoints, holdings: {}, joinedAt: now(),
    };
    this.rec.players.push(p);
    c.playerId = p.id;
    c.send({ t: 'joined', playerId: p.id, playerToken, handle });
    const e = this.append({ kind: 'join', playerId: p.id, handle, isBot: false });
    this.pushTape([e]);
    if (this.rec.phase === 'market' && now() - this.lastCommentAt > 2500) this.comment(templateLine({ kind: 'join', handle, isBot: false }), 'template');
    this.sendSnapshotsLight();
  }

  /** Create the host's player at ring creation (no socket yet). */
  addHostPlayer(handle: string): string {
    const playerToken = token();
    this.rec.players.push({
      id: shortId('p'), handle, isBot: false, botStyle: null, tokenHash: hashToken(playerToken),
      points: CONFIG.startingPoints, holdings: {}, joinedAt: now(),
    });
    return playerToken;
  }

  private addBots() {
    for (const s of BOT_STYLES) {
      if (this.rec.players.some((p) => p.botStyle === s.key)) continue; // max one bot per style
      this.rec.players.push({
        id: shortId('p'), handle: s.handle, isBot: true, botStyle: s.key, tokenHash: null,
        points: CONFIG.startingPoints, holdings: {}, joinedAt: now(),
      });
    }
  }

  /* ---------------- ideas phase ---------------- */

  async addIdea(c: Conn, text: string) {
    if (this.rec.phase !== 'ideas') return c.send({ t: 'error', code: 'phase', message: 'Ideas are locked.' });
    const p = this.player(c.playerId);
    if (!p) return c.send({ t: 'error', code: 'join', message: 'Join the ring first.' });
    const idea = cleanIdea(text);
    if (!idea) return c.send({ t: 'error', code: 'idea', message: 'Ideas are 3 to 90 characters.' });
    if (this.realIdeas.length >= CONFIG.maxRealIdeas) return c.send({ t: 'error', code: 'cap', message: `The board holds ${CONFIG.maxRealIdeas} ideas.` });
    if (this.realIdeas.filter((i) => i.author === p.handle).length >= 3) return c.send({ t: 'error', code: 'cap', message: 'Three ideas each, so everyone gets a say.' });
    if (this.realIdeas.some((i) => i.raw.toLowerCase() === idea.toLowerCase())) return c.send({ t: 'error', code: 'dupe', message: 'That one’s already on the board.' });
    const mod = await ai.moderate(idea, 'idea', this.aiBudget);
    if (!mod.ok) return c.send({ t: 'error', code: 'idea', message: mod.reason ?? 'Try different words.' });
    if (this.rec.phase !== 'ideas' || this.realIdeas.length >= CONFIG.maxRealIdeas) return;
    this.pushIdea(idea, p.handle);
  }

  private pushIdea(raw: string, author: string) {
    const pos = this.realIdeas.length;
    const i: IdeaRecord = {
      id: cardId(), isDecoy: false, title: raw.slice(0, 60), line: '', category: ai.guessCategory(raw),
      author, q: 0, letter: LETTERS[pos], position: pos, raw,
    };
    this.rec.ideas.push(i);
    const e = this.append({ kind: 'idea', ideaId: i.id, handle: author, text: raw });
    this.pushTape([e]);
    this.sendSnapshotsLight();
  }

  async suggest(c: Conn) {
    if (this.rec.phase !== 'ideas') return;
    if (!this.player(c.playerId)) return c.send({ t: 'error', code: 'join', message: 'Join the ring first.' });
    const room = CONFIG.maxRealIdeas - this.realIdeas.length;
    if (room <= 0) return c.send({ t: 'error', code: 'cap', message: 'The board is full.' });
    if (this.suggestCalls >= 3) return c.send({ t: 'error', code: 'cap', message: 'The AI has made its suggestions. Over to you!' });
    this.suggestCalls++;
    const n = Math.min(3, room);
    const existing = this.realIdeas.map((i) => i.raw);
    let got = await ai.suggestIdeas(
      { recipient: this.rec.recipient, occasion: this.rec.occasion, budgetLabel: budgetLabel(this.rec.budget), existing }, n, this.aiBudget,
    );
    if (!got || !got.length) {
      const pool = shuffle(CURATED_IDEAS[(this.rec.budget as keyof typeof CURATED_IDEAS)] ?? CURATED_IDEAS.mid);
      got = pool.map((x) => `${x.title}: ${x.line}`).filter((x) => !existing.some((e) => e.toLowerCase().startsWith(x.split(':')[0].toLowerCase()))).slice(0, n);
    }
    for (const s of got) {
      if (this.rec.phase !== 'ideas' || this.realIdeas.length >= CONFIG.maxRealIdeas) break;
      this.pushIdea(s, 'ai');
    }
  }

  removeIdea(c: Conn, ideaId: string) {
    if (this.rec.phase !== 'ideas') return;
    const i = this.rec.ideas.find((x) => x.id === ideaId && !x.isDecoy);
    if (!i) return;
    const p = this.player(c.playerId);
    if (!c.isHost && i.author !== p?.handle) return c.send({ t: 'error', code: 'perm', message: 'Only the host or the author can remove an idea.' });
    this.rec.ideas = this.rec.ideas.filter((x) => x.id !== ideaId);
    this.realIdeas.forEach((x, idx) => {
      x.position = idx;
      x.letter = LETTERS[idx];
    });
    this.svc.onDirty(this);
    this.sendSnapshotsLight();
  }

  async lock(c: Conn, marketSeconds?: number, bots?: boolean) {
    if (!c.isHost) return c.send({ t: 'error', code: 'not_host', message: 'Only the host can lock the ideas.' });
    if (this.rec.phase !== 'ideas' || this.busy) return;
    if (this.realIdeas.length < CONFIG.minRealIdeas) {
      return c.send({ t: 'error', code: 'few', message: `Add at least ${CONFIG.minRealIdeas} ideas first.` });
    }
    if (marketSeconds && (CONFIG.marketChoices as readonly number[]).includes(marketSeconds)) this.rec.marketSeconds = marketSeconds;
    // Long rings run while friends are offline: bots would be trading against an empty room, so they sit out.
    this.rec.botsEnabled = !!bots && !this.isLong;
    this.recordPhase('normalising');
    await this.normalise();
  }

  /** Rewrite every idea, real and decoy, into one uniform card. AI if available, templates if not. */
  async normalise() {
    this.busy = true;
    try {
      const real = this.realIdeas;
      const decoyCount = Math.max(CONFIG.minDecoys, CONFIG.totalCards - real.length);
      const ctx = { recipient: this.rec.recipient, occasion: this.rec.occasion, budgetLabel: budgetLabel(this.rec.budget) };
      const res = await ai.normaliseCards(real.map((i) => ({ ref: i.id, raw: i.raw })), decoyCount, ctx, this.aiBudget);
      for (const i of real) {
        const card = res?.cards.get(i.id) ?? ai.templateCard(i.raw, this.rec.recipient);
        i.title = card.title;
        i.line = card.line;
        i.category = card.category;
      }
      const decoys: CardSeed[] = (res?.decoys ?? []).slice();
      const used = new Set([...real.map((r) => r.title.toLowerCase()), ...decoys.map((d) => d.title.toLowerCase())]);
      for (const d of shuffle(CURATED_DECOYS)) {
        if (decoys.length >= decoyCount) break;
        if (!used.has(d.title.toLowerCase())) {
          decoys.push({ ...d });
          used.add(d.title.toLowerCase());
        }
      }
      // When AI is off, real cards are templated, so decoys take the same line shape: no card stands out.
      if (!res) for (const d of decoys) d.line = ai.categoryLine(d.category);
      const order = shuffle(decoys.map((_, k) => k));
      decoys.forEach((d, k) => {
        this.rec.ideas.push({
          id: cardId(), isDecoy: true, title: d.title, line: d.line, category: d.category, author: 'decoy', q: 0,
          letter: '', position: 100 + order[k], raw: d.title,
        });
      });
      if (this.rec.botsEnabled) this.addBots();
      this.comment(
        res ? 'Cards rewritten into one voice. Decoys shuffled in. Waiting for the envelope…' : 'Cards tidied up and decoys shuffled in. Waiting for the envelope…',
        'template',
      );
      this.recordPhase('sealing');
    } finally {
      this.busy = false;
    }
  }

  /* ---------------- seal ---------------- */

  async sealFromRecipient(c: Conn, ranking: string[]) {
    if (!c.isRecipient) return c.send({ t: 'error', code: 'perm', message: 'Only the recipient seals the envelope.' });
    if (this.rec.phase !== 'sealing' || this.busy) return c.send({ t: 'error', code: 'phase', message: 'The envelope isn’t ready to seal.' });
    const ids = new Set(this.rec.ideas.map((i) => i.id));
    if (!Array.isArray(ranking) || ranking.length !== ids.size || new Set(ranking).size !== ids.size || !ranking.every((x) => ids.has(x))) {
      return c.send({ t: 'error', code: 'ranking', message: 'Rank every card exactly once.' });
    }
    await this.sealWith(ranking);
  }

  /**
   * commitment = SHA-256(canonicalJSON({ ringId, ranking, salt })). The commitment is written to the
   * public tape before the market opens; the ranking and salt are stored encrypted at rest.
   */
  async sealWith(rankingIds: string[]) {
    this.busy = true;
    try {
      const byId = new Map(this.rec.ideas.map((i) => [i.id, i]));
      const ranking: SealedCard[] = rankingIds.map((id) => {
        const i = byId.get(id)!;
        return { id, title: i.title, real: !i.isDecoy };
      });
      const salt = randomSaltHex(32);
      const commitment = await commit({ ringId: this.id, ranking, salt });
      const seal: SealRecord = { commitment, ranking, salt, sealedAt: now(), revealedAt: null };
      // Make sure the ring row exists before the seal row (foreign key), then persist the seal.
      await this.svc.store.saveRing(this.toRecord(), [], new Map());
      await this.svc.store.saveSeal(this.id, seal);
      this.rec.seal = seal;
      const e = this.append({ kind: 'seal', commitment });
      this.pushTape([e]);
      this.openMarket();
    } finally {
      this.busy = false;
    }
  }

  /* ---------------- market ---------------- */

  private openMarket() {
    this.rec.marketEndsAt = now() + this.rec.marketSeconds * 1000;
    this.sampleHistory(true);
    this.recordPhase('market');
    this.comment(templateLine({ kind: 'open', recipient: this.rec.recipient, ideas: this.realIdeas.length }), 'template');
    this.armMarket();
  }

  /** (Re)arm timers for an open market. Used on open and on restore after a restart. */
  armMarket() {
    if (this.rec.phase !== 'market' || !this.rec.marketEndsAt) return;
    const left = this.rec.marketEndsAt - now();
    if (left <= 0) {
      void this.bell('timer');
      return;
    }
    this.later(() => this.bell('timer'), left);
    for (const s of [60, 30, 10]) {
      const at = left - s * 1000;
      if (at > 0 && !this.timeMarks.has(s)) this.later(() => {
        this.timeMarks.add(s);
        if (this.rec.phase === 'market') this.comment(templateLine({ kind: 'time', seconds: s }), 'template');
      }, at);
    }
    this.idleLoop();
    if (this.rec.botsEnabled) this.startBots();
  }

  private idleLoop() {
    this.later(() => {
      if (this.rec.phase !== 'market') return;
      if (now() - this.lastCommentAt > 14_000) {
        const p = this.prices;
        const li = p.indexOf(Math.max(...p));
        this.comment(templateLine({ kind: 'idle', leader: this.realIdeas[li].title, pct: p[li] }), 'template');
      }
      this.sampleHistory(true);
      this.broadcast({ t: 'prices', prices: this.prices, q: this.q, at: now() }, (c) => !this.hidesMarket(c));
      this.idleLoop();
    }, 5000);
  }

  private later(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
    return t;
  }

  tradeFromClient(c: Conn, clientTradeId: string, ideaId: string, spend: number) {
    const ack = (x: { ok: boolean; shares?: number; cost?: number; error?: string; duplicate?: boolean }) =>
      c.send({ t: 'tradeAck', clientTradeId, ...x });
    if (typeof clientTradeId !== 'string' || clientTradeId.length < 6 || clientTradeId.length > 64) return ack({ ok: false, error: 'Bad trade id.' });
    const prev = this.tradeIds.get(clientTradeId);
    if (prev) return ack({ ...prev, duplicate: true }); // idempotent: duplicates are ignored
    if (c.isRecipient && !this.rec.isSample) return ack({ ok: false, error: 'The recipient can’t trade.' });
    if (c.isRecipient && this.rec.isSample) return ack({ ok: false, error: 'You sealed the answer, so you watch this one. The ring is guessing you!' });
    const p = this.player(c.playerId);
    if (!p || p.isBot) return ack({ ok: false, error: 'Join the ring first.' });
    const times = (this.tradeTimes.get(p.id) ?? []).filter((t) => now() - t < 1000);
    if (times.length >= CONFIG.tradesPerSecondPerPlayer) return ack({ ok: false, error: 'Easy! One trade at a time.' });
    times.push(now());
    this.tradeTimes.set(p.id, times);
    const r = this.trade(p, ideaId, spend, clientTradeId);
    if ('error' in r) return ack({ ok: false, error: r.error });
    ack({ ok: true, shares: r.shares, cost: r.cost });
    c.send({ t: 'you', you: this.you(c) });
  }

  /** The single authority for every trade, human or bot. */
  trade(p: PlayerRecord, ideaId: string, spendRaw: number, clientTradeId?: string): { shares: number; cost: number } | { error: string } {
    if (this.rec.phase !== 'market' || !this.rec.marketEndsAt || now() >= this.rec.marketEndsAt) return { error: 'The market is closed.' };
    const real = this.realIdeas;
    const idx = real.findIndex((i) => i.id === ideaId);
    if (idx < 0) return { error: 'That idea isn’t on the market.' };
    const spend = Math.round(Number(spendRaw) * 100) / 100;
    if (!Number.isFinite(spend) || spend < CONFIG.tradeMin) return { error: `Minimum ${CONFIG.tradeMin} point.` };
    if (spend > p.points + 1e-9) return { error: 'Not enough points.' };
    const before = this.prices;
    const shares = sharesForSpend(this.q, this.rec.b, idx, spend);
    real[idx].q += shares;
    p.points = Math.max(0, p.points - spend);
    p.holdings[ideaId] = (p.holdings[ideaId] ?? 0) + shares;
    const after = this.prices;
    this.tradesTotal++;
    const e = this.append(
      { kind: 'trade', playerId: p.id, handle: p.handle, isBot: p.isBot, ideaId, shares: round2(shares), cost: spend, priceAfter: after[idx] },
      clientTradeId,
      !p.isBot, // a human's acknowledged trade is written right away; bot trades ride the 1s batch
    );
    if (clientTradeId) {
      this.tradeIds.set(clientTradeId, { ok: true, shares: round2(shares), cost: spend });
      if (this.tradeIds.size > 5000) this.tradeIds.delete(this.tradeIds.keys().next().value!);
    }
    this.sampleHistory();
    this.pushTape([e]);
    this.broadcast({ t: 'prices', prices: after, q: this.q, at: now() }, (c) => !this.hidesMarket(c));
    this.react(p, idx, before, after, spend);
    return { shares, cost: spend };
  }

  /** Commentary: templates always; LLM only for big swings, the bell and the reveal (capped). */
  private react(p: PlayerRecord, idx: number, before: number[], after: number[], spend: number) {
    const ideas = this.realIdeas;
    const title = ideas[idx].title;
    const from = before[idx];
    const to = after[idx];
    const leadBefore = before.indexOf(Math.max(...before));
    const leadAfter = after.indexOf(Math.max(...after));
    const sinceLast = now() - this.lastCommentAt;
    if (to - from >= CONFIG.llmSwingThreshold && !this.commentInFlight) {
      this.commentInFlight = true;
      const fallback = templateLine({ kind: 'big', handle: p.handle, idea: title, from, to });
      void ai
        .commentLine('swing', { player: p.handle, player_is_bot: p.isBot, idea: title, from_pct: Math.round(from * 100), to_pct: Math.round(to * 100), recipient: this.rec.recipient }, this.commentBudget)
        .then((line) => {
          if (this.rec.phase === 'market' || this.rec.phase === 'closed') this.comment(line ?? fallback, line ? 'ai' : 'template');
        })
        .finally(() => (this.commentInFlight = false));
      return;
    }
    if (leadAfter !== leadBefore && sinceLast > 1500) {
      this.comment(templateLine({ kind: 'lead', idea: ideas[leadAfter].title, pct: after[leadAfter], prev: ideas[leadBefore].title }), 'template');
    } else if (to - from >= 0.06 && sinceLast > 2500) {
      this.comment(templateLine({ kind: 'big', handle: p.handle, idea: title, from, to }), 'template');
    } else if (!p.isBot && sinceLast > 4000) {
      this.comment(templateLine({ kind: 'trade', handle: p.handle, idea: title, pct: to, spend, isBot: false }), 'template');
    } else if (sinceLast > 9000) {
      this.comment(templateLine({ kind: 'trade', handle: p.handle, idea: title, pct: to, spend, isBot: p.isBot }), 'template');
    }
  }

  /* ---------------- bots ---------------- */

  startBots() {
    for (const b of this.rec.players.filter((p) => p.isBot)) {
      if (this.botTimers.has(b.id)) continue;
      this.scheduleBot(b, rand(800, 3000));
    }
  }

  private scheduleBot(b: PlayerRecord, delay?: number) {
    // Aim for ~25 trades per bot over the market, jittered, with a floor and ceiling.
    const base = Math.min(Math.max((this.rec.marketSeconds * 1000) / 25, CONFIG.botIntervalMs[0]), 16_000);
    const d = delay ?? rand(base * 0.5, base * 1.5);
    const t = setTimeout(() => {
      this.botTimers.delete(b.id);
      if (this.rec.phase !== 'market') return;
      this.botTrade(b);
      this.scheduleBot(b);
    }, d);
    this.botTimers.set(b.id, t);
  }

  private botTrade(b: PlayerRecord) {
    const ideas = this.realIdeas;
    if (!ideas.length || b.points < CONFIG.tradeMin) return;
    const p = this.prices;
    const h = this.rec.history;
    const past = h.length > 8 ? h[h.length - 9].p : h[0]?.p ?? p;
    const delta = p.map((x, i) => x - (past[i] ?? x));
    let pick = 0;
    const style = b.botStyle as BotStyle;
    if (style === 'momentum') {
      const best = delta.indexOf(Math.max(...delta));
      pick = delta[best] > 0.005 ? best : p.indexOf(Math.max(...p));
    } else if (style === 'contrarian') {
      const worst = delta.indexOf(Math.min(...delta));
      pick = delta[worst] < -0.005 ? worst : p.indexOf(Math.min(...p));
    } else if (style === 'hunch' && this.rec.isSample) {
      // Sample rings only (fictional recipient, disclosed on screen): a noisy peek at the sealed ranking.
      // In a live ring no bot ever reads the real answer.
      const order = (this.rec.seal?.ranking ?? []).filter((c) => c.real).map((c) => ideas.findIndex((i) => i.id === c.id)).filter((i) => i >= 0);
      const r = Math.random();
      pick = order.length ? (r < 0.5 ? order[0] : r < 0.75 ? order[Math.min(1, order.length - 1)] : Math.floor(Math.random() * ideas.length)) : 0;
    } else if (style === 'hunch') {
      // Live rings: follows the crowd, buying the idea the most human players hold.
      const humans = this.rec.players.filter((x) => !x.isBot);
      const backers = ideas.map((i) => humans.filter((x) => (x.holdings[i.id] ?? 0) > 0).length);
      const top = Math.max(...backers);
      pick = top > 0 && Math.random() < 0.8 ? backers.indexOf(top) : Math.floor(Math.random() * ideas.length);
    } else {
      pick = Math.floor(Math.random() * ideas.length);
    }
    const frac = style === 'chaos' ? rand(0.02, 0.06) : rand(0.05, 0.12);
    const spend = Math.min(b.points, Math.max(CONFIG.tradeMin, Math.round(b.points * frac * 100) / 100), 15);
    if (spend >= CONFIG.tradeMin) this.trade(b, ideas[pick].id, spend);
  }

  private stopBots() {
    for (const t of this.botTimers.values()) clearTimeout(t);
    this.botTimers.clear();
  }

  /* ---------------- bell + reveal ---------------- */

  async bell(by: 'host' | 'timer') {
    if (this.rec.phase !== 'market') return;
    this.stopBots();
    this.rec.closedAt = now();
    this.rec.marketEndsAt = Math.min(this.rec.marketEndsAt ?? now(), now());
    this.sampleHistory(true);
    const p = this.prices;
    const li = p.indexOf(Math.max(...p));
    this.recordPhase('closed');
    const leader = this.realIdeas[li]?.title ?? '';
    const fallback = templateLine({ kind: 'bell', leader, pct: p[li] ?? 0 });
    this.comment(fallback, 'template');
    log('bell', this.id, by);
    // A 3-second hush, then the envelope opens. Meanwhile an AI line may arrive.
    const hush = new Promise((r) => setTimeout(r, CONFIG.bellHushMs));
    const line = ai.commentLine('bell', { favourite: leader, favourite_pct: Math.round((p[li] ?? 0) * 100), recipient: this.rec.recipient, trades: this.tradesTotal }, this.commentBudget);
    await hush;
    const got = await Promise.race([line, new Promise<null>((r) => setTimeout(() => r(null), 1500))]);
    if (got) this.comment(got, 'ai');
    await this.reveal();
  }

  async reveal() {
    if (this.rec.phase !== 'closed' || !this.rec.seal) return;
    const s = this.rec.seal;
    const ok = await verify({ ringId: this.id, ranking: s.ranking, salt: s.salt }, s.commitment);
    const winner = winningIdeaId(s.ranking);
    const rows: ScoreRow[] = scoreboard(
      this.rec.players.map((p) => ({ id: p.id, handle: p.handle, isBot: p.isBot, points: p.points, holdings: p.holdings })),
      winner,
    );
    this.rec.result = { winningIdeaId: winner, scoreboard: rows };
    this.rec.revealedAt = now();
    s.revealedAt = this.rec.revealedAt;
    this.rec.deleteAfter = this.rec.revealedAt + (this.rec.isSample ? CONFIG.retentionHoursSample : CONFIG.retentionHoursLive) * 3600_000;
    const e = this.append({ kind: 'reveal', commitment: s.commitment, ideaId: winner ?? undefined });
    this.pushTape([e]);
    this.recordPhase('revealed');
    const ideas = this.realIdeas;
    const wi = ideas.findIndex((i) => i.id === winner);
    const atBell = this.rec.history.length ? this.rec.history[this.rec.history.length - 1].p : this.prices;
    const winTitle = ideas[wi]?.title ?? '';
    const fallback = templateLine({ kind: 'reveal', recipient: this.rec.recipient, winner: winTitle, pctAtBell: atBell[wi] ?? 0, verified: ok });
    const top = rows[0];
    const line = await ai.commentLine(
      'reveal',
      { recipient: this.rec.recipient, winning_idea: winTitle, ring_had_it_at_pct: Math.round((atBell[wi] ?? 0) * 100), top_scorer: top?.handle, top_is_bot: top?.isBot, seal_verified: ok },
      this.commentBudget,
    );
    this.comment(line ?? fallback, line ? 'ai' : 'template');
    this.svc.onDirty(this);
  }

  /* ---------------- persistence ---------------- */

  toRecord(): RingRecord {
    this.rec.aiCalls = this.aiBudget.aiCalls + this.commentBudget.aiCalls;
    return this.rec;
  }

  /** After a restart: resume whatever phase we were in. */
  resume() {
    if (this.rec.phase === 'normalising') void this.normalise();
    else if (this.rec.phase === 'market') this.armMarket();
    else if (this.rec.phase === 'closed') void this.reveal();
  }

  dispose(reason = 'Ring closed') {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.stopBots();
    for (const c of this.conns) {
      c.send({ t: 'notice', message: reason });
    }
  }

  async deleteByHost(c: Conn) {
    if (!c.isHost) return false;
    this.dispose('The host deleted this ring.');
    await this.svc.store.deleteRing(this.id);
    this.svc.onDeleted(this);
    return true;
  }
}

export function pickPersona(key?: string): Persona {
  return PERSONAS.find((p) => p.key === key) ?? PERSONAS[Math.floor(Math.random() * PERSONAS.length)];
}
