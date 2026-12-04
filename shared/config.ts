/**
 * Tunable values. These are config choices, not measured facts.
 * Anything quoted in the README must come from a real run, not from here.
 */
export const CONFIG = {
  startingPoints: 100,
  /** LMSR liquidity. Tuned so a 20-point buy moves a price visibly but never to 100%. */
  liquidityB: 60,
  maxRealIdeas: 8,
  minRealIdeas: 3,
  /** Total cards the recipient ranks (real ideas + decoys). */
  totalCards: 12,
  minDecoys: 4,
  marketSeconds: 300,
  marketChoices: [180, 300, 600],
  bellHushMs: 3000,
  tradeMin: 1,
  tradePresets: [5, 10, 20],
  maxPlayersPerRing: 40,
  maxRingsInMemory: 400,
  /** Bots trade on a jittered interval (ms). */
  botIntervalMs: [2600, 6200] as [number, number],
  botSpend: [3, 14] as [number, number],
  /** Swing (in probability points) that earns an LLM commentary line. */
  llmSwingThreshold: 0.12,
  llmCallsPerRing: 8,
  llmCallsPerDay: 600,
  /** Hours after the reveal before a live ring is deleted. Sample rings go sooner. */
  retentionHoursLive: 24 * 14,
  retentionHoursSample: 24,
  /** The app and sample rings stay live through this date, per the rules. */
  liveThrough: '2026-12-31T23:59:59Z',
  tradesPerSecondPerPlayer: 4,
  wsSoftLimit: 200,
  persistEveryMs: 1000,
  historyPoints: 240,
} as const;

export const OCCASIONS = [
  'Birthday',
  'Farewell',
  'Wedding',
  'Promotion',
  'New baby',
  'Graduation',
  'New home',
  'Just because',
] as const;

export const BUDGET_BANDS = [
  { id: 'small', label: 'Small treat' },
  { id: 'mid', label: 'Mid-range' },
  { id: 'big', label: 'Big gesture' },
  { id: 'splurge', label: 'Splurge' },
] as const;

export type BudgetBand = (typeof BUDGET_BANDS)[number]['id'];

export const CATEGORIES = [
  'Experience',
  'Craft',
  'Food & drink',
  'Outdoors',
  'Wellbeing',
  'Learning',
  'Music',
  'Home',
  'Style',
  'Tech',
  'Books',
  'Games',
] as const;
