/** The gondola: a hand-built SVG balloon with the whole ring in the basket. */
interface Props {
  size?: number;
  people?: number;
  flame?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

const GORES = ['#ff2d87', '#ffd36e', '#ff7a45', '#fff4e3', '#ff2d87', '#ffd36e', '#ff7a45'];

export default function Balloon({ size = 420, people = 5, flame = true, className, style }: Props) {
  const id = Math.random().toString(36).slice(2, 7);
  const heads = Array.from({ length: people }, (_, i) => 128 + (i - (people - 1) / 2) * 15);
  const skin = ['#3b1d14', '#7a4a2a', '#c58c5c', '#a0623b', '#e0ad84', '#5a2e1c'];
  return (
    <svg viewBox="0 0 256 330" width={size} height={size * (330 / 256)} className={className} style={style} aria-hidden="true">
      <defs>
        <linearGradient id={`shade-${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#2a0a3a" stopOpacity="0.55" />
          <stop offset="0.35" stopColor="#2a0a3a" stopOpacity="0" />
          <stop offset="0.62" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="1" stopColor="#2a0a3a" stopOpacity="0.6" />
        </linearGradient>
        <radialGradient id={`rim-${id}`} cx="0.3" cy="0.25" r="0.9">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`env-${id}`}>
          <path d="M128 8 C 58 8 18 58 18 112 C 18 160 60 196 96 228 L 160 228 C 196 196 238 160 238 112 C 238 58 198 8 128 8 Z" />
        </clipPath>
        <pattern id={`wicker-${id}`} width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#8a4a22" />
          <path d="M0 4 Q2 2 4 4 T8 4" stroke="#c07a3a" strokeWidth="1.6" fill="none" />
          <path d="M0 8 Q2 6 4 8 T8 8" stroke="#5e2f14" strokeWidth="1" fill="none" />
        </pattern>
        <radialGradient id={`flame-${id}`} cx="0.5" cy="0.8" r="0.7">
          <stop offset="0" stopColor="#fff7c2" />
          <stop offset="0.45" stopColor="#ffb347" />
          <stop offset="1" stopColor="#ff2d87" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g clipPath={`url(#env-${id})`}>
        {GORES.map((c, i) => {
          const x0 = 18 + (i * 220) / GORES.length;
          const x1 = 18 + ((i + 1) * 220) / GORES.length;
          return <path key={i} d={`M128 -10 C ${x0} 30 ${x0 - 8} 150 ${(x0 + 128) / 2} 240 L ${(x1 + 128) / 2} 240 C ${x1 + 8} 150 ${x1} 30 128 -10 Z`} fill={c} />;
        })}
        <rect x="0" y="0" width="256" height="240" fill={`url(#shade-${id})`} />
        <rect x="0" y="0" width="256" height="240" fill={`url(#rim-${id})`} />
        <path d="M18 118 Q128 140 238 118" stroke="#2a0a3a" strokeOpacity="0.35" strokeWidth="5" fill="none" />
        <path d="M30 70 Q128 86 226 70" stroke="#fff" strokeOpacity="0.25" strokeWidth="3" fill="none" />
      </g>
      <path d="M96 228 L160 228 L150 244 L106 244 Z" fill="#3a1030" />
      {/* Ropes */}
      <g stroke="#2a0a3a" strokeWidth="1.5" opacity="0.9">
        <line x1="104" y1="244" x2="94" y2="282" />
        <line x1="152" y1="244" x2="162" y2="282" />
        <line x1="118" y1="244" x2="114" y2="282" />
        <line x1="138" y1="244" x2="142" y2="282" />
      </g>
      {flame && (
        <g className="balloon-flame">
          <ellipse cx="128" cy="258" rx="9" ry="16" fill={`url(#flame-${id})`} />
        </g>
      )}
      <rect x="117" y="262" width="22" height="6" rx="2" fill="#2a2030" />
      {/* Everyone in the basket */}
      {heads.map((x, i) => (
        <g key={i}>
          <circle cx={x} cy={276} r="6.2" fill={skin[i % skin.length]} />
          <rect x={x - 6} y={280} width="12" height="6" rx="3" fill={['#34e4d9', '#ffd36e', '#ff5a9a', '#7fa8ff', '#fff4e3', '#ffa63d'][i % 6]} />
        </g>
      ))}
      <path d="M88 284 L168 284 L162 322 Q128 328 94 322 Z" fill={`url(#wicker-${id})`} stroke="#4a220c" strokeWidth="2" />
      <rect x="86" y="281" width="84" height="7" rx="3" fill="#6b3416" />
    </svg>
  );
}
