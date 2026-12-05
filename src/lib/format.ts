export const pct = (p: number) => `${Math.round(p * 100)}%`;
export const pct1 = (p: number) => `${(p * 100).toFixed(1)}%`;
export const pts = (x: number) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));
export const short = (hex: string, n = 8) => `${hex.slice(0, n)}…${hex.slice(-n)}`;
export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60));
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm.padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
};

/** Market length as a person says it: 3 min, 1 hour, 1 day. */
export const span = (sec: number) => (sec >= 86400 ? `${sec / 86400} day` : sec >= 3600 ? `${sec / 3600} hour` : `${sec / 60} min`);

/** "Sat 9:41 PM", in the viewer's own time zone. */
export const bellTime = (t: number) =>
  new Date(t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

/** A one-event calendar file for a long ring's bell, built in the browser. */
export function bellIcs(ringId: string, recipient: string, endsAt: number, url: string) {
  const f = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (x: string) => x.replace(/[\\;,]/g, (c) => '\\' + c);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gondola//Ring bell//EN', 'BEGIN:VEVENT',
    `UID:${ringId}-bell@gondola`, `DTSTAMP:${f(Date.now())}`, `DTSTART:${f(endsAt)}`, `DTEND:${f(endsAt + 15 * 60_000)}`,
    `SUMMARY:${esc(`The bell rings for ${recipient}'s ring`)}`,
    `DESCRIPTION:${esc(`Last trades before the envelope opens. ${url}`)}`, `URL:${url}`,
    'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY', `DESCRIPTION:${esc('Ten minutes to the bell')}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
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
