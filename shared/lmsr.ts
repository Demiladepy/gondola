/**
 * Logarithmic Market Scoring Rule (Hanson).
 * C(q) = b * ln( Σ exp(q_j / b) ),  p_i = exp(q_i / b) / Σ exp(q_j / b)
 * All functions are pure and numerically stable (log-sum-exp).
 */

export function logSumExp(xs: number[]): number {
  if (xs.length === 0) return -Infinity;
  let m = -Infinity;
  for (const x of xs) if (x > m) m = x;
  if (!Number.isFinite(m)) return m;
  let s = 0;
  for (const x of xs) s += Math.exp(x - m);
  return m + Math.log(s);
}

export function cost(q: number[], b: number): number {
  return b * logSumExp(q.map((x) => x / b));
}

export function prices(q: number[], b: number): number[] {
  if (q.length === 0) return [];
  const z = q.map((x) => x / b);
  const lse = logSumExp(z);
  return z.map((x) => Math.exp(x - lse));
}

/** Points needed to buy `shares` of outcome i. Always > 0 for shares > 0. */
export function costToBuy(q: number[], b: number, i: number, shares: number): number {
  const next = q.slice();
  next[i] += shares;
  return cost(next, b) - cost(q, b);
}

/**
 * Inverse: how many shares of outcome i does `spend` points buy?
 * Solves C(q + Δe_i) − C(q) = spend in closed form:
 * Δ = b · ln( (S·e^{spend/b} − S + e_i) / e_i ), computed in log space.
 */
export function sharesForSpend(q: number[], b: number, i: number, spend: number): number {
  if (spend <= 0) return 0;
  const z = q.map((x) => x / b);
  const lse = logSumExp(z); // ln S
  const zi = z[i]; // ln e_i
  // ln(S·e^{spend/b} − S + e_i) = ln( S(e^{spend/b} − 1) + e_i )
  const a = lse + Math.log(Math.expm1(spend / b));
  const inner = logSumExp([a, zi]);
  return b * (inner - zi);
}

/** Probability of outcome i after buying `shares` of it. */
export function priceAfter(q: number[], b: number, i: number, shares: number): number {
  const next = q.slice();
  next[i] += shares;
  return prices(next, b)[i];
}
