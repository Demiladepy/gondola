import { useMemo, useState, useEffect, useRef } from 'react';
import type { RingSnapshot, PublicIdea, TapeEntry } from '../../shared/protocol';
import { sharesForSpend, priceAfter } from '../../shared/lmsr';
import { CONFIG } from '../../shared/config';
import type { RingApi } from '../lib/useRing';
import { bellIcs, bellTime, ideaColor, pct, pct1, pts, short } from '../lib/format';
import { SignCard } from '../components/Social';
import { Countdown, Modal } from '../components/bits';
import { unlockAudio } from '../lib/sound';
import { PriceView } from '../components/Three';

/** Probability lines. `span` pins the time axis (the replay draws into a fixed frame); `tall` is the party screen. */
export function Chart({ snap, span, tall = false }: { snap: RingSnapshot; span?: [number, number]; tall?: boolean }) {
  const W = 600, H = tall ? 300 : 220;
  const hist = snap.history.length ? snap.history : [{ t: Date.now(), p: snap.prices }];
  const t0 = span ? span[0] : hist[0].t;
  const t1 = span ? Math.max(span[1], t0 + 1000) : Math.max(hist[hist.length - 1].t, t0 + 1000);
  const x = (t: number) => ((t - t0) / (t1 - t0)) * (W - 40);
  const y = (p: number) => H - 8 - p * (H - 16);
  return (
    <figure className="chart" aria-label="Probability of each idea over time">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Price history: every idea's line over time">
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1="0" x2={W} y1={y(g)} y2={y(g)} stroke="rgba(255,244,227,0.08)" strokeDasharray="4 6" />
        ))}
        {snap.ideas.map((idea, k) => {
          const d = hist.map((h, i) => `${i ? 'L' : 'M'}${x(h.t).toFixed(1)},${y(h.p[k] ?? 0).toFixed(1)}`).join(' ');
          const last = hist[hist.length - 1].p[k] ?? 0;
          return (
            <g key={idea.id}>
              <path d={d} fill="none" stroke={ideaColor(k)} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
              <circle cx={x(hist[hist.length - 1].t)} cy={y(last)} r="4" fill={ideaColor(k)} />
              <text x={x(hist[hist.length - 1].t) + 8} y={y(last) + 4} fill={ideaColor(k)} fontSize="12" fontFamily="Geist Mono">{idea.letter}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="sr-only">{snap.ideas.map((i, k) => `${i.letter} ${i.title}: ${pct(snap.prices[k] ?? 0)}`).join('; ')}</figcaption>
    </figure>
  );
}

function IdeaCard({ idea, k, price, held, onBuy, canTrade, leader }: {
  idea: PublicIdea; k: number; price: number; held: number; onBuy: () => void; canTrade: boolean; leader: boolean;
}) {
  const prev = useRef(price);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  useEffect(() => {
    if (Math.abs(price - prev.current) > 0.003) {
      setFlash(price > prev.current ? 'up' : 'down');
      const t = setTimeout(() => setFlash(null), 700);
      prev.current = price;
      return () => clearTimeout(t);
    }
  }, [price]);
  const c = ideaColor(k);
  return (
    <article className={`idea ${flash ? 'flash-' + flash : ''} ${leader ? 'leader' : ''}`} style={{ '--c': c } as React.CSSProperties}>
      <div className="idea-top">
        <span className="letter display" aria-hidden="true">{idea.letter}</span>
        <div className="idea-text">
          <h3>{idea.title}</h3>
          <p>{idea.line}</p>
        </div>
        <div className="idea-pct display tnum" aria-label={`${pct1(price)} chance this is the number one`}>{pct(price)}</div>
      </div>
      <div className="bar" aria-hidden="true"><div className="bar-fill" style={{ width: `${Math.max(1, price * 100)}%` }} /></div>
      <div className="idea-foot">
        <span className="muted small">{idea.category}{leader ? ' · ring favourite' : ''}</span>
        {held > 0 && <span className="held mono">you hold {pts(held)}</span>}
        <button className="btn btn-sm buy" onClick={onBuy} disabled={!canTrade} aria-label={`Buy ${idea.title}`}>Buy</button>
      </div>
    </article>
  );
}

function TradeSheet({ snap, idx, onClose, api }: { snap: RingSnapshot; idx: number; onClose: () => void; api: RingApi }) {
  const idea = snap.ideas[idx];
  const max = Math.floor(snap.you.points * 100) / 100;
  const [spend, setSpend] = useState(Math.min(10, max));
  const q = snap.ideas.map((i) => i.q);
  const valid = spend >= CONFIG.tradeMin && spend <= max + 1e-9;
  const shares = valid ? sharesForSpend(q, snap.b, idx, spend) : 0;
  const after = valid ? priceAfter(q, snap.b, idx, shares) : snap.prices[idx];
  return (
    <Modal label={`Buy ${idea.title}`} onClose={onClose} className="sheet">
      <div className="sheet-head" style={{ '--c': ideaColor(idx) } as React.CSSProperties}>
        <span className="letter display">{idea.letter}</span>
        <div>
          <div className="kicker">Buy shares</div>
          <h3 className="display">{idea.title}</h3>
        </div>
      </div>
      <p className="muted small">Each share pays 1 point if this is {snap.recipient}’s favourite real idea. Now {pct1(snap.prices[idx])}.</p>
      <div className="presets" role="group" aria-label="Amount">
        {CONFIG.tradePresets.map((p) => (
          <button key={p} className={`chip ${spend === p ? 'on' : ''}`} onClick={() => setSpend(Math.min(p, max))} disabled={max < CONFIG.tradeMin}>{p}</button>
        ))}
        <button className={`chip ${spend === max ? 'on' : ''}`} onClick={() => setSpend(max)} disabled={max < CONFIG.tradeMin}>All in</button>
      </div>
      <label className="lbl" htmlFor="spend">Points to spend</label>
      <div className="spend-row">
        <input id="spend" type="range" min={CONFIG.tradeMin} max={Math.max(CONFIG.tradeMin, max)} step="1" value={spend} onChange={(e) => setSpend(Number(e.target.value))} />
        <input className="field mono spend-num" type="number" inputMode="decimal" min={CONFIG.tradeMin} max={max} value={spend} onChange={(e) => setSpend(Number(e.target.value))} aria-label="Points" />
      </div>
      <div className="preview mono">
        <div><span className="muted">You get</span> <b>{pts(shares)} shares</b></div>
        <div><span className="muted">Price moves</span> <b>{pct1(snap.prices[idx])} → {pct1(after)}</b></div>
        <div><span className="muted">If it wins</span> <b>+{pts(shares)} pts</b></div>
      </div>
      <div className="sheet-actions">
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button
          className="btn btn-hero"
          disabled={!valid}
          onClick={() => {
            unlockAudio();
            api.trade(idea.id, Math.round(spend * 100) / 100);
            onClose();
          }}
          data-testid="confirm-buy"
        >
          Buy for {pts(spend)} pts
        </button>
      </div>
    </Modal>
  );
}

export function Commentary({ tape }: { tape: TapeEntry[] }) {
  const lines = tape.filter((e) => e.kind === 'comment').slice(-5).reverse();
  return (
    <section className="fm" aria-label="Commentary">
      <div className="fm-head">
        <span className="onair">ON AIR</span>
        <span className="display">Gondolier FM</span>
      </div>
      <div aria-live="polite" aria-atomic="false">
        {lines.length === 0 && <p className="muted">Warming up the microphone…</p>}
        {lines.map((l, i) => (
          <p key={l.seq} className={`fm-line ${i === 0 ? 'now' : ''}`}>
            {l.text}
            {l.source === 'ai' && <span className="ai-tag mono" title="Written live by an AI model through Netlify AI Gateway">AI</span>}
          </p>
        ))}
      </div>
    </section>
  );
}

function Tape({ snap }: { snap: RingSnapshot }) {
  const idx = new Map(snap.ideas.map((i, k) => [i.id, k]));
  const trades = snap.tape.filter((e) => e.kind === 'trade' || e.kind === 'join').slice(-12).reverse();
  return (
    <section className="tape" aria-label="Recent trades">
      <h3 className="kicker">The tape</h3>
      <ul>
        {trades.map((e) => {
          const k = idx.get(e.ideaId ?? '') ?? 0;
          return (
            <li key={e.seq} className={`tape-row ${e.playerId === snap.you.playerId ? 'mine' : ''}`}>
              {e.kind === 'join' ? (
                <span className="muted">{e.handle} climbed in</span>
              ) : (
                <>
                  <span className="who">{e.handle}{e.isBot && <span className="bot-tag">bot</span>}</span>
                  <span className="what"><span className="pill" style={{ background: ideaColor(k) }}>{snap.ideas[k]?.letter}</span> {pts(e.cost ?? 0)} pts</span>
                  <span className="mono muted">{pct(e.priceAfter ?? 0)}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Ticker({ snap }: { snap: RingSnapshot }) {
  const idx = new Map(snap.ideas.map((i, k) => [i.id, k]));
  const items = snap.tape.filter((e) => e.kind === 'trade').slice(-16);
  if (!items.length) return null;
  const row = items.map((e) => {
    const k = idx.get(e.ideaId ?? '') ?? 0;
    return (
      <span key={e.seq} className="tick-item">
        <b style={{ color: ideaColor(k) }}>{snap.ideas[k]?.letter} {snap.ideas[k]?.title}</b> {pct(e.priceAfter ?? 0)} ▲ <span className="muted">{e.handle}{e.isBot ? ' (bot)' : ''}</span>
      </span>
    );
  });
  return (
    <div className="ticker" aria-hidden="true">
      <div className="ticker-track mono">{row}{row}</div>
    </div>
  );
}

export function Players({ snap }: { snap: RingSnapshot }) {
  return (
    <section className="players" aria-label="Players in the basket">
      <h3 className="kicker">In the basket ({snap.players.length})</h3>
      <ul>
        {snap.players.map((p) => (
          <li key={p.id} className={p.id === snap.you.playerId ? 'me' : ''}>
            <span className={`dot ${p.online ? 'on' : ''}`} aria-hidden="true" />
            {p.handle}
            {p.isBot && <span className="bot-tag">bot</span>}
            {p.id === snap.you.playerId && <span className="muted small"> (you)</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RecipientCard({ snap }: { snap: RingSnapshot }) {
  return (
    <section className="who card">
      <div className="kicker">{snap.occasion} · {snap.budget}{snap.isSample ? ' · fictional' : ''}</div>
      <h2 className="display who-title">Who knows <span className="title-fill">{snap.recipient}</span> best?</h2>
      {snap.persona && (
        <>
          <p className="who-tag">{snap.persona.tagline}</p>
          <ul className="clues">{snap.persona.bio.map((b) => <li key={b}>{b}</li>)}</ul>
        </>
      )}
      {snap.commitment && (
        <div className="sealed-strip mono">
          <span aria-hidden="true">🔒</span> Envelope sealed · <span title={snap.commitment}>{short(snap.commitment, 6)}</span>
        </div>
      )}
    </section>
  );
}

export default function Market({ snap, api }: { snap: RingSnapshot; api: RingApi }) {
  const [buying, setBuying] = useState<number | null>(null);
  const open = snap.phase === 'market';
  const canTrade = open && !!snap.you.playerId && !snap.you.isRecipient;
  const leader = useMemo(() => snap.prices.indexOf(Math.max(...snap.prices)), [snap.prices]);
  const order = useMemo(() => snap.ideas.map((_, k) => k), [snap.ideas]);
  return (
    <div className="market">
      <div className="market-main">
        <RecipientCard snap={snap} />
        {snap.you.isRecipient && snap.isSample && (
          <div className="note card">You sealed this one, so you watch: the ring is trying to guess <b>you</b>. Hunch Bot knows you a little.</div>
        )}
        <div className="ideas-grid">
          {order.map((k) => (
            <IdeaCard
              key={snap.ideas[k].id}
              idea={snap.ideas[k]}
              k={k}
              price={snap.prices[k] ?? 0}
              held={snap.you.holdings[snap.ideas[k].id] ?? 0}
              canTrade={canTrade && snap.you.points >= CONFIG.tradeMin}
              leader={k === leader}
              onBuy={() => {
                unlockAudio();
                setBuying(k);
              }}
            />
          ))}
        </div>
      </div>
      <aside className="market-side">
        <section className="card chart-card">
          <div className="chart-head">
            <h3 className="kicker">Probability · live</h3>
            <Countdown endsAt={snap.phase === 'market' ? snap.marketEndsAt : null} serverNow={api.serverNow} />
          </div>
          {snap.isLong && snap.marketEndsAt && snap.phase === 'market' && (
            <div className="bell-at">
              <span>🔔 Bell rings <b>{bellTime(snap.marketEndsAt)}</b></span>
              <button
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  const ics = bellIcs(snap.id, snap.recipient, snap.marketEndsAt!, `${location.origin}/r/${snap.id}`);
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
                  a.download = `gondola-${snap.id}-bell.ics`;
                  a.click();
                }}
              >
                Add to calendar
              </button>
            </div>
          )}
          <PriceView snap={snap} chart={<Chart snap={snap} />} />
          <div className="legend">
            {snap.ideas.map((i, k) => (
              <span key={i.id}><i style={{ background: ideaColor(k) }} />{i.letter} {pct(snap.prices[k] ?? 0)}</span>
            ))}
          </div>
        </section>
        <Commentary tape={snap.tape} />
        {!snap.you.isRecipient && <SignCard snap={snap} api={api} />}
        <Tape snap={snap} />
        <Players snap={snap} />
      </aside>
      {buying != null && canTrade && <TradeSheet snap={snap} idx={buying} api={api} onClose={() => setBuying(null)} />}
    </div>
  );
}
