import { describe, it, expect } from 'vitest';
import { commit, verify, randomSaltHex, sealPreimage, preimageBase64, type SealInput } from '../shared/seal';
import { canonicalJSON } from '../shared/canonical';
import { winningIdeaId, scoreboard } from '../shared/resolution';
import { createHash } from 'node:crypto';

const ranking = [
  { id: 'c3', title: 'Hot spring day trip', real: false },
  { id: 'c1', title: 'Learn-to-sail weekend', real: true },
  { id: 'c2', title: 'Pottery “wheel” masterclass', real: true },
];

describe('canonical JSON', () => {
  it('sorts keys and strips whitespace', () => {
    expect(canonicalJSON({ b: 1, a: [2, { d: 'x', c: null }] })).toBe('{"a":[2,{"c":null,"d":"x"}],"b":1}');
  });
});

describe('seal', () => {
  it('commit then reveal verifies', async () => {
    const input: SealInput = { ringId: 'giddy-walrus-pier', ranking, salt: randomSaltHex() };
    const c = await commit(input);
    expect(c).toMatch(/^[0-9a-f]{64}$/);
    expect(await verify(input, c)).toBe(true);
  });

  it('matches an independent SHA-256 of the preimage (and the base64 command input)', async () => {
    const input: SealInput = { ringId: 'giddy-walrus-pier', ranking, salt: randomSaltHex() };
    const c = await commit(input);
    expect(createHash('sha256').update(sealPreimage(input)).digest('hex')).toBe(c);
    const fromB64 = Buffer.from(preimageBase64(input), 'base64').toString('utf8');
    expect(createHash('sha256').update(fromB64).digest('hex')).toBe(c);
  });

  it('any change to ranking, salt, titles or ring fails', async () => {
    const input: SealInput = { ringId: 'giddy-walrus-pier', ranking, salt: randomSaltHex() };
    const c = await commit(input);
    const swapped = [ranking[0], ranking[2], ranking[1]];
    expect(await verify({ ...input, ranking: swapped }, c)).toBe(false);
    expect(await verify({ ...input, salt: randomSaltHex() }, c)).toBe(false);
    expect(await verify({ ...input, ringId: 'other-ring-name' }, c)).toBe(false);
    const retitled = ranking.map((r, i) => (i === 1 ? { ...r, title: 'Something else' } : r));
    expect(await verify({ ...input, ranking: retitled }, c)).toBe(false);
    const flipped = ranking.map((r, i) => (i === 0 ? { ...r, real: true } : r));
    expect(await verify({ ...input, ranking: flipped }, c)).toBe(false);
  });

  it('salts are 32 random bytes', () => {
    const a = randomSaltHex();
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(randomSaltHex());
  });
});

describe('resolution', () => {
  it('highest-ranked real idea wins; decoys never win', () => {
    expect(winningIdeaId(ranking)).toBe('c1');
    expect(winningIdeaId([{ id: 'd', title: 'x', real: false }])).toBe(null);
  });

  it('scores = points + winning shares, ranked with ties', () => {
    const rows = scoreboard(
      [
        { id: 'a', handle: 'A', isBot: false, points: 80, holdings: { c1: 30 } },
        { id: 'b', handle: 'B', isBot: false, points: 100, holdings: {} },
        { id: 'c', handle: 'C', isBot: true, points: 90, holdings: { c2: 40, c1: 20 } },
      ],
      'c1',
    );
    expect(rows.map((r) => [r.handle, r.score, r.rank])).toEqual([
      ['A', 110, 1],
      ['C', 110, 1],
      ['B', 100, 3],
    ]);
  });
});
