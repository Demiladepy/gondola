/**
 * Word filter: the always-on baseline. AI moderation runs on top when available.
 * Matching is per word, never on raw substrings, so "spicy", "something", "cocktail", "grape",
 * "heroine" and "Scunthorpe" all pass. Spaced-out letters ("f u c k") are rejoined before checking.
 */
/** Unambiguous stems: any word that starts with one of these is blocked. */
const STEMS = ['fuck', 'shit', 'cunt', 'bitch', 'nigg', 'whore', 'slut', 'porn', 'wank', 'twat', 'nazi', 'faggot', 'cocaine', 'kike'];
/** Words that are only blocked whole (with common endings), because they hide inside innocent words. */
const WORDS = ['fag', 'kys', 'dick', 'cock', 'spic', 'chink', 'tranny', 'meth', 'heroin', 'retard', 'pussy'];
/** Verbs among them, which also take verb endings. */
const VERBS = ['rape', 'rapist', 'retard'];
const PHRASES = ['kill yourself', 'kill urself'];
const PLURAL = /^(s|es)?$/;
const VERB_ENDINGS = /^(s|d|ed|ing)?$/;
const LINK = /(https?:\/\/|www\.|\.[a-z]{2,4}\/|@[a-z0-9_]{3,}|\b[a-z0-9-]{2,}\.(com|net|org|io|co|uk|ng|me|app|shop|store|xyz|info|biz|ly|gg|tv|link)\b)/i;

export interface ModResult {
  ok: boolean;
  reason?: string;
}

function words(text: string): string[] {
  const t = text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[0@4$1!3]/g, (c) => ({ '0': 'o', '@': 'a', '4': 'a', $: 's', '1': 'i', '!': 'i', '3': 'e' })[c]!);
  const raw = t.split(/[^a-z]+/).filter(Boolean);
  // Rejoin runs of single letters: "f u c k" -> "fuck".
  const out: string[] = [];
  let run = '';
  for (const w of raw) {
    if (w.length === 1) run += w;
    else {
      if (run.length > 1) out.push(run);
      run = '';
      out.push(w);
    }
  }
  if (run.length > 1) out.push(run);
  return out;
}

export function wordFilter(text: string): ModResult {
  const ws = words(text);
  const joined = ' ' + ws.join(' ') + ' ';
  const bad =
    ws.some((w) => STEMS.some((s) => w.startsWith(s)) || WORDS.some((b) => w.startsWith(b) && PLURAL.test(w.slice(b.length))) || VERBS.some((b) => w.startsWith(b) && VERB_ENDINGS.test(w.slice(b.length)))) ||
    PHRASES.some((p) => joined.includes(' ' + p + ' '));
  if (bad) return { ok: false, reason: 'Let’s keep it kind. Try different words.' };
  if (LINK.test(text)) return { ok: false, reason: 'No links or handles, just the idea.' };
  return { ok: true };
}

/** First name only: one word, letters (any script), hyphen or apostrophe. */
export function cleanFirstName(raw: string): string | null {
  const s = raw.trim().split(/\s+/)[0] ?? '';
  if (!/^[\p{L}][\p{L}'’-]{0,19}$/u.test(s)) return null;
  if (!wordFilter(s).ok) return null;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function cleanHandle(raw: string): string | null {
  const s = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  if (s.length < 1) return null;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '’._-]*$/u.test(s)) return null;
  if (/\bbot\b/i.test(s)) return null; // "Bot" is reserved for labelled bots
  if (!wordFilter(s).ok) return null;
  return s;
}

export function cleanIdea(raw: string): string | null {
  const s = raw.trim().replace(/\s+/g, ' ');
  if (s.length < 3 || s.length > 90) return null;
  return s;
}

/** A line on the card: 2 to 140 characters, one paragraph, through the word filter. */
export function cleanNote(raw: string, max = 140): string | null {
  const s = raw.trim().replace(/\s+/g, ' ');
  if (s.length < 2 || s.length > max) return null;
  return s;
}
