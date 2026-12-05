/** Original illustrations used across the app. */

export function BellArt({ size = 160, swinging = false }: { size?: number; swinging?: boolean }) {
  return (
    <svg viewBox="0 0 200 220" width={size} height={size * 1.1} aria-hidden="true" className={swinging ? 'bell-swing' : undefined}>
      <defs>
        <linearGradient id="brass" x1="0" x2="1">
          <stop offset="0" stopColor="#7a4a10" />
          <stop offset="0.3" stopColor="#ffd36e" />
          <stop offset="0.55" stopColor="#fff1c4" />
          <stop offset="0.8" stopColor="#d99a2b" />
          <stop offset="1" stopColor="#6a3c0c" />
        </linearGradient>
      </defs>
      <rect x="90" y="6" width="20" height="20" rx="6" fill="url(#brass)" />
      <path d="M100 24 C 60 24 48 60 46 100 C 44 140 30 156 18 170 L 182 170 C 170 156 156 140 154 100 C 152 60 140 24 100 24 Z" fill="url(#brass)" stroke="#5a300a" strokeWidth="3" />
      <rect x="12" y="166" width="176" height="16" rx="8" fill="url(#brass)" stroke="#5a300a" strokeWidth="3" />
      <path d="M70 60 C 64 90 64 120 60 150" stroke="#fff8dc" strokeOpacity="0.55" strokeWidth="6" fill="none" strokeLinecap="round" />
      <circle cx="100" cy="196" r="14" fill="url(#brass)" stroke="#5a300a" strokeWidth="3" className="bell-clapper" />
    </svg>
  );
}

export function EnvelopeArt({ size = 220, open = false, fingerprint }: { size?: number; open?: boolean; fingerprint?: string }) {
  return (
    <svg viewBox="0 0 240 170" width={size} height={size * (170 / 240)} aria-hidden="true" className={`env-art ${open ? 'open' : ''}`}>
      <defs>
        <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6e6" />
          <stop offset="1" stopColor="#f1d9bb" />
        </linearGradient>
        <radialGradient id="wax" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#ff6aa8" />
          <stop offset="0.6" stopColor="#d81b66" />
          <stop offset="1" stopColor="#7d0a3a" />
        </radialGradient>
      </defs>
      <rect x="10" y="30" width="220" height="130" rx="10" fill="url(#paper)" stroke="#c9a37a" strokeWidth="2" />
      <path d="M10 160 L120 92 L230 160" fill="#f6e2c6" stroke="#c9a37a" strokeWidth="2" />
      <path d="M10 40 L120 112 L230 40" fill="#efd5b2" stroke="#c9a37a" strokeWidth="2" className="env-flap" />
      <g className="env-wax">
        <circle cx="120" cy="108" r="22" fill="url(#wax)" stroke="#6a0830" strokeWidth="2" />
        <text x="120" y="116" textAnchor="middle" fontFamily="Anton, Impact, sans-serif" fontSize="22" fill="#ffd6e7">G</text>
      </g>
      {fingerprint && (
        <text x="120" y="154" textAnchor="middle" fontFamily="Geist Mono, monospace" fontSize="8" fill="#8a5a3a" letterSpacing="1">
          {fingerprint.slice(0, 16)}…
        </text>
      )}
    </svg>
  );
}

export function RingArt({ size = 220 }: { size?: number }) {
  const cols = ['#ff2d87', '#ffd36e', '#34e4d9', '#ff7a45', '#7fa8ff', '#e58fc0', '#2bc29a'];
  return (
    <svg viewBox="0 0 220 220" width={size} height={size} aria-hidden="true">
      <circle cx="110" cy="110" r="72" fill="none" stroke="#ffd36e" strokeOpacity="0.4" strokeWidth="2" strokeDasharray="4 8" className="spin-slow" />
      {cols.map((c, i) => {
        const a = (i / cols.length) * Math.PI * 2 - Math.PI / 2;
        const x = 110 + Math.cos(a) * 72;
        const y = 110 + Math.sin(a) * 72;
        return (
          <g key={i}>
            <circle cx={x} cy={y} r="18" fill={c} />
            <circle cx={x} cy={y - 4} r="6" fill="#1a0620" opacity="0.7" />
            <path d={`M${x - 9} ${y + 10} Q ${x} ${y} ${x + 9} ${y + 10}`} fill="#1a0620" opacity="0.7" />
          </g>
        );
      })}
      <g transform="translate(86 80)">
        <rect x="0" y="12" width="48" height="36" rx="4" fill="#ff2d87" />
        <rect x="20" y="12" width="8" height="36" fill="#ffd36e" />
        <rect x="-3" y="6" width="54" height="10" rx="3" fill="#ff5a9a" />
        <path d="M24 6 C 14 -6 4 2 14 6 M24 6 C 34 -6 44 2 34 6" stroke="#ffd36e" strokeWidth="4" fill="none" />
      </g>
    </svg>
  );
}

export function PersonaScene({ k, size = 260 }: { k: string; size?: number }) {
  if (k === 'caleb')
    return (
      <svg viewBox="0 0 260 200" width={size} height={size * (200 / 260)} aria-hidden="true">
        <rect x="0" y="150" width="260" height="50" fill="#1b0b2f" />
        <path d="M0 160 Q 65 150 130 160 T 260 160 V200 H0Z" fill="#2a1347" />
        <path d="M150 150 L160 52 L192 52 L202 150 Z" fill="#fff4e3" />
        <rect x="152" y="80" width="48" height="12" fill="#ff2d87" />
        <rect x="155" y="112" width="44" height="12" fill="#ff2d87" />
        <rect x="156" y="30" width="40" height="24" rx="3" fill="#ffd36e" className="lamp" />
        <path d="M150 30 L176 12 L202 30 Z" fill="#ff2d87" />
        <path d="M196 38 L260 14 L260 62 Z" fill="#ffd36e" opacity="0.35" className="beam" />
        <path d="M40 140 L60 140 L56 148 L44 148 Z M50 140 L50 118 L66 136 Z" fill="#fff4e3" opacity="0.85" />
      </svg>
    );
  if (k === 'isaac')
    return (
      <svg viewBox="0 0 260 200" width={size} height={size * (200 / 260)} aria-hidden="true">
        <rect x="0" y="150" width="260" height="50" fill="#1b0b2f" />
        <rect x="30" y="80" width="190" height="70" rx="14" fill="#ffd36e" />
        <rect x="30" y="118" width="190" height="10" fill="#ff2d87" />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={46 + i * 38} y="90" width="30" height="22" rx="4" fill="#34204a" />
        ))}
        <rect x="196" y="90" width="18" height="40" rx="3" fill="#34204a" />
        <rect x="38" y="66" width="40" height="16" rx="3" fill="#1a0620" />
        <text x="58" y="78" textAnchor="middle" fontFamily="Anton, Impact" fontSize="13" fill="#ffd36e">9</text>
        <circle cx="70" cy="152" r="14" fill="#1a0620" />
        <circle cx="180" cy="152" r="14" fill="#1a0620" />
        <circle cx="70" cy="152" r="5" fill="#ffa63d" />
        <circle cx="180" cy="152" r="5" fill="#ffa63d" />
        <g className="notes" fill="#fff4e3">
          <circle cx="232" cy="60" r="5" />
          <rect x="236" y="34" width="2.5" height="26" />
          <circle cx="16" cy="44" r="4" />
          <rect x="19" y="22" width="2" height="22" />
        </g>
      </svg>
    );
  return (
    <svg viewBox="0 0 260 200" width={size} height={size * (200 / 260)} aria-hidden="true">
      <rect x="0" y="150" width="260" height="50" fill="#1b0b2f" />
      {[20, 60, 200, 236].map((x, i) => (
        <g key={i}>
          <path d={`M${x} ${150} L${x + 14} ${80 + (i % 2) * 14} L${x + 28} 150 Z`} fill={i % 2 ? '#2bc29a' : '#1f8a6c'} />
        </g>
      ))}
      <path d="M90 150 L130 112 L170 150 Z" fill="#ff7a45" />
      <rect x="98" y="132" width="64" height="18" fill="#ffd36e" />
      <rect x="122" y="136" width="14" height="14" fill="#34204a" />
      <g transform="translate(110 30)">
        <path d="M6 40 C -8 40 -6 16 10 20 C 8 2 32 0 32 16 C 44 4 60 20 48 30 C 60 36 52 46 44 40 Z" fill="#fff4e3" />
        <rect x="8" y="38" width="38" height="16" rx="3" fill="#fff4e3" />
      </g>
      <g stroke="#ff2d87" strokeWidth="3" strokeLinecap="round" opacity="0.9">
        <line x1="66" y1="40" x2="84" y2="58" />
        <line x1="84" y1="40" x2="66" y2="58" />
      </g>
    </svg>
  );
}
