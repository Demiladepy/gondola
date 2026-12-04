import { createHash, randomBytes } from 'node:crypto';

export const now = () => Date.now();
export const token = (bytes = 24) => randomBytes(bytes).toString('base64url');
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const shortId = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export function shuffle<T>(xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const log = (...args: unknown[]) => console.log('[gondola]', ...args);

/** Simple token bucket keyed by string (IP, player…). */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private max: number, private windowMs: number) {}
  allow(key: string): boolean {
    const t = Date.now();
    const arr = (this.hits.get(key) ?? []).filter((x) => t - x < this.windowMs);
    if (arr.length >= this.max) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(t);
    this.hits.set(key, arr);
    if (this.hits.size > 5000) this.hits.clear();
    return true;
  }
}
