import { useEffect, useEffectEvent, useState } from 'react';
import QRCode from 'qrcode';
import { useRing } from '../lib/useRing';
import { Link } from '../lib/router';
import { clock, ideaColor, pct, span } from '../lib/format';
import { Countdown } from '../components/bits';
import { EnvelopeArt } from '../components/Art';
import { ReactionLayer } from '../components/Social';
import Loading from '../components/Loading';
import { Chart, Commentary, Players } from './Market';
import Reveal, { BellOverlay } from './Reveal';
import { bell, unlockAudio } from '../lib/sound';
import { PriceView } from '../components/Three';

function BigQR({ url, size }: { url: string; size: number }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#120a1f', light: '#fff4e3' } }).then(setSvg).catch(() => {});
  }, [url]);
  return <div className="qr tv-qr" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label="QR code to join this ring" />;
}

/**
 * The party screen: one laptop on a TV or projector, everyone else on their phones.
 * It connects as a spectator with nobody's tokens, so it never trades and is never the recipient.
 */
export default function Tv({ ringId }: { ringId: string }) {
  const ring = useRing(ringId, { spectate: true });
  const { snap } = ring;
  const [sound, setSound] = useState(false);
  const joinUrl = `${location.origin}/r/${ringId}`;
  const onPhase = useEffectEvent((phase: string) => {
    if (phase === 'closed' && sound) bell(1);
  });
  useEffect(() => {
    if (snap) onPhase(snap.phase);
  }, [snap?.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    document.title = snap ? `Party screen · ${snap.recipient}` : 'Gondola';
  }, [snap?.recipient]); // eslint-disable-line react-hooks/exhaustive-deps

  if (ring.conn === 'gone' && !snap) {
    return (
      <div className="tv tv-center">
        <h1 className="display">This ring floated away.</h1>
        <Link to="/" className="btn btn-hero">Back to the start</Link>
      </div>
    );
  }
  if (!snap) return <Loading />;

  const p = snap.prices;
  const order = snap.ideas.map((_, k) => k).sort((a, b) => (p[b] ?? 0) - (p[a] ?? 0));
  const humans = snap.players.filter((x) => !x.isBot);
  const trades = snap.tape.filter((e) => e.kind === 'trade').length;

  let main: React.ReactNode;
  if (snap.phase === 'revealed' && snap.reveal) {
    main = <div className="tv-reveal"><Reveal snap={snap} serverNow={ring.serverNow} tv /></div>;
  } else if (snap.phase === 'market' || snap.phase === 'closed') {
    main = (
      <div className="tv-market">
        <section className="tv-chart card">
          <div className="row between">
            <div className="kicker">Probability · live</div>
            <span className="mono small muted">{trades} trades on the tape · {humans.length} in the basket</span>
          </div>
          <PriceView snap={snap} tall chart={<Chart snap={snap} tall />} />
        </section>
        <ol className="tv-board">
          {order.map((k, rank) => (
            <li key={snap.ideas[k].id} className={rank === 0 ? 'lead' : ''} style={{ '--c': ideaColor(k) } as React.CSSProperties}>
              <span className="letter display">{snap.ideas[k].letter}</span>
              <span className="tv-title">{snap.ideas[k].title}</span>
              <span className="tv-bar"><i style={{ width: `${Math.max(1, (p[k] ?? 0) * 100)}%` }} /></span>
              <span className="display tnum tv-pct">{pct(p[k] ?? 0)}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  } else {
    const copy =
      snap.phase === 'ideas'
        ? { k: 'Step 1 of 3 · ideas', h: `Scan to add gift ideas for ${snap.recipient}`, b: `${snap.ideaCount} idea${snap.ideaCount === 1 ? '' : 's'} on the board so far. Three each.` }
        : snap.phase === 'normalising'
          ? { k: 'Shuffling', h: 'Rewriting every card in one voice…', b: 'Real ideas and decoys, so nobody can tell them apart.' }
          : { k: 'Step 2 of 3 · the envelope', h: `Waiting for ${snap.recipient} to seal the envelope`, b: 'The market opens the moment it’s sealed. Scan now to be ready.' };
    main = (
      <div className="tv-lobby">
        <BigQR url={joinUrl} size={340} />
        <div>
          <div className="kicker">{copy.k}</div>
          <h1 className="display tv-h">{copy.h}</h1>
          <p className="big">{copy.b}</p>
          <p className="mono tv-url">{joinUrl.replace(/^https?:\/\//, '')}</p>
          {snap.phase === 'ideas' && (
            <ul className="tv-ideas">
              {snap.ideas.map((i, k) => <li key={i.id} style={{ '--c': ideaColor(k) } as React.CSSProperties}><span className="letter display">{i.letter}</span>{i.title}</li>)}
            </ul>
          )}
          {snap.phase === 'sealing' && <div className="tv-env"><EnvelopeArt size={200} /></div>}
        </div>
      </div>
    );
  }

  const showSide = snap.phase === 'market' || snap.phase === 'closed';
  return (
    <div className={`tv phase-${snap.phase}`}>
      <div className="ring-bg" aria-hidden="true" />
      <header className="tv-bar-top">
        <span className="logo"><span className="word">Gondola</span></span>
        <span className="tv-who display">Who knows <span className="title-fill">{snap.recipient}</span> best?</span>
        <span className="row">
          {snap.phase === 'market' && <Countdown endsAt={snap.marketEndsAt} serverNow={ring.serverNow} big />}
          {snap.phase !== 'market' && snap.phase !== 'revealed' && <span className="mono muted">{span(snap.marketSeconds)} market</span>}
          {!sound && (
            <button className="btn btn-sm" onClick={() => { unlockAudio(); setSound(true); }}>Sound on for the bell</button>
          )}
        </span>
      </header>
      <main className={`tv-main ${showSide ? 'with-side' : ''}`}>
        {main}
        {showSide && (
          <aside className="tv-side">
            <div className="tv-join card">
              <BigQR url={joinUrl} size={150} />
              <div>
                <div className="kicker">Climb in</div>
                <p className="mono small">{joinUrl.replace(/^https?:\/\//, '')}</p>
                {snap.marketEndsAt && snap.phase === 'market' && <p className="small muted">{clock(snap.marketEndsAt - ring.serverNow())} left to trade</p>}
              </div>
            </div>
            <Commentary tape={snap.tape} />
            <Players snap={snap} />
          </aside>
        )}
      </main>
      {snap.phase === 'closed' && <BellOverlay snap={snap} />}
      <ReactionLayer reactions={ring.reactions} big />
    </div>
  );
}
