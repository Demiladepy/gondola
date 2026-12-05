import { useEffect, useMemo, useState } from 'react';
import type { RingSnapshot } from '../../shared/protocol';
import { Chart } from './Market';
import { Copy, Modal } from '../components/bits';
import { clock, ideaColor, pct, pts } from '../lib/format';

/**
 * The gift plan: what the ring decided, written down so someone can go and buy it.
 * Built only from the reveal (the sealed ranking) and the market at the bell. Nothing is estimated.
 */
export function GiftPlan({ snap }: { snap: RingSnapshot }) {
  const r = snap.reveal!;
  const k = snap.ideas.findIndex((i) => i.id === r.winningIdeaId);
  const win = snap.ideas[k];
  const rk = snap.ideas.findIndex((i) => i.id === r.runnerUpId);
  const plan2 = snap.ideas[rk];
  if (!win) return null;
  const backers = r.backers.filter((b) => !b.isBot);
  const botBackers = r.backers.filter((b) => b.isBot);
  const lines = [
    `Gift plan for ${snap.recipient} (${snap.occasion}, ${snap.budget.toLowerCase()})`,
    `Get: ${win.title}${win.line ? `: ${win.line}` : ''}`,
    plan2 ? `Plan B: ${plan2.title}` : '',
    `${snap.recipient} ranked it first of the real ideas, sealed before anyone traded.`,
    `The ring had it at ${pct(r.pricesAtBell[k] ?? 0)} at the bell.`,
    backers.length ? `Backed by: ${backers.map((b) => b.handle).join(', ')}` : '',
    snap.noteCount ? `The card: ${snap.noteCount} signature${snap.noteCount === 1 ? '' : 's'}.` : '',
    `${location.origin}/r/${snap.id}`,
  ].filter(Boolean);
  return (
    <section className="plan card rise" style={{ '--c': ideaColor(k) } as React.CSSProperties} aria-label="The gift plan">
      <div className="kicker">The gift plan</div>
      <dl className="plan-grid">
        <div className="plan-get">
          <dt>Get</dt>
          <dd><b className="display">{win.title}</b>{win.line && <span className="muted">{win.line}</span>}</dd>
        </div>
        {plan2 && (
          <div>
            <dt>Plan B</dt>
            <dd><span className="pill" style={{ background: ideaColor(rk) }}>{plan2.letter}</span> {plan2.title}<span className="muted small"> · {snap.recipient}’s next real pick</span></dd>
          </div>
        )}
        <div>
          <dt>Budget</dt>
          <dd>{snap.budget}</dd>
        </div>
        <div>
          <dt>Backed by</dt>
          <dd>
            {backers.length === 0 && botBackers.length === 0 && <span className="muted">Nobody held it at the bell. The envelope still knew.</span>}
            {backers.map((b) => <span key={b.handle} className="backer">{b.handle} <span className="mono muted">{pts(b.shares)} sh</span></span>)}
            {botBackers.map((b) => <span key={b.handle} className="backer">{b.handle}<span className="bot-tag">bot</span></span>)}
          </dd>
        </div>
      </dl>
      <div className="row wrap">
        <Copy text={lines.join('\n')} label="Copy the plan" className="btn btn-sm btn-hot" />
        {'share' in navigator && (
          <button className="btn btn-sm" onClick={() => navigator.share({ title: `Gift plan for ${snap.recipient}`, text: lines.join('\n') }).catch(() => {})}>Share…</button>
        )}
      </div>
      <p className="small muted">Keep it away from {snap.recipient}: they never see the result.</p>
    </section>
  );
}

/** Lead changes in the saved price history: when the ring's favourite switched. */
function leadChanges(snap: RingSnapshot) {
  const out: { t: number; k: number }[] = [];
  let lead = -1;
  for (const h of snap.history) {
    const top = Math.max(...h.p);
    const k = h.p.indexOf(top);
    // Ignore the flat opening (everything equal) and ties.
    if (h.p.filter((x) => Math.abs(x - top) < 1e-6).length > 1) continue;
    if (k !== lead) {
      out.push({ t: h.t, k });
      lead = k;
    }
  }
  return out;
}

/** Replay the market from the history saved in Netlify Database: every lead change, then the bell. */
export function Replay({ snap, onClose }: { snap: RingSnapshot; onClose: () => void }) {
  const hist = snap.history;
  const n = hist.length;
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const changes = useMemo(() => leadChanges(snap), [snap]);
  useEffect(() => {
    if (!playing || n < 2) return;
    if (i >= n - 1) {
      setPlaying(false);
      return;
    }
    // About nine seconds end to end, whatever the market length.
    const t = setTimeout(() => setI((x) => Math.min(n - 1, x + 1)), Math.max(16, 9000 / n));
    return () => clearTimeout(t);
  }, [i, playing, n]);
  if (n < 2) {
    return (
      <Modal label="Replay" onClose={onClose}>
        <p>Not enough market history to replay.</p>
        <button className="btn" onClick={onClose}>Close</button>
      </Modal>
    );
  }
  const t0 = hist[0].t;
  const frame = hist[i];
  const view: RingSnapshot = { ...snap, history: hist.slice(0, i + 1), prices: frame.p };
  const lead = frame.p.indexOf(Math.max(...frame.p));
  const seen = changes.filter((c) => c.t <= frame.t);
  const done = i >= n - 1;
  const r = snap.reveal;
  const wk = r ? snap.ideas.findIndex((x) => x.id === r.winningIdeaId) : -1;
  return (
    <Modal label="Replay the market" onClose={onClose} className="replay">
      <div className="row between">
        <div>
          <div className="kicker">Replay · from the saved history</div>
          <h2 className="display">The market, again</h2>
        </div>
        <span className="display tnum replay-clock">{clock(frame.t - t0)}</span>
      </div>
      <Chart snap={view} span={[t0, hist[n - 1].t]} />
      <div className="legend">
        {snap.ideas.map((x, k) => (
          <span key={x.id} className={k === lead ? 'on' : ''}><i style={{ background: ideaColor(k) }} />{x.letter} {pct(frame.p[k] ?? 0)}</span>
        ))}
      </div>
      <input
        type="range"
        min={0}
        max={n - 1}
        value={i}
        onChange={(e) => {
          setPlaying(false);
          setI(Number(e.target.value));
        }}
        aria-label="Scrub through the market"
        className="scrub"
      />
      <ol className="lead-log">
        {seen.slice(-4).map((c) => (
          <li key={c.t}><span className="mono muted">{clock(c.t - t0)}</span> <span className="pill" style={{ background: ideaColor(c.k) }}>{snap.ideas[c.k]?.letter}</span> <b style={{ color: ideaColor(c.k) }}>{snap.ideas[c.k]?.title}</b> takes the lead</li>
        ))}
        {done && <li><span className="mono muted">{clock(frame.t - t0)}</span> 🔔 The bell{wk >= 0 && <> · the envelope said <b style={{ color: ideaColor(wk) }}>{snap.ideas[wk].title}</b></>}</li>}
      </ol>
      <div className="row between">
        <span className="small muted">{changes.length} lead change{changes.length === 1 ? '' : 's'} · {n} saved price points</span>
        <div className="row">
          <button className="btn btn-sm" onClick={() => { if (done) setI(0); setPlaying((p) => !p || done); }}>{playing && !done ? 'Pause' : done ? 'Play again' : 'Play'}</button>
          <button className="btn btn-sm btn-ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}
