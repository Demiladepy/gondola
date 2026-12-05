import { useEffect, useMemo, useState } from 'react';
import type { RingSnapshot } from '../../shared/protocol';
import { verify, sealPreimage, verifyCommand, type SealInput } from '../../shared/seal';
import { BellArt, EnvelopeArt } from '../components/Art';
import { bell, chime, whoosh } from '../lib/sound';
import { ideaColor, pct, pts, short } from '../lib/format';
import { Copy, Modal } from '../components/bits';
import { Link } from '../lib/router';
import { startSample } from '../lib/api';
import { GiftPlan, Replay } from './After';
import { OpenCard } from '../components/Social';

/** The bell: the market freezes, a three-second hush. */
export function BellOverlay({ snap }: { snap: RingSnapshot }) {
  const [n, setN] = useState(3);
  useEffect(() => {
    bell(1);
    const t = setInterval(() => setN((x) => Math.max(0, x - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  const p = snap.prices;
  const li = p.indexOf(Math.max(...p));
  return (
    <div className="bell-overlay" role="alert" aria-live="assertive">
      <div className="bell-flash" />
      <BellArt size={190} swinging />
      <h1 className="display bell-title">The bell!</h1>
      <p className="kicker">Market closed · trading frozen</p>
      {snap.ideas[li] && (
        <p className="big">The ring’s favourite: <b style={{ color: ideaColor(li) }}>{snap.ideas[li].letter} · {snap.ideas[li].title}</b> at {pct(p[li])}</p>
      )}
      <div className="hush display tnum" aria-label="Opening the envelope">{n > 0 ? n : '…'}</div>
    </div>
  );
}

export function VerifyPanel({ snap, ringId, onClose }: { snap: RingSnapshot; ringId: string; onClose: () => void }) {
  const r = snap.reveal!;
  const input: SealInput = { ringId, ranking: r.ranking, salt: r.salt };
  const [tamper, setTamper] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const used: SealInput = tamper ? { ...input, salt: (r.salt[0] === 'a' ? 'b' : 'a') + r.salt.slice(1) } : input;
  useEffect(() => {
    setResult(null);
    void verify(used, r.commitment).then(setResult);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tamper]);
  return (
    <Modal label="Verify it yourself" onClose={onClose} className="verify">
      <div className="kicker">Verify it yourself</div>
      <h2 className="display">Same envelope, every byte.</h2>
      <p className="small muted">commitment = SHA-256( canonicalJSON({'{'} ringId, ranking, salt {'}'}) ). Published to the tape before trading opened; recomputed here, in your browser, with WebCrypto.</p>
      <label className="lbl">Commitment (from before the market opened)</label>
      <code className="hash">{r.commitment}</code>
      <label className="lbl">Salt (32 random bytes, revealed at the bell){tamper && ' · TAMPERED'}</label>
      <code className={`hash ${tamper ? 'bad' : ''}`}>{used.salt}</code>
      <label className="lbl">Exact text that was hashed</label>
      <pre className="preimage">{sealPreimage(used)}</pre>
      <div className={`verdict ${result === true ? 'ok' : result === false ? 'bad' : ''}`} role="status">
        {result == null ? 'Computing…' : result ? '✓ Verified: matches the commitment' : '✗ Mismatch: this is not what was sealed'}
      </div>
      <label className="lbl">Recompute anywhere (macOS / Linux)</label>
      <div className="row">
        <code className="cmd">{verifyCommand(input)}</code>
        <Copy text={verifyCommand(input)} />
      </div>
      <div className="row between">
        <label className="switch">
          <input type="checkbox" checked={tamper} onChange={(e) => setTamper(e.target.checked)} />
          <span>Tamper test: change one character of the salt</span>
        </label>
        <button className="btn btn-sm" onClick={onClose}>Done</button>
      </div>
      <p className="honest-note">
        <b>The honest limit:</b> this proves {snap.recipient}’s answer wasn’t changed after the market opened. Gondola’s server still holds the answer while it’s sealed.
      </p>
    </Modal>
  );
}

function shareCard(snap: RingSnapshot, verified: boolean): Promise<Blob | null> {
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 630;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 630);
  ['#140832', '#3c1361', '#8e1f72', '#e23a6a', '#ff7a45', '#ffc562'].forEach((col, i) => grd.addColorStop(i / 5, col));
  g.fillStyle = grd;
  g.fillRect(0, 0, 1200, 630);
  g.fillStyle = 'rgba(10,5,18,0.55)';
  g.fillRect(0, 380, 1200, 250);
  g.fillStyle = '#ffd36e';
  g.beginPath();
  g.arc(960, 330, 120, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff4e3';
  g.font = '400 64px Anton, Impact, sans-serif';
  g.fillText('GONDOLA', 60, 110);
  g.font = '400 140px Anton, Impact, sans-serif';
  g.fillText('GIFT FOUND.', 60, 290);
  g.font = '600 34px Geist, sans-serif';
  const trades = snap.tape.filter((e) => e.kind === 'trade').length;
  const humans = snap.players.filter((p) => !p.isBot).length;
  g.fillText(`The ring for ${snap.recipient} found the gift.`, 60, 450);
  g.font = '400 26px Geist Mono, monospace';
  g.fillStyle = 'rgba(255,244,227,0.8)';
  g.fillText(`${humans} friend${humans === 1 ? '' : 's'} · ${snap.reveal?.totalPlayers ?? 0} traders · envelope ${verified ? 'verified ✓' : 'opened'}`, 60, 500);
  g.fillText(`fingerprint ${short(snap.commitment ?? '', 10)}`, 60, 545);
  void trades;
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

/** The envelope opens, cards fall into the recipient's order, the fingerprint is checked, the gift is found. */
export default function Reveal({ snap, serverNow, tv = false }: { snap: RingSnapshot; serverNow: () => number; tv?: boolean }) {
  const [replay, setReplay] = useState(false);
  const r = snap.reveal!;
  const fresh = useMemo(() => !snap.closedAt || serverNow() - snap.closedAt < 25_000, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [stage, setStage] = useState(fresh ? 0 : 5);
  const [verified, setVerified] = useState<boolean | null>(null);
  const [showVerify, setShowVerify] = useState(false);
  const realIdx = new Map(snap.ideas.map((i, k) => [i.id, k]));
  const winner = snap.ideas.find((i) => i.id === r.winningIdeaId);
  const wk = winner ? realIdx.get(winner.id)! : 0;

  useEffect(() => {
    void verify({ ringId: snap.id, ranking: r.ranking, salt: r.salt }, r.commitment).then(setVerified);
  }, [snap.id, r]);
  useEffect(() => {
    if (!fresh) return;
    whoosh();
    const ts = [1200, 2600, 4600, 6000, 7600].map((ms, i) => setTimeout(() => setStage(i + 1), ms));
    return () => ts.forEach(clearTimeout);
  }, [fresh]);
  useEffect(() => {
    if (stage === 3 && verified) chime();
  }, [stage, verified]);

  const yourRank = snap.yourRank;
  return (
    <div className={`reveal stage-${stage}`}>
      {stage < 5 && <button className="btn btn-sm btn-ghost skip" onClick={() => setStage(5)}>Skip</button>}
      <div className="reveal-env" aria-hidden={stage >= 2}>
        <EnvelopeArt size={300} open={stage >= 1} fingerprint={r.commitment} />
      </div>

      {stage >= 2 && (
        <section className="ranking" aria-label={`${snap.recipient}'s sealed ranking`}>
          <div className="kicker">{snap.recipient}’s sealed ranking</div>
          <ol>
            {r.ranking.map((c, i) => {
              const k = realIdx.get(c.id);
              const isWin = c.id === r.winningIdeaId;
              return (
                <li key={c.id} className={`rank-card ${c.real ? 'real' : 'decoy'} ${isWin ? 'win' : ''}`} style={{ '--i': i, '--c': k != null ? ideaColor(k) : '#777' } as React.CSSProperties}>
                  <span className="rank-n display">{i + 1}</span>
                  <span className="rank-title">{c.title}</span>
                  {c.real ? <span className="pill" style={{ background: ideaColor(k ?? 0) }}>{snap.ideas[k ?? 0]?.letter}</span> : <span className="decoy-tag mono">decoy</span>}
                  {isWin && <span className="win-tag mono">the gift</span>}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {stage >= 3 && (
        <div className={`stamp ${verified ? 'ok' : verified === false ? 'bad' : ''}`} role="status">
          <span className="display">{verified == null ? 'Checking…' : verified ? 'Verified ✓' : 'Mismatch ✗'}</span>
          <span className="mono">{short(r.commitment, 8)}</span>
        </div>
      )}

      {stage >= 4 && winner && (
        <section className="gift-found" style={{ '--c': ideaColor(wk) } as React.CSSProperties}>
          <div className="gf-banner display">Gift found</div>
          <h1 className="display gf-title">{winner.title}</h1>
          <p className="big">{winner.line}</p>
          <p className="muted">The ring had it at <b>{pct(r.pricesAtBell[wk] ?? 0)}</b> when the bell rang.</p>
        </section>
      )}

      {stage >= 5 && (
        <section className="scores rise">
          <h2 className="display">Who knows <span className="title-fill">{snap.recipient}</span> best?</h2>
          <ol className="podium">
            {r.top.slice(0, 3).map((row) => (
              <li key={row.playerId} className={`pod pod-${row.rank}`}>
                <span className="pod-rank display">#{row.rank}</span>
                <span className="pod-name">{row.handle}{row.isBot && <span className="bot-tag">bot</span>}</span>
                <span className="mono pod-score">{pts(row.score)} pts</span>
              </li>
            ))}
          </ol>
          {yourRank && (
            <p className="your-rank">
              Just for you: you placed <b>#{yourRank.rank}</b> of {yourRank.of} with {pts(yourRank.score)} points.
            </p>
          )}
          <p className="muted">Everyone helped choose the gift. Only the top three are public.</p>
          {!tv && <GiftPlan snap={snap} />}
          <OpenCard snap={snap} />
          {!tv && <div className="row center wrap">
            <button className="btn" onClick={() => setShowVerify(true)} data-testid="verify-open">Verify it yourself</button>
            <button className="btn" onClick={() => setReplay(true)} data-testid="replay-open">Replay the market</button>
            <button
              className="btn"
              onClick={async () => {
                const blob = await shareCard(snap, !!verified);
                if (!blob) return;
                const file = new File([blob], `gondola-${snap.id}.png`, { type: 'image/png' });
                if (navigator.canShare?.({ files: [file] })) {
                  await navigator.share({ files: [file], title: 'Gift found', text: `The ring for ${snap.recipient} found the gift on Gondola.` }).catch(() => {});
                } else {
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(blob);
                  a.download = file.name;
                  a.click();
                }
              }}
            >
              Share card
            </button>
            {snap.isSample ? (
              <>
                <button className="btn btn-hot" onClick={() => startSample('trade')}>Play another sample</button>
                <Link to="/new" className="btn btn-hero">Start your own ring</Link>
              </>
            ) : (
              <Link to="/new" className="btn btn-hero">Start another ring</Link>
            )}
          </div>}
          <p className="small muted">The share card shows the ring and the fingerprint, never the gift, so it stays a surprise.</p>
        </section>
      )}
      {showVerify && <VerifyPanel snap={snap} ringId={snap.id} onClose={() => setShowVerify(false)} />}
      {replay && <Replay snap={snap} onClose={() => setReplay(false)} />}
    </div>
  );
}
