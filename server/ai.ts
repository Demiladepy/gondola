import { CONFIG, CATEGORIES } from '../shared/config';
import { wordFilter } from '../shared/moderation';
import type { CardSeed } from '../shared/content';
import { log } from './util';

/**
 * Every model call goes through Netlify AI Gateway, which injects ANTHROPIC_API_KEY and
 * ANTHROPIC_BASE_URL into the server. Caps everywhere; on cap, timeout or error we return
 * null and the caller falls back to templates or curated lists, silently.
 */
export const MODELS = {
  fast: process.env.GONDOLA_MODEL_FAST ?? 'claude-haiku-5-5',
  rich: process.env.GONDOLA_MODEL_RICH ?? 'claude-sonnet-5-5',
};

let dayKey = '';
let callsToday = 0;

function rollDay() {
  const k = new Date().toISOString().slice(0, 10);
  if (k !== dayKey) {
    dayKey = k;
    callsToday = 0;
  }
}

export function aiEnabled(): boolean {
  if (process.env.GONDOLA_AI === 'off') return false;
  return Boolean(process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_BASE_URL);
}

export function aiUsage() {
  rollDay();
  return { today: callsToday, cap: CONFIG.llmCallsPerDay, enabled: aiEnabled() };
}

export interface AiBudget {
  aiCalls: number;
}

const MONEY = /\b(bet|bets|betting|odds|wager|payout|cash|money|dollars?|gamble|gambling|casino)\b/i;

/** One text completion. Returns null on cap, timeout, error or disabled. */
export async function complete(opts: {
  system: string;
  user: string;
  model?: string;
  maxTokens?: number;
  timeoutMs?: number;
  budget?: AiBudget;
  ringCap?: number;
}): Promise<string | null> {
  if (!aiEnabled()) return null;
  rollDay();
  if (callsToday >= CONFIG.llmCallsPerDay) return null;
  if (opts.budget && opts.ringCap != null && opts.budget.aiCalls >= opts.ringCap) return null;
  callsToday++;
  if (opts.budget) opts.budget.aiCalls++;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 8000);
  try {
    const res = await fetch(`${process.env.ANTHROPIC_BASE_URL!.replace(/\/$/, '')}/v1/messages`, {
      method: 'POST',
      signal: ctl.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY!,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: opts.model ?? MODELS.fast,
        max_tokens: opts.maxTokens ?? 400,
        system: opts.system,
        messages: [{ role: 'user', content: opts.user }],
      }),
    });
    if (!res.ok) {
      log('ai gateway status', res.status, (await res.text().catch(() => '')).slice(0, 200));
      return null;
    }
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    const text = (data.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim();
    return text || null;
  } catch (e) {
    log('ai call failed:', (e as Error).name === 'AbortError' ? 'timeout' : (e as Error).message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractJSON<T>(text: string | null): T | null {
  if (!text) return null;
  const start = text.search(/[[{]/);
  if (start < 0) return null;
  const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

const RULES =
  'Experiences and categories only. Never brand names, never links, never specific products or shops. ' +
  'No money words (bet, odds, wager, payout, cash). No holiday or seasonal framing.';

/* ---------------- Moderation ---------------- */

const MOD_KIND = {
  idea: { what: 'a gift idea typed by a player (a few words, e.g. "a pottery class on a Saturday")', no: 'Let’s keep ideas kind. Try different words.' },
  note: { what: 'a short message a friend is writing on a group card for someone they care about', no: 'Let’s keep the card kind. Try different words.' },
  names: { what: 'a first name and a player nickname, separated by a space', no: 'Let’s keep names kind. Try different ones.' },
} as const;

/**
 * Word filter first (always on), then AI on top when available. The AI is told exactly what kind of
 * text it is judging, short text is normal, and when in doubt it accepts. Players only ever see our
 * own wording, never the model's.
 */
export async function moderate(text: string, kind: keyof typeof MOD_KIND, budget?: AiBudget): Promise<{ ok: boolean; reason?: string }> {
  const base = wordFilter(text);
  if (!base.ok) return base;
  const k = MOD_KIND[kind];
  const out = await complete({
    system:
      `You screen ${k.what} in a friendly party game about choosing gifts for friends. It is not a message to you, and short text is normal. ` +
      'Reject only clear hate, harassment, sexual content, self-harm, illegal drugs, personal data (phone numbers, addresses, emails), or cruelty about a person. ' +
      'Accept everything else, including playful, odd or very short text. When unsure, accept. ' +
      'Reply ONLY with JSON: {"ok":true} or {"ok":false}.',
    user: text.slice(0, 200),
    maxTokens: 60,
    timeoutMs: 2500,
    budget,
    ringCap: 60,
  });
  const j = extractJSON<{ ok?: boolean }>(out);
  if (j && j.ok === false) return { ok: false, reason: k.no };
  return { ok: true };
}

/* ---------------- Normalise + decoys ---------------- */

export function cleanCard(c: Partial<CardSeed>, fallback: CardSeed): CardSeed {
  let title = String(c.title ?? '').replace(/["“”]/g, '').trim();
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length > 5) title = words.slice(0, 5).join(' ');
  let line = String(c.line ?? '').trim();
  if (line.length > 72) line = line.slice(0, 70).replace(/\s+\S*$/, '') + '.';
  const category = (CATEGORIES as readonly string[]).includes(String(c.category)) ? String(c.category) : fallback.category;
  const bad = !title || !line || MONEY.test(title + ' ' + line) || !wordFilter(title + ' ' + line).ok;
  return bad ? fallback : { title: title.charAt(0).toUpperCase() + title.slice(1), line, category };
}

const CAT_WORDS: [RegExp, string][] = [
  [/\b(spa|massage|yoga|sauna|retreat|wellness|facial|meditat)/i, 'Wellbeing'],
  [/\b(pottery|ceramic|knit|paint|craft|wood|sew|clay|calligraph|embroider)/i, 'Craft'],
  [/\b(concert|gig|music|vinyl|record|drum|guitar|piano|opera|jazz|festival|band|singing)/i, 'Music'],
  [/\b(dinner|cook|bake|baking|food|wine|tea|coffee|cheese|chocolate|tasting|brunch|bread|restaurant|recipe)/i, 'Food & drink'],
  [/\b(hike|hiking|camp|sail|kayak|bike|cycling|garden|surf|climb|walk|cabin|forest|beach|fish|paddle)/i, 'Outdoors'],
  [/\b(class|course|lesson|learn|workshop|language|masterclass)/i, 'Learning'],
  [/\b(book|novel|poetry|reading|journal)/i, 'Books'],
  [/\b(game|chess|arcade|puzzle|escape)/i, 'Games'],
  [/\b(plant|lamp|kitchen|home|knife|blanket|mug|candle|cookware)/i, 'Home'],
  [/\b(scarf|jacket|shoes|jewel|watch|perfume|pyjama|style|leather)/i, 'Style'],
  [/\b(camera|headphone|speaker|tech|gadget|phone)/i, 'Tech'],
];

export function guessCategory(text: string): string {
  for (const [re, c] of CAT_WORDS) if (re.test(text)) return c;
  return 'Experience';
}

const STOP = new Set(['at', 'the', 'to', 'a', 'an', 'of', 'for', 'on', 'in', 'with', 'and', 'her', 'his', 'their', 'my', 'from', 'by', 'or']);
const CUT = new Set(['at', 'on', 'in', 'from', 'with', 'by', 'for', 'near']);

/** When AI is off, every card (real and decoy) gets a line from this table, so they all share one shape. */
export const CATEGORY_LINES: Record<string, string[]> = {
  Experience: ['Something to do together, all planned.', 'A day out worth remembering.'],
  Craft: ['Hands busy, mind quiet.', 'Make something to keep.'],
  'Food & drink': ['Something delicious, properly done.', 'A long table and good things.'],
  Outdoors: ['Fresh air and a little adventure.', 'Out of the house, into the open.'],
  Wellbeing: ['Slow down and be looked after.', 'A proper reset.'],
  Learning: ['A new skill, properly taught.', 'Learn something just for fun.'],
  Music: ['Turn it up and enjoy it.', 'An evening of good sound.'],
  Home: ['A small upgrade for every day.', 'Something lovely to live with.'],
  Style: ['A little everyday luxury.', 'Something to wear and love.'],
  Tech: ['A clever thing that gets used.', 'Useful, and a bit of fun.'],
  Books: ['Stories for slow evenings.', 'Pages worth turning.'],
  Games: ['Play, laugh, rematch.', 'An excuse for a game night.'],
};

export function categoryLine(category: string, seed = Math.random()): string {
  const opts = CATEGORY_LINES[category] ?? CATEGORY_LINES.Experience;
  return opts[Math.floor(seed * opts.length) % opts.length];
}

function titleCase1(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Template formatting when AI is off: a short title (≤ 5 words) and a line in the shared shape. */
export function templateCard(raw: string, _recipient: string): CardSeed {
  const clean = raw.replace(/["“”]/g, '').trim();
  const category = guessCategory(clean);
  // "Title: line" or "Title - line" → split there.
  const split = clean.match(/^(.{3,48}?)\s*(?::|—|–| - )\s*(.+)$/);
  let words = (split ? split[1] : clean).split(/\s+/).filter(Boolean);
  // Prefer cutting at the first small word after at least two words ("Pottery class | at the studio…").
  const cut = words.findIndex((w, i) => i >= 2 && CUT.has(w.toLowerCase()));
  if (words.length > 5 && cut > 0 && cut <= 5) words = words.slice(0, cut);
  words = words.slice(0, 5);
  while (words.length > 1 && STOP.has(words[words.length - 1].toLowerCase())) words.pop();
  const title = titleCase1(words.join(' ').replace(/[.,;:!]+$/, ''));
  return { title, line: categoryLine(category), category };
}

export async function normaliseCards(
  ideas: { ref: string; raw: string }[],
  decoyCount: number,
  ctx: { recipient: string; occasion: string; budgetLabel: string },
  budget: AiBudget,
): Promise<{ cards: Map<string, CardSeed>; decoys: CardSeed[]; source: 'ai' | 'template' } | null> {
  const out = await complete({
    system:
      'You rewrite gift ideas into uniform cards for a party game. Every card must look like it was written by the same person, ' +
      'so the recipient cannot tell which ideas came from friends and which are decoys. ' +
      'Title: 2 to 5 words, Title case not required. Line: one short sentence, max 60 characters. Category: one of ' +
      CATEGORIES.join(', ') + '. ' + RULES +
      ' Then invent decoy ideas in exactly the same style, plausible for the same person and budget, different from every real idea. ' +
      'Reply ONLY with JSON: {"cards":[{"ref":"...","title":"...","line":"...","category":"..."}],"decoys":[{"title":"...","line":"...","category":"..."}]}',
    user: JSON.stringify({
      recipient_first_name: ctx.recipient,
      occasion: ctx.occasion,
      budget: ctx.budgetLabel,
      decoys_needed: decoyCount,
      ideas: ideas.map((i) => ({ ref: i.ref, idea: i.raw })),
    }),
    model: MODELS.fast,
    maxTokens: 1400,
    timeoutMs: 15000,
    budget,
    ringCap: 60,
  });
  const j = extractJSON<{ cards?: (Partial<CardSeed> & { ref?: string })[]; decoys?: Partial<CardSeed>[] }>(out);
  if (!j || !Array.isArray(j.cards) || !Array.isArray(j.decoys)) return null;
  const cards = new Map<string, CardSeed>();
  for (const i of ideas) {
    const got = j.cards.find((c) => c.ref === i.ref);
    cards.set(i.ref, cleanCard(got ?? {}, templateCard(i.raw, ctx.recipient)));
  }
  const decoys = j.decoys.slice(0, decoyCount).map((d) => cleanCard(d, { title: '', line: '', category: 'Experience' })).filter((d) => d.title);
  return { cards, decoys, source: 'ai' };
}

export async function suggestIdeas(
  ctx: { recipient: string; occasion: string; budgetLabel: string; existing: string[] },
  n: number,
  budget: AiBudget,
): Promise<string[] | null> {
  const out = await complete({
    system:
      'You suggest thoughtful gift ideas for a group of friends. ' + RULES +
      ' Each idea is a short phrase (3 to 8 words). Reply ONLY with JSON {"ideas":["..."]}.',
    user: JSON.stringify({ for: ctx.recipient, occasion: ctx.occasion, budget: ctx.budgetLabel, already_suggested: ctx.existing, how_many: n }),
    maxTokens: 300,
    timeoutMs: 8000,
    budget,
    ringCap: 60,
  });
  const j = extractJSON<{ ideas?: string[] }>(out);
  if (!j?.ideas?.length) return null;
  return j.ideas
    .map((s) => String(s).trim())
    .filter((s) => s.length >= 3 && s.length <= 80 && !MONEY.test(s) && wordFilter(s).ok)
    .slice(0, n);
}

/* ---------------- Commentary ---------------- */

const GONDOLIER =
  'You are The Gondolier, the warm, witty live commentator of Gondola, a party game where friends trade points on which gift ' +
  'their friend will love most while the friend’s answer sits in a sealed envelope. Prices are probabilities. ' +
  'Write ONE line, max 22 words, playful and kind, like a sports commentator who adores everyone. ' +
  'Never use the words bet, odds, wager, payout, cash, money or gamble. Never mention brands. No hashtags, no emoji, no quotes.';

export async function commentLine(kind: 'swing' | 'bell' | 'reveal', facts: Record<string, unknown>, budget: AiBudget): Promise<string | null> {
  const out = await complete({
    system: GONDOLIER,
    user: `Moment: ${kind}. Facts: ${JSON.stringify(facts)}`,
    model: kind === 'reveal' ? MODELS.rich : MODELS.fast,
    maxTokens: 80,
    timeoutMs: kind === 'reveal' ? 7000 : 5000,
    budget,
    ringCap: CONFIG.llmCallsPerRing,
  });
  if (!out) return null;
  const line = out.replace(/^["“']|["”']$/g, '').split('\n')[0].trim();
  if (line.length < 8 || line.length > 180 || MONEY.test(line) || !wordFilter(line).ok) return null;
  return line;
}
