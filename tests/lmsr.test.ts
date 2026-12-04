import { describe, it, expect } from 'vitest';
import { prices, cost, costToBuy, sharesForSpend, priceAfter } from '../shared/lmsr';
import { CONFIG } from '../shared/config';

const b = CONFIG.liquidityB;

describe('LMSR', () => {
  it('prices sum to 1', () => {
    for (const q of [[0, 0, 0], [10, -3, 50, 2], [1000, 999, 0, 0, 0, 0]]) {
      const p = prices(q, b);
      expect(p.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 12);
    }
  });

  it('buying raises the price of what you buy and lowers others', () => {
    const q = [0, 0, 0, 0];
    const before = prices(q, b);
    const s = sharesForSpend(q, b, 1, 10);
    const after = prices(q.map((x, i) => (i === 1 ? x + s : x)), b);
    expect(after[1]).toBeGreaterThan(before[1]);
    expect(after[0]).toBeLessThan(before[0]);
  });

  it('cost is positive and increasing in shares', () => {
    const q = [3, 1, 0, 7];
    let last = 0;
    for (const sh of [0.5, 1, 5, 20, 100]) {
      const c = costToBuy(q, b, 2, sh);
      expect(c).toBeGreaterThan(last);
      last = c;
    }
  });

  it('sharesForSpend is the exact inverse of costToBuy', () => {
    const q = [5, 12, 0, 0, 3];
    for (const spend of [0.1, 1, 10, 37.5, 100]) {
      const s = sharesForSpend(q, b, 3, spend);
      expect(costToBuy(q, b, 3, s)).toBeCloseTo(spend, 9);
    }
  });

  it('is numerically stable with large q', () => {
    const q = [1e6, 1e6 - 5, 0, -1e6];
    const p = prices(q, b);
    expect(p.every(Number.isFinite)).toBe(true);
    expect(p.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 9);
    expect(Number.isFinite(cost(q, b))).toBe(true);
    const s = sharesForSpend(q, b, 2, 10);
    expect(Number.isFinite(s)).toBe(true);
    expect(s).toBeGreaterThan(0);
  });

  it('liquidity: a single 20-point buy moves a price visibly but not to 100% (4 to 8 ideas)', () => {
    for (const n of [4, 6, 8]) {
      const q = new Array(n).fill(0);
      const s = sharesForSpend(q, b, 0, 20);
      const p = priceAfter(q, b, 0, s);
      expect(p - 1 / n).toBeGreaterThan(0.08);
      expect(p).toBeLessThan(0.75);
    }
  });

  it('a whole stack (100 points) cannot pin a price at 100%', () => {
    const q = new Array(6).fill(0);
    const s = sharesForSpend(q, b, 0, 100);
    expect(priceAfter(q, b, 0, s)).toBeLessThan(0.99);
  });
});
