export interface HistoryPoint {
  t: number;
  p: number[];
}

/**
 * Keep a price history under `max` points without losing the start of the market: when it is full,
 * drop every other point from the older half. The first and last points always stay, so a 3-minute
 * ring and a 1-day ring both chart (and replay) from the opening price to the bell.
 */
export function pushHistory(h: HistoryPoint[], point: HistoryPoint, max: number): HistoryPoint[] {
  h.push(point);
  if (h.length <= max) return h;
  const half = Math.floor(h.length / 2);
  const older = h.slice(0, half).filter((_, i) => i === 0 || i % 2 === 0);
  const out = [...older, ...h.slice(half)];
  h.length = 0;
  h.push(...out);
  return h;
}
