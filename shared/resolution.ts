import type { SealedCard } from './seal';

/** The market pays on the highest-ranked REAL idea. Decoys never win. */
export function winningIdeaId(ranking: SealedCard[]): string | null {
  for (const c of ranking) if (c.real) return c.id;
  return null;
}

export interface Holder {
  id: string;
  handle: string;
  isBot: boolean;
  points: number;
  holdings: Record<string, number>;
}

export interface ScoreRow {
  playerId: string;
  handle: string;
  isBot: boolean;
  points: number;
  winningShares: number;
  score: number;
  rank: number;
}

/** Final score = remaining points + 1 point per share of the winning idea. */
export function scoreboard(players: Holder[], winnerId: string | null): ScoreRow[] {
  const rows = players.map((p) => {
    const winningShares = winnerId ? p.holdings[winnerId] ?? 0 : 0;
    return {
      playerId: p.id,
      handle: p.handle,
      isBot: p.isBot,
      points: round2(p.points),
      winningShares: round2(winningShares),
      score: round2(p.points + winningShares),
      rank: 0,
    };
  });
  rows.sort((a, b) => b.score - a.score || a.handle.localeCompare(b.handle));
  let rank = 0;
  let last = NaN;
  rows.forEach((r, i) => {
    if (r.score !== last) rank = i + 1;
    last = r.score;
    r.rank = rank;
  });
  return rows;
}

export const round2 = (x: number) => Math.round(x * 100) / 100;
