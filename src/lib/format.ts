export const pct = (p: number) => `${Math.round(p * 100)}%`;
export const pct1 = (p: number) => `${(p * 100).toFixed(1)}%`;
export const pts = (x: number) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));
export const short = (hex: string, n = 8) => `${hex.slice(0, n)}…${hex.slice(-n)}`;
export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const ago = (t: number, now = Date.now()) => {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  return `${Math.floor(s / 60)}m ago`;
};
export const uptime = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
};

/** Colour-blind-safe palette (Okabe–Ito, lifted for a dark background). Letters are always shown too. */
export const IDEA_COLORS = ['#E69F00', '#56B4E9', '#2BC29A', '#F0E442', '#7FA8FF', '#FF7A45', '#E58FC0', '#D9D9D9'];
export const ideaColor = (i: number) => IDEA_COLORS[i % IDEA_COLORS.length];

export const uid = () =>
  (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '').slice(0, 24);
