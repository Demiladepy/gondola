/**
 * Every sound is synthesised in the browser with WebAudio: original, no samples, no licences.
 * The bell is additive synthesis with the inharmonic partials of a struck bell.
 */
import { pref } from './storage';

let ctx: AudioContext | null = null;
function ac(): AudioContext | null {
  if (pref.muted) return null;
  try {
    ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from any user gesture so later sounds can play. */
export function unlockAudio() {
  ac();
}

export function bell(strength = 1) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + 0.02;
  const out = a.createGain();
  out.gain.value = 0.32 * strength;
  const comp = a.createDynamicsCompressor();
  out.connect(comp).connect(a.destination);
  const f0 = 392;
  const partials: [number, number, number][] = [
    [0.5, 0.55, 5.5], [1, 1, 4.2], [1.183, 0.5, 3.2], [1.506, 0.42, 2.6], [2, 0.38, 2.2],
    [2.514, 0.22, 1.6], [2.662, 0.2, 1.4], [3.011, 0.14, 1.1], [4.166, 0.09, 0.8], [5.433, 0.06, 0.6],
  ];
  for (const [ratio, amp, dur] of partials) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.value = f0 * ratio * (1 + (Math.random() - 0.5) * 0.002);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  // Strike transient.
  const n = noise(a, 0.05);
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2400;
  const ng = a.createGain();
  ng.gain.setValueAtTime(0.25 * strength, t);
  ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  n.connect(bp).connect(ng).connect(out);
  n.start(t);
}

function noise(a: AudioContext, seconds: number) {
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * seconds), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource();
  s.buffer = buf;
  return s;
}

/** A soft wooden tick for each trade; pitch rises with the price. */
export function tick(p = 0.5, mine = false) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(380 + p * 700, t);
  o.frequency.exponentialRampToValueAtTime(220 + p * 300, t + 0.08);
  g.gain.setValueAtTime(mine ? 0.12 : 0.045, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + 0.14);
}

/** Paper-and-air whoosh as the envelope opens. */
export function whoosh() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  const n = noise(a, 1.2);
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 0.8;
  f.frequency.setValueAtTime(300, t);
  f.frequency.exponentialRampToValueAtTime(3200, t + 0.9);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.25, t + 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  n.connect(f).connect(g).connect(a.destination);
  n.start(t);
}

/** Bright major arpeggio for "Verified". */
export function chime() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    const s = t + i * 0.09;
    g.gain.setValueAtTime(0, s);
    g.gain.linearRampToValueAtTime(0.12, s + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, s + 0.9);
    o.connect(g).connect(a.destination);
    o.start(s);
    o.stop(s + 1);
  });
}

/** Low thud for the wax stamp. */
export function thud() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  const o = a.createOscillator();
  const g = a.createGain();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.25);
  g.gain.setValueAtTime(0.5, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + 0.32);
}
