import { useEffect, useState } from 'react';
import { useRing } from '../lib/useRing';
import { setKeys, pref } from '../lib/storage';
import { navigate, Link } from '../lib/router';
import { api } from '../lib/api';
import { getKeys, clearKeys } from '../lib/storage';
import { pts } from '../lib/format';
import Loading from '../components/Loading';
import Curtain from '../components/Curtain';
import { Copy, Countdown, MuteButton, Modal, Toasts } from '../components/bits';
import Market, { Ticker } from './Market';
import { IdeasPhase, Normalising, WaitingForSeal, TasteCheck, RecipientWaiting } from './Phases';
import Reveal, { BellOverlay } from './Reveal';
import { bell, unlockAudio } from '../lib/sound';
import Sky from '../components/Sky';
import { ReactionBar, ReactionLayer } from '../components/Social';
import { HowTo, HowToButton, useHowTo } from '../components/HowTo';

const SUGGESTED = ['Ace', 'Rookie', 'Skipper', 'Wildcard', 'Coach', 'Ringleader', 'Underdog', 'Hotshot'];

function JoinGate({ onJoin, onWatch, recipient }: { onJoin: (h: string) => void; onWatch: () => void; recipient: string }) {
  const [h, setH] = useState(pref.lastHandle || '');
  return (
    <Modal label="Join the ring" className="join">
      <div className="kicker">Climb into the basket</div>
      <h2 className="display">What should the ring call you?</h2>
      <p className="muted small">You get 100 points to trade on what {recipient} will love. Points, never money.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (h.trim()) {
            pref.lastHandle = h.trim();
            unlockAudio();
            onJoin(h.trim());
          }
        }}
      >
        <input className="field" autoFocus placeholder="Your name or nickname" value={h} maxLength={18} onChange={(e) => setH(e.target.value)} aria-label="Your name" data-testid="handle" />
        <div className="presets">
          {SUGGESTED.map((s) => (
            <button type="button" key={s} className="chip" onClick={() => setH(s)}>{s}</button>
          ))}
        </div>
        <div className="row between">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onWatch}>Just watch</button>
          <button className="btn btn-hero" disabled={!h.trim()} data-testid="join">Climb in</button>
        </div>
      </form>
    </Modal>
  );
}

export default function RingPage({ ringId, giftToken }: { ringId: string; giftToken?: string }) {
  // The recipient's key: from a gift link (/g#key), or an older ?k= link, which is stripped from the address bar.
  const [ready] = useState(() => {
    if (giftToken) {
      setKeys(ringId, { recipientToken: giftToken });
      return true;
    }
    // A host link (#host=<hostKey>~<playerKey>) moves hosting to another device. The keys stay in the fragment.
    const hm = location.hash.match(/^#host=([A-Za-z0-9_-]{16,128})~([A-Za-z0-9_-]{16,128})$/);
    if (hm) {
      setKeys(ringId, { hostToken: hm[1], playerToken: hm[2] });
      history.replaceState(null, '', `/r/${ringId}`);
    }
    // Older recipient links carried the ring's name and their key in ?k=. Still honoured.
    const k = new URLSearchParams(location.search).get('k');
    if (k) {
      setKeys(ringId, { recipientToken: k });
      history.replaceState(null, '', `/r/${ringId}`);
    }
    return true;
  });
  const ring = useRing(ringId, { gift: !!giftToken });
  const { snap, conn } = ring;
  const [curtainOpen, setCurtainOpen] = useState(false);
  const [watching, setWatching] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    ring.setCurtainOn(curtainOpen);
  }, [curtainOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.title = snap ? `Gondola · ${snap.recipient}${snap.id ? ` · ${snap.id}` : ''}` : 'Gondola';
  }, [snap?.recipient, snap?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // First visit to a live ring: a friend gets the guest card, the recipient gets theirs. Sample rings were
  // explained on the landing page.
  const howKind = snap?.you.isRecipient && !snap.isSample ? 'recipient' : 'guest';
  const [howOpen, setHowOpen] = useHowTo(howKind, !!snap && !snap.isSample && !snap.you.isHost);

  if (!ready) return null;
  if (conn === 'gone' && !snap) {
    return (
      <div className="gone">
        <div className="gone-sky"><Sky mood="dusk" intensity={0.4} /></div>
        <div className="gone-copy">
          <h1 className="display title-fill">This ring floated away.</h1>
          <p className="big">It may have been deleted by its host, or retired after the reveal.</p>
          <div className="row center"><Link to="/" className="btn btn-hero">Back to the start</Link></div>
        </div>
        <Toasts toasts={ring.toasts} />
      </div>
    );
  }
  if (!snap) return <Loading />;

  const isLiveRecipient = snap.you.isRecipient && !snap.isSample;
  const needsJoin = !snap.you.playerId && !snap.you.isRecipient && !watching && (snap.phase === 'ideas' || snap.phase === 'market' || snap.phase === 'sealing');

  let body: React.ReactNode;
  if (isLiveRecipient) {
    body = snap.phase === 'sealing' ? <TasteCheck snap={snap} api={ring} /> : <RecipientWaiting snap={snap} />;
  } else if (snap.phase === 'ideas') body = <IdeasPhase snap={snap} api={ring} />;
  else if (snap.phase === 'normalising') body = <Normalising snap={snap} />;
  else if (snap.phase === 'sealing') body = snap.you.isRecipient ? <TasteCheck snap={snap} api={ring} /> : <WaitingForSeal snap={snap} api={ring} />;
  else if (snap.phase === 'revealed' && snap.reveal) body = <Reveal snap={snap} serverNow={ring.serverNow} />;
  else body = <Market snap={snap} api={ring} />;

  const showMarketChrome = !isLiveRecipient && (snap.phase === 'market' || snap.phase === 'closed');

  return (
    <div className={`ring phase-${snap.phase}`}>
      <div className="ring-bg" aria-hidden="true" />
      <header className="ring-bar">
        <Link to="/" className="logo" aria-label="Gondola home"><span className="word">Gondola</span></Link>
        {snap.id && <div className="ring-id mono" title="This ring's generated name">{snap.id}</div>}
        <div className="ring-bar-right">
          {conn !== 'open' && <span className="conn mono" role="status">{conn === 'reconnecting' ? 'Reconnecting…' : 'Connecting…'}</span>}
          {ring.pendingCount > 0 && <span className="conn mono">sending {ring.pendingCount}…</span>}
          {showMarketChrome && snap.phase === 'market' && <Countdown endsAt={snap.marketEndsAt} serverNow={ring.serverNow} big />}
          {snap.you.playerId && !isLiveRecipient && snap.phase !== 'ideas' && (
            <span className="points" aria-label={`${pts(snap.you.points)} points to spend`}>
              <b className="display tnum">{pts(snap.you.points)}</b> <span className="mono">pts</span>
            </span>
          )}
          {showMarketChrome && snap.phase === 'market' && snap.you.isHost && (
            <button className="btn btn-sm btn-hot bell-btn" onClick={() => { unlockAudio(); bell(0.4); ring.send({ t: 'bell' }); }} data-testid="ring-bell">
              🔔 Ring the bell
            </button>
          )}
          {!isLiveRecipient && (
            <a className="btn btn-sm btn-ghost tv-link" href={`/r/${snap.id}/tv`} target="_blank" rel="noopener" title="Open a big-screen view for a TV or projector">
              Party screen
            </a>
          )}
          <HowToButton onClick={() => setHowOpen(true)} />
          <button className={`btn btn-sm ${curtainOpen ? 'on' : ''}`} aria-pressed={curtainOpen} onClick={() => setCurtainOpen((x) => !x)} data-testid="curtain">
            Behind the curtain
          </button>
          <MuteButton />
        </div>
      </header>

      <main className="ring-body">{body}</main>

      {showMarketChrome && <Ticker snap={snap} />}
      {snap.phase === 'closed' && !isLiveRecipient && <BellOverlay snap={snap} />}
      {curtainOpen && (
        <Curtain stats={ring.curtain} snap={snap} onClose={() => setCurtainOpen(false)} latency={ring.latency} firstConnectMs={ring.firstConnectMs} />
      )}
      <HowTo kind={howKind} name={snap.recipient} open={howOpen} onClose={() => setHowOpen(false)} />
      {needsJoin && !howOpen && <JoinGate recipient={snap.recipient} onJoin={(h) => ring.send({ t: 'join', handle: h })} onWatch={() => setWatching(true)} />}

      {snap.you.isHost && !snap.isSample && (
        <div className="host-foot">
          {getKeys(snap.id).hostToken && getKeys(snap.id).playerToken && (
            <Copy
              text={`${location.origin}/r/${snap.id}#host=${getKeys(snap.id).hostToken}~${getKeys(snap.id).playerToken}`}
              label="Copy my host link"
              className="btn btn-sm btn-ghost"
            />
          )}
          <button className="btn btn-sm btn-ghost" onClick={() => setConfirmDelete(true)}>Delete this ring</button>
        </div>
      )}
      {confirmDelete && (
        <Modal label="Delete ring" onClose={() => setConfirmDelete(false)}>
          <h2 className="display">Delete this ring?</h2>
          <p>This removes the ring, its ideas, the sealed envelope, every trade and the result from Gondola’s database. It can’t be undone.</p>
          <div className="row between">
            <button className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>Keep it</button>
            <button
              className="btn btn-hot"
              onClick={async () => {
                try {
                  await api(`/api/rings/${snap.id}`, undefined, 'DELETE', { authorization: `Bearer ${getKeys(snap.id).hostToken}` });
                  clearKeys(snap.id);
                  navigate('/');
                } catch (e) {
                  ring.toast('error', (e as Error).message);
                }
              }}
            >
              Delete forever
            </button>
          </div>
        </Modal>
      )}
      <ReactionLayer reactions={ring.reactions} />
      {!needsJoin && <ReactionBar api={ring} />}
      <Toasts toasts={ring.toasts} />
    </div>
  );
}
