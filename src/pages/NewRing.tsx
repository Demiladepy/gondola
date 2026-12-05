import { useState } from 'react';
import { OCCASIONS, BUDGET_BANDS, CONFIG } from '../../shared/config';
import { api } from '../lib/api';
import { setKeys, pref } from '../lib/storage';
import { navigate, Link } from '../lib/router';
import Sky from '../components/Sky';
import Balloon from '../components/Balloon';

export default function NewRing() {
  const [recipient, setRecipient] = useState('');
  const [occasion, setOccasion] = useState<string>('Birthday');
  const [budget, setBudget] = useState('mid');
  const [handle, setHandle] = useState(pref.lastHandle);
  const [secs, setSecs] = useState<number>(CONFIG.marketSeconds);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <main className="new-ring">
      <div className="new-sky"><Sky mood="dusk" intensity={0.5} horizon={0.85} /></div>
      <div className="new-balloon"><Balloon size={220} people={4} className="bob" /></div>
      <form
        className="new-form card rise"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            const d = await api<{ ringId: string; hostToken: string; recipientToken: string; playerToken: string }>('/api/rings', {
              recipient, occasion, budget, handle, marketSeconds: secs,
            });
            pref.lastHandle = handle;
            setKeys(d.ringId, { hostToken: d.hostToken, shareToken: d.recipientToken, playerToken: d.playerToken });
            navigate(`/r/${d.ringId}`);
          } catch (e2) {
            setErr((e2 as Error).message);
            setBusy(false);
          }
        }}
      >
        <div className="kicker">Start a ring</div>
        <h1 className="display">Who’s the gift for?</h1>
        <label className="lbl" htmlFor="rcp">Their first name</label>
        <input id="rcp" className="field" required maxLength={20} placeholder="Nathan" value={recipient} onChange={(e) => setRecipient(e.target.value)} autoComplete="off" />
        <label className="lbl">Occasion</label>
        <div className="presets">
          {OCCASIONS.map((o) => (
            <button type="button" key={o} className={`chip ${occasion === o ? 'on' : ''}`} aria-pressed={occasion === o} onClick={() => setOccasion(o)}>{o}</button>
          ))}
        </div>
        <label className="lbl">Gift budget</label>
        <div className="presets">
          {BUDGET_BANDS.map((b) => (
            <button type="button" key={b.id} className={`chip ${budget === b.id ? 'on' : ''}`} aria-pressed={budget === b.id} onClick={() => setBudget(b.id)}>{b.label}</button>
          ))}
        </div>
        <label className="lbl">Market length</label>
        <div className="presets">
          {CONFIG.marketChoices.map((s) => (
            <button type="button" key={s} className={`chip ${secs === s ? 'on' : ''}`} aria-pressed={secs === s} onClick={() => setSecs(s)}>{s / 60} min</button>
          ))}
        </div>
        <label className="lbl" htmlFor="me">Your name (you’re the host)</label>
        <input id="me" className="field" required maxLength={18} placeholder="Owen" value={handle} onChange={(e) => setHandle(e.target.value)} autoComplete="nickname" />
        <div className="notice small">
          <b>What we store, and why.</b> First names, nicknames, the ideas, the sealed ranking (encrypted), and the trades, so the game works and can be verified.
          No accounts, emails or tracking. Rings are deleted {Math.round(CONFIG.retentionHoursLive / 24)} days after the reveal, and you can delete yours at any time.{' '}
          <Link to="/privacy">Privacy details</Link>
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn btn-hero wide" disabled={busy || !recipient.trim() || !handle.trim()}>{busy ? 'Inflating the balloon…' : 'Start the ring'}</button>
        <p className="muted small center">Want to see it first? <Link to="/">Try a sample ring</Link>.</p>
      </form>
    </main>
  );
}
