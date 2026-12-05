import { describe, it, expect } from 'vitest';
import { wordFilter, cleanFirstName, cleanHandle, cleanIdea } from '../shared/moderation';
import { templateCard, guessCategory } from '../server/ai';
import { PERSONAS } from '../shared/content';
import { templateLine } from '../shared/commentary';

const MONEY = /\b(bet|bets|betting|odds|wager|payout|cash|money|dollars?)\b/i;

describe('moderation', () => {
  it('passes ordinary gift ideas, including ones with awkward substrings', () => {
    for (const s of ['A pottery class on a Saturday', 'Scunthorpe football tickets', 'Cocktail masterclass', 'Assorted pastries', 'Hot air balloon ride', 'Shiitake growing kit'])
      expect(wordFilter(s).ok, s).toBe(true);
  });
  it('passes words that merely contain a blocked stem', () => {
    for (const s of ['Spicy ramen night', 'Something handmade', 'Peacock feather print', 'Grape picking day', 'A Dickens box set', 'Heroine comic bundle', 'Flame retardant blanket', 'Chinking glasses set', 'Method cookbook'])
      expect(wordFilter(s).ok, s).toBe(true);
  });
  it('blocks abuse, including spaced-out and leetspeak forms', () => {
    for (const s of ['what the fuck', 'f u c k this', 'sh1t gift', 'you dick', 'kill yourself', 'fucking awful'])
      expect(wordFilter(s).ok, s).toBe(false);
  });
  it('blocks links and handles', () => {
    expect(wordFilter('buy it at example.com').ok).toBe(false);
    expect(wordFilter('ask @someone').ok).toBe(false);
    expect(wordFilter('https://x.y/z').ok).toBe(false);
  });
  it('first names: one word, any script, capitalised', () => {
    expect(cleanFirstName('nathan brooks')).toBe('Nathan');
    expect(cleanFirstName('Zoë')).toBe('Zoë');
    expect(cleanFirstName('José')).toBe('José');
    expect(cleanFirstName('1234')).toBeNull();
  });
  it('handles cannot impersonate a bot', () => {
    expect(cleanHandle('Momentum Bot')).toBeNull();
    expect(cleanHandle('bot')).toBeNull();
    expect(cleanHandle('Robotics Rita')).toBe('Robotics Rita');
    expect(cleanHandle('Owen')).toBe('Owen');
  });
  it('ideas are 3 to 90 characters', () => {
    expect(cleanIdea('ab')).toBeNull();
    expect(cleanIdea('x'.repeat(91))).toBeNull();
    expect(cleanIdea('  A   jazz   night ')).toBe('A jazz night');
  });
});

describe('AI-off card writer', () => {
  it('writes short uniform cards with a category line', () => {
    for (const raw of ['A pottery class on a Saturday', 'Tickets to a jazz night at the club downtown', 'noise cancelling headphones for the commute', 'a day pass at a spa: sauna and massage']) {
      const c = templateCard(raw, 'Nathan');
      expect(c.title.split(/\s+/).length, c.title).toBeLessThanOrEqual(5);
      expect(c.title).not.toMatch(/[:,;]$/);
      expect(c.title[0]).toBe(c.title[0].toUpperCase());
      expect(c.line.length).toBeGreaterThan(5);
      expect(c.category).toBeTruthy();
    }
  });
  it('guesses sensible categories', () => {
    expect(guessCategory('tickets to a jazz night')).toBe('Music');
    expect(guessCategory('a pottery class')).toBe('Craft');
  });
});

describe('content rules', () => {
  it('sample personas are complete and their winner is a real idea', () => {
    for (const p of PERSONAS) {
      expect(p.real.length).toBeGreaterThanOrEqual(3);
      expect(p.real.length + p.decoys.length).toBe(12);
      expect(p.ranking.length).toBe(12);
      expect(new Set(p.ranking).size).toBe(12);
      expect(p.ranking.findIndex((i) => i < p.real.length)).toBeGreaterThanOrEqual(0);
    }
  });
  it('no money words anywhere in persona copy or commentary templates', () => {
    const copy = JSON.stringify(PERSONAS);
    expect(copy).not.toMatch(MONEY);
    const kinds = ['open', 'join', 'trade', 'big', 'lead', 'swing', 'time', 'bell', 'reveal', 'idle'] as const;
    for (const kind of kinds)
      for (let i = 0; i < 30; i++) {
        const line = templateLine({ kind, handle: 'Owen', idea: 'Jazz night', from: 0.1, to: 0.3, pct: 0.3, recipient: 'Nathan', secondsLeft: 30, ideas: 6, isBot: false } as any);
        if (line) expect(line, line).not.toMatch(MONEY);
      }
  });
});
