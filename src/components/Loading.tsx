import { useEffect, useState } from 'react';
import Sky from './Sky';
import Balloon from './Balloon';
import { LOADING_TIPS } from '../../shared/content';

/** The cold-start screen: a cinematic loading card with rotating tips while the server wakes. */
export default function Loading({ label = 'The gondola is lifting off…', slowAfterMs = 6000 }: { label?: string; slowAfterMs?: number }) {
  const [tip, setTip] = useState(() => Math.floor(Math.random() * LOADING_TIPS.length));
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const a = setInterval(() => setTip((t) => (t + 1) % LOADING_TIPS.length), 4200);
    const b = setTimeout(() => setSlow(true), slowAfterMs);
    return () => {
      clearInterval(a);
      clearTimeout(b);
    };
  }, [slowAfterMs]);
  return (
    <div className="loading" role="status" aria-live="polite">
      <div className="loading-sky"><Sky intensity={0.6} horizon={0.78} /></div>
      <div className="loading-balloon"><Balloon size={260} /></div>
      <div className="loading-bottom">
        <div>
          <div className="display title-fill loading-word">Gondola</div>
          <div className="kicker">{slow ? 'Waking the server. First flight of the day takes a moment.' : label}</div>
        </div>
        <div className="loading-tip">
          <span className="kicker">Tip</span>
          <p key={tip} className="fade">{LOADING_TIPS[tip]}</p>
          <span className="spinner" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
