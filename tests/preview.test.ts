import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { rewrite } from '../netlify/edge-functions/ring-preview';

const html = readFileSync('index.html', 'utf8');

describe('ring link previews', () => {
  it('names the ring and its stage, and makes the image URL absolute', () => {
    const out = rewrite(html, { recipient: 'Nathan', phase: 'market', isSample: false }, 'https://example.test');
    expect(out).toContain('<title>Who knows Nathan best? · Gondola</title>');
    expect(out).toContain('property="og:title" content="Who knows Nathan best? · Gondola"');
    expect(out).toContain('Trade points on what Nathan will love before the bell.');
    expect(out).toContain('content="https://example.test/og.png"');
  });
  it('never says more than a stranger with the link could see', () => {
    const out = rewrite(html, { recipient: 'Nathan', phase: 'revealed', isSample: false }, 'https://example.test');
    const desc = out.match(/property="og:description" content="([^"]*)"/)![1];
    expect(desc).toBe('The envelope is open: the ring found the gift.');
    // No idea, price or winner can appear: previewText only ever sees the name, the phase and the sample flag.
  });
  it('escapes the name, and falls back to the generic preview when the ring is unknown', () => {
    expect(rewrite(html, { recipient: '<b>"x"</b>', phase: 'ideas', isSample: false }, 'https://e.test')).toContain('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    const generic = rewrite(html, null, 'https://e.test');
    expect(generic).toContain('<title>Gondola · Everyone in the basket</title>');
    expect(generic).toContain('content="https://e.test/og.png"');
  });
});
