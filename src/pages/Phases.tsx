import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { RingSnapshot, TasteCard } from '../../shared/protocol';
import { CONFIG } from '../../shared/config';
import type { RingApi } from '../lib/useRing';
import { getKeys } from '../lib/storage';
import { ideaColor } from '../lib/format';
import { Copy } from '../components/bits';
import { EnvelopeArt } from '../components/Art';
import { Players } from './Market';
import { thud, unlockAudio } from '../lib/sound';
import { span } from '../lib/format';
import { OpenCard, SignCard } from '../components/Social';

function QR({ url, size = 168 }: { url: string; size?: number }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#120a1f', light: '#fff4e3' } }).then(setSvg).catch(() => {});
  }, [url]);
  return <div className="qr" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label="QR code to join this ring" />;
}

export function ShareBox({ snap, compact = false }: { snap: RingSnapshot; compact?: boolean }) {
  const url = `${location.origin}/r/${snap.id}`;
  return (
    <section className={`share card ${compact ? 'compact' : ''}`}>
      <QR url={url} size={compact ? 120 : 168} />
      <div>
        <div className="kicker">Invite the ring</div>
        <p className="mono share-url">{url.replace(/^https?:\/\//, '')}</p>
        <Copy text={url} label="Copy link" />
      </div>
    </section>
  );
}

export function RecipientLinkBox({ snap }: { snap: RingSnapshot }) {
  const keys = getKeys(snap.id);
  if (!snap.you.isHost || !keys.shareToken || snap.isSample) return null;
  // The gift link names no ring: the recipient can't drop the key and land on the market.
  const url = `${location.origin}/g#${keys.shareToken}`;
  return (
    <section className="card recipient-link">
      <div className="kicker">Only for {snap.recipient}</div>
      <p>Send this private link to <b>{snap.recipient}</b>. It opens the 60-second taste check. Nobody else should use it.</p>
      <div className="row">
        <Copy text={url} label={`Copy ${snap.recipient}’s link`} className="btn btn-hot btn-sm" />
        {navigator.share && (
          <button className="btn btn-sm" onClick={() => navigator.share({ title: 'A quick taste check', text: `${snap.recipient}, tap your favourites. 60 seconds. Don't overthink it.`, url })}>
            Share…
          </button>
        )}
      </div>
    </section>
  );
}

export function IdeasPhase({ snap, api }: { snap: RingSnapshot; api: RingApi }) {
  const [text, setText] = useState('');
  const [secs, setSecs] = useState<number>(snap.marketSeconds);
  const [bots, setBots] = useState(true);
  const full = snap.ideaCount >= CONFIG.maxRealIdeas;
  const joined = !!snap.you.playerId;
  return (
    <div className="phase ideas-phase">
      <header className="phase-head rise">
        <div className="kicker">{snap.occasion} · {snap.budget} · step 1 of 3</div>
        <h1 className="display phase-title">The ring for <span className="title-fill">{snap.recipient}</span></h1>
        <p className="muted">Add gift ideas: experiences and kinds of things, not links. Up to {CONFIG.maxRealIdeas}. {snap.recipient} won’t see who wrote what.</p>
      </header>
      <div className="ideas-layout">
        <div>
          <form
            className="add-idea card"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              api.send({ t: 'idea', text });
              setText('');
            }}
          >
            <label className="lbl" htmlFor="idea">Your idea</label>
            <div className="row">
              <input id="idea" className="field" placeholder="e.g. a pottery class on a Saturday" value={text} maxLength={90} onChange={(e) => setText(e.target.value)} disabled={!joined || full} />
              <button className="btn btn-hot" disabled={!joined || full || text.trim().length < 3}>Add</button>
            </div>
            <div className="row between">
              <span className="muted small">{snap.ideaCount}/{CONFIG.maxRealIdeas} ideas · three each</span>
              <button type="button" className="btn btn-sm btn-ghost" disabled={!joined || full} onClick={() => api.send({ t: 'suggest' })}>✦ Ask AI for ideas</button>
            </div>
          </form>
          <ol className="idea-board">
            {snap.ideas.map((i, k) => (
              <li key={i.id} className="board-card rise" style={{ '--c': ideaColor(k) } as React.CSSProperties}>
                <span className="letter display">{i.letter}</span>
                <div>
                  <div className="board-title">{i.title}</div>
                  <div className="muted small">{i.author === 'ai' ? 'Suggested by AI' : `from ${i.author}`}</div>
                </div>
                {(snap.you.isHost || i.author === snap.you.handle) && (
                  <button className="btn btn-icon btn-ghost" aria-label={`Remove ${i.title}`} onClick={() => api.send({ t: 'removeIdea', ideaId: i.id })}>✕</button>
                )}
              </li>
            ))}
            {snap.ideas.length === 0 && <li className="empty muted">No ideas yet. Be the first, or ask the AI for a few.</li>}
          </ol>
        </div>
        <div className="ideas-side">
          <ShareBox snap={snap} />
          <SignCard snap={snap} api={api} />
          {snap.you.isHost && (
            <section className="card host-panel">
              <div className="kicker">Host controls</div>
              <label className="lbl">Market length</label>
              <div className="presets">
                {CONFIG.marketChoices.map((s) => (
                  <button key={s} className={`chip ${secs === s ? 'on' : ''}`} onClick={() => setSecs(s)} data-testid={`len-${s}`}>{span(s)}</button>
                ))}
              </div>
              <p className="small muted">{secs > CONFIG.longRingSeconds
                ? `Long ring: for friends in different places. Everyone trades when they can; the bell rings on schedule even if nobody has the page open.`
                : 'Short ring: for a party in one room or on one call.'}</p>
              <label className="switch">
                <input type="checkbox" checked={bots && secs <= CONFIG.longRingSeconds} disabled={secs > CONFIG.longRingSeconds} onChange={(e) => setBots(e.target.checked)} />
                <span>{secs > CONFIG.longRingSeconds ? 'Bots sit out long rings: they’d be trading in an empty room' : 'Add four labelled bot traders to keep the market lively'}</span>
              </label>
              <button
                className="btn btn-hero wide"
                disabled={snap.ideaCount < CONFIG.minRealIdeas}
                onClick={() => api.send({ t: 'lock', marketSeconds: secs, bots })}
              >
                Lock ideas
              </button>
              <p className="muted small">{snap.ideaCount < CONFIG.minRealIdeas ? `Needs at least ${CONFIG.minRealIdeas} ideas.` : `Next, AI rewrites every card in one voice and mixes in decoys. Then ${snap.recipient} seals the envelope.`}</p>
            </section>
          )}
          <Players snap={snap} />
        </div>
      </div>
    </div>
  );
}

export function Normalising({ snap }: { snap: RingSnapshot }) {
  return (
    <div className="phase center-phase">
      <div className="shuffle-deck" aria-hidden="true">
        {Array.from({ length: 7 }).map((_, i) => <div key={i} className="deck-card" style={{ '--i': i } as React.CSSProperties} />)}
      </div>
      <h1 className="display phase-title">Rewriting the cards…</h1>
      <p className="muted">Every idea, real and decoy, in one voice, so {snap.recipient} can’t tell them apart.</p>
    </div>
  );
}

export function WaitingForSeal({ snap, api }: { snap: RingSnapshot; api: RingApi }) {
  return (
    <div className="phase center-phase">
      <div className="env-wait"><EnvelopeArt size={260} /></div>
      <div className="kicker">Step 2 of 3</div>
      <h1 className="display phase-title">Waiting for {snap.recipient} to seal the envelope</h1>
      <p className="muted">They’re ranking {CONFIG.totalCards} cards, some real and some decoys. The market opens the moment the envelope is sealed.</p>
      <div className="wait-grid">
        <RecipientLinkBox snap={snap} />
        <ShareBox snap={snap} compact />
        <SignCard snap={snap} api={api} />
      </div>
      <Players snap={snap} />
    </div>
  );
}

/** The recipient's 60-second taste check: tap favourite, then next favourite, until ranked. */
export function TasteCheck({ snap, api }: { snap: RingSnapshot; api: RingApi }) {
  const cards = snap.tasteCards ?? [];
  const [started, setStarted] = useState(false);
  const [ranked, setRanked] = useState<TasteCard[]>([]);
  const [sealing, setSealing] = useState(false);
  const [t0, setT0] = useState(0);
  const [, tickNow] = useState(0);
  useEffect(() => {
    if (!started) return;
    const t = setInterval(() => tickNow((x) => x + 1), 250);
    return () => clearInterval(t);
  }, [started]);
  const left = useMemo(() => cards.filter((c) => !ranked.some((r) => r.id === c.id)), [cards, ranked]);
  const secsLeft = Math.max(0, 60 - Math.floor((Date.now() - t0) / 1000));
  useEffect(() => {
    if (left.length === 1 && cards.length) setRanked((r) => [...r, left[0]]);
  }, [left, cards.length]);

  if (!started) {
    return (
      <div className="phase center-phase taste-intro">
        <div className="kicker">Hi {snap.recipient} · this is just for you</div>
        <h1 className="display phase-title">Taste check</h1>
        <p className="big">{cards.length} cards. Tap your favourite. Then your next favourite. Don’t overthink it: about sixty seconds.</p>
        <p className="muted">Some cards came from friends, some are decoys. You won’t know which, and you won’t find out which idea won. That’s the surprise.</p>
        <button className="btn btn-hero" onClick={() => { unlockAudio(); setStarted(true); setT0(Date.now()); }} data-testid="start-taste">Start</button>
      </div>
    );
  }
  const done = ranked.length === cards.length && cards.length > 0;
  return (
    <div className="phase taste">
      <div className="taste-head">
        <div>
          <div className="kicker">Pick #{Math.min(ranked.length + 1, cards.length)} of {cards.length}</div>
          <h1 className="display">{done ? 'All ranked.' : ranked.length === 0 ? 'Your favourite?' : 'And next?'}</h1>
        </div>
        <div className={`taste-timer display ${secsLeft === 0 ? 'zero' : ''}`} aria-label={`${secsLeft} seconds`}>{secsLeft > 0 ? secsLeft : 'Take your time'}</div>
      </div>
      {!done ? (
        <div className="taste-grid">
          {left.map((c) => (
            <button key={c.id} className="taste-card" onClick={() => setRanked((r) => [...r, c])}>
              <span className="kicker">{c.category}</span>
              <b>{c.title}</b>
              <span className="muted small">{c.line}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="seal-box">
          <EnvelopeArt size={240} />
          <button
            className="btn btn-hero"
            disabled={sealing}
            onClick={() => {
              setSealing(true);
              thud();
              api.send({ t: 'seal', ranking: ranked.map((r) => r.id) });
            }}
            data-testid="seal"
          >
            {sealing ? 'Sealing…' : 'Seal the envelope'}
          </button>
          <p className="muted small">Your ranking is fingerprinted with a random salt and the fingerprint is published before anyone trades.</p>
        </div>
      )}
      <ol className="ranked-rail" aria-label="Your ranking so far">
        {ranked.map((r, i) => (
          <li key={r.id}><span className="mono">{i + 1}</span> {r.title}</li>
        ))}
      </ol>
      {ranked.length > 0 && !sealing && (
        <button className="btn btn-sm btn-ghost undo" onClick={() => setRanked((r) => r.slice(0, done ? -2 : -1))}>Undo last</button>
      )}
    </div>
  );
}

/** Live ring recipient: never sees the market or the result. */
export function RecipientWaiting({ snap }: { snap: RingSnapshot }) {
  const before = snap.phase === 'ideas' || snap.phase === 'normalising';
  const after = snap.phase === 'revealed';
  return (
    <div className="phase center-phase">
      <div className="env-wait"><EnvelopeArt size={260} fingerprint={snap.commitment ?? undefined} /></div>
      <div className="kicker">Hi {snap.recipient}</div>
      <h1 className="display phase-title">
        {before ? 'Your friends are still writing ideas' : after ? 'Your ring found your gift' : 'Sealed. Now look away.'}
      </h1>
      <p className="big">
        {before
          ? 'Keep this page open. Your taste check appears here when the cards are ready.'
          : after
            ? 'It’s a surprise, so this is all you get to see. It was chosen from what you told us you’d love.'
            : 'Your friends are trading on what you’ll love. There’s nothing to peek at, promise.'}
      </p>
      {!before && !after && (
        <p className="muted" data-testid="pulse">
          {(() => { const n = snap.players.filter((p) => !p.isBot).length; return `${n} friend${n === 1 ? '' : 's'} in the ring`; })()}{snap.isLong && snap.marketEndsAt ? ` · the envelope opens ${new Date(snap.marketEndsAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}
        </p>
      )}
      {snap.noteCount > 0 && !after && (
        <p className="card-count" data-testid="card-count">
          <b className="display">{snap.noteCount}</b> {snap.noteCount === 1 ? 'friend has' : 'friends have'} signed your card. It opens with the reveal.
        </p>
      )}
      {after && <OpenCard snap={snap} />}
      {snap.commitment && <p className="mono small muted fp">Your envelope’s fingerprint: {snap.commitment}</p>}
    </div>
  );
}
