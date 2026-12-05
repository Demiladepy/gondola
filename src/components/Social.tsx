import { useEffect, useRef, useState } from 'react';
import type { RingSnapshot } from '../../shared/protocol';
import { CONFIG } from '../../shared/config';
import type { Reaction, RingApi } from '../lib/useRing';

/** Floating reactions: every screen in the ring sees them, pushed over the same WebSocket as trades. */
export function ReactionLayer({ reactions, big = false }: { reactions: Reaction[]; big?: boolean }) {
  return (
    <div className={`react-layer ${big ? 'big' : ''}`} aria-hidden="true">
      {reactions.map((r) => {
        // Spread them across the screen, stable per reaction.
        const x = 8 + ((r.id * 9973) % 1) * 84;
        return (
          <span key={r.id} className={`react-float ${r.recipient ? 'from-recipient' : ''}`} style={{ left: `${x}%` }}>
            <span className="react-emoji">{r.emoji}</span>
            <span className="react-from">{r.recipient ? `${r.from} ✦` : r.from}</span>
          </span>
        );
      })}
    </div>
  );
}

export function ReactionBar({ api }: { api: RingApi }) {
  // On phones the row folds into one button so it never sits on top of the ideas.
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepOpen = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), 4000);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <div className={`react-bar ${open ? 'open' : ''}`} role="group" aria-label="Send a reaction to everyone in the ring">
      <button
        className="react-btn react-toggle"
        aria-expanded={open}
        aria-label={open ? 'Hide reactions' : 'Show reactions'}
        onClick={() => { setOpen((o) => !o); keepOpen(); }}
      >
        {open ? '✕' : '🎉'}
      </button>
      {CONFIG.reactions.map((e) => (
        <button key={e} className="react-btn react-emoji-btn" onClick={() => { api.react(e); keepOpen(); }} aria-label={`React ${e}`}>
          {e}
        </button>
      ))}
    </div>
  );
}

/** Sign the card: each friend leaves one line for the recipient, delivered with the reveal. */
export function SignCard({ snap, api }: { snap: RingSnapshot; api: RingApi }) {
  const [text, setText] = useState(snap.yourNote ?? '');
  const [editing, setEditing] = useState(!snap.yourNote);
  const joined = !!snap.you.playerId;
  const open = snap.phase !== 'revealed';
  const others = snap.notes.filter((n) => n.handle !== snap.you.handle);
  return (
    <section className="card sign-card" aria-label={`The card for ${snap.recipient}`}>
      <div className="sign-head">
        <div className="kicker">The card for {snap.recipient}</div>
        <span className="mono small muted">{snap.noteCount} signed</span>
      </div>
      {joined && open && (editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim().length < 2) return;
            api.send({ t: 'note', text });
            setEditing(false);
          }}
        >
          <textarea
            className="field note-field"
            rows={2}
            maxLength={CONFIG.noteMax}
            placeholder={`A line for ${snap.recipient}. They read it after the reveal.`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={`Your line for ${snap.recipient}`}
            data-testid="note"
          />
          <div className="row between">
            <span className="mono small muted">{text.trim().length}/{CONFIG.noteMax}</span>
            <button className="btn btn-sm btn-hot" disabled={text.trim().length < 2} data-testid="sign">{snap.yourNote ? 'Update' : 'Sign the card'}</button>
          </div>
        </form>
      ) : (
        <div className="note-mine">
          <p className="note-text">“{snap.yourNote ?? text}”</p>
          <button className="btn btn-sm btn-ghost" onClick={() => setEditing(true)}>Edit</button>
        </div>
      ))}
      {others.length > 0 && (
        <ul className="note-list">
          {others.slice(-4).map((n) => (
            <li key={n.handle + n.at}><b>{n.handle}</b> <span className="muted">{n.text}</span></li>
          ))}
        </ul>
      )}
      {!joined && <p className="small muted">Join the ring to sign.</p>}
      <p className="small muted">{snap.recipient} sees how many friends signed while they wait, and reads every line once the envelope opens.</p>
    </section>
  );
}

/** The card, opened: shown to the recipient after the reveal, and to everyone on the result screen. */
export function OpenCard({ snap }: { snap: RingSnapshot }) {
  if (!snap.notes.length) return null;
  return (
    <section className="open-card rise" aria-label={`Signed card for ${snap.recipient}`}>
      <div className="kicker">Signed by the ring</div>
      <h2 className="display open-card-title">For {snap.recipient}</h2>
      <ul>
        {snap.notes.map((n) => (
          <li key={n.handle + n.at}>
            <p>{n.text}</p>
            <span className="mono small">— {n.handle}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
