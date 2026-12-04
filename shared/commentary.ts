/** Templated lines for every event. Always available, zero cost. */
export type CommentEvent =
  | { kind: 'open'; recipient: string; ideas: number }
  | { kind: 'join'; handle: string; isBot: boolean }
  | { kind: 'trade'; handle: string; idea: string; pct: number; spend: number; isBot: boolean }
  | { kind: 'big'; handle: string; idea: string; from: number; to: number }
  | { kind: 'lead'; idea: string; pct: number; prev: string }
  | { kind: 'swing'; idea: string; from: number; to: number }
  | { kind: 'time'; seconds: number }
  | { kind: 'bell'; leader: string; pct: number }
  | { kind: 'reveal'; recipient: string; winner: string; pctAtBell: number; verified: boolean }
  | { kind: 'idle'; leader: string; pct: number };

const P = (x: number) => `${Math.round(x * 100)}%`;

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

export function templateLine(e: CommentEvent): string {
  switch (e.kind) {
    case 'open':
      return pick([
        `Envelope sealed. ${e.ideas} ideas on the board. Who really knows ${e.recipient}?`,
        `Market's open. ${e.recipient}'s answer is locked in the envelope. Trade what you know.`,
        `Ropes off, we're airborne. ${e.ideas} ideas, one sealed answer.`,
      ]);
    case 'join':
      return e.isBot
        ? `${e.handle} climbs into the basket. Labelled, harmless, mostly.`
        : pick([`${e.handle} is in the basket.`, `Welcome aboard, ${e.handle}.`, `${e.handle} has entered the ring.`]);
    case 'trade':
      return pick([
        `${e.handle} backs ${e.idea}. Now ${P(e.pct)}.`,
        `${e.handle} puts ${Math.round(e.spend)} points on ${e.idea}.`,
        `${e.idea} ticks up to ${P(e.pct)} on ${e.handle}'s buy.`,
      ]);
    case 'big':
      return pick([
        `Whoa. ${e.handle} just moved ${e.idea} from ${P(e.from)} to ${P(e.to)}.`,
        `Big conviction from ${e.handle}: ${e.idea} jumps to ${P(e.to)}.`,
        `${e.handle} knows something. ${e.idea}, ${P(e.from)} → ${P(e.to)}.`,
      ]);
    case 'lead':
      return pick([
        `New favourite! ${e.idea} overtakes ${e.prev} at ${P(e.pct)}.`,
        `${e.idea} takes the lead. ${e.prev} drifts behind.`,
      ]);
    case 'swing':
      return `${e.idea} swings ${P(e.from)} → ${P(e.to)}. The basket is rocking.`;
    case 'time':
      return e.seconds <= 15
        ? `${e.seconds} seconds. Last calls before the bell.`
        : `${e.seconds} seconds left. Make your hunch count.`;
    case 'bell':
      return `Ding. Market closed. ${e.leader} was the ring's favourite at ${P(e.pct)}. Hush now…`;
    case 'reveal':
      return e.verified
        ? `Envelope open, fingerprint verified. ${e.recipient}'s pick: ${e.winner}. The ring had it at ${P(e.pctAtBell)}.`
        : `Envelope open. ${e.recipient}'s pick: ${e.winner}.`;
    case 'idle':
      return pick([
        `Quiet in the basket. ${e.leader} sits at ${P(e.pct)}. Anyone disagree?`,
        `${e.leader} leads at ${P(e.pct)}. Cheap shares elsewhere, if you know better.`,
      ]);
  }
}
