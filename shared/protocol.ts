import type { SealedCard } from './seal';
import type { ScoreRow } from './resolution';

export type Phase = 'ideas' | 'normalising' | 'sealing' | 'market' | 'closed' | 'revealed';

export interface PublicIdea {
  id: string;
  letter: string; // A, B, C… so colour is never the only cue
  title: string;
  line: string;
  category: string;
  author: string; // 'ai' or a handle (hidden from recipient)
  q: number;
}

/** A card as the recipient sees it during the taste check: uniform, no hint of real/decoy. */
export interface TasteCard {
  id: string;
  title: string;
  line: string;
  category: string;
}

export interface PublicPlayer {
  id: string;
  handle: string;
  isBot: boolean;
  botStyle?: string;
  online: boolean;
}

export interface TapeEntry {
  seq: number;
  at: number;
  kind: 'trade' | 'phase' | 'seal' | 'reveal' | 'comment' | 'join' | 'idea';
  playerId?: string;
  handle?: string;
  isBot?: boolean;
  ideaId?: string;
  shares?: number;
  cost?: number;
  priceAfter?: number;
  text?: string;
  source?: 'ai' | 'template';
  phase?: Phase;
  commitment?: string;
}

export interface YouState {
  playerId: string | null;
  handle: string | null;
  points: number;
  holdings: Record<string, number>;
  isHost: boolean;
  isRecipient: boolean;
}

export interface RevealData {
  ranking: SealedCard[];
  salt: string;
  commitment: string;
  winningIdeaId: string | null;
  pricesAtBell: number[];
  top: ScoreRow[];
  totalPlayers: number;
  /** Second real idea in the recipient's ranking: the plan B. */
  runnerUpId: string | null;
  /** Who held the winning idea at the bell, biggest stake first. */
  backers: { handle: string; isBot: boolean; shares: number }[];
  /** First and last trade times, for the replay. */
  openedAt: number | null;
}

export interface CardNote {
  handle: string;
  text: string;
  at: number;
}

export interface CurtainStats {
  instanceId: string;
  instanceStartedAt: number;
  uptimeSec: number;
  region: string | null;
  deployId: string | null;
  openSockets: number;
  ringsInMemory: number;
  ringSockets: number;
  aiCallsRing: number;
  aiCapRing: number;
  aiCallsToday: number;
  aiCapDay: number;
  aiEnabled: boolean;
  dbConnected: boolean;
  persistedSeq: number;
  memoryMb: number;
  b: number;
  q: number[];
  prices: number[];
  tradesTotal: number;
}

export interface RingSnapshot {
  id: string;
  recipient: string;
  occasion: string;
  budget: string;
  phase: Phase;
  isSample: boolean;
  persona?: { key: string; tagline: string; bio: string[] };
  b: number;
  ideas: PublicIdea[];
  prices: number[];
  history: { t: number; p: number[] }[];
  players: PublicPlayer[];
  commitment: string | null;
  sealedAt: number | null;
  marketSeconds: number;
  marketEndsAt: number | null;
  closedAt: number | null;
  serverNow: number;
  tape: TapeEntry[];
  lastSeq: number;
  you: YouState;
  reveal: RevealData | null;
  yourRank: { rank: number; of: number; score: number } | null;
  botsEnabled: boolean;
  ideaCount: number; // real ideas submitted so far (ideas phase)
  tasteCards: TasteCard[] | null; // only for the recipient while sealing
  createdAt: number;
  /** The signed card. Players see every signature; a live recipient sees only the count until the reveal. */
  notes: CardNote[];
  noteCount: number;
  yourNote: string | null;
  /** Long rings: no bots, bell on a schedule. */
  isLong: boolean;
}

export type ClientMsg =
  | { t: 'hello'; ringId?: string; playerToken?: string; hostToken?: string; recipientToken?: string; lastSeq?: number; spectate?: boolean }
  | { t: 'join'; handle: string }
  | { t: 'trade'; clientTradeId: string; ideaId: string; spend: number }
  | { t: 'idea'; text: string }
  | { t: 'suggest' }
  | { t: 'removeIdea'; ideaId: string }
  | { t: 'lock'; marketSeconds?: number; bots?: boolean }
  | { t: 'seal'; ranking: string[] }
  | { t: 'bell' }
  | { t: 'curtain'; on: boolean }
  | { t: 'ping'; at: number }
  | { t: 'react'; emoji: string }
  | { t: 'note'; text: string };

export type ServerMsg =
  | { t: 'snapshot'; ring: RingSnapshot }
  | { t: 'tape'; entries: TapeEntry[] }
  | { t: 'prices'; prices: number[]; q: number[]; at: number }
  | { t: 'you'; you: YouState }
  | { t: 'joined'; playerId: string; playerToken: string; handle: string }
  | { t: 'tradeAck'; clientTradeId: string; ok: boolean; shares?: number; cost?: number; error?: string; duplicate?: boolean }
  | { t: 'curtain'; stats: CurtainStats }
  | { t: 'error'; code: string; message: string }
  | { t: 'notice'; message: string }
  | { t: 'pong'; at: number; serverNow: number }
  | { t: 'react'; emoji: string; from: string; recipient?: boolean }
  | { t: 'notes'; notes: CardNote[]; noteCount: number; yourNote: string | null };

export const LETTERS = 'ABCDEFGH';
