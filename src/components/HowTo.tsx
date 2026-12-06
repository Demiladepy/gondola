import { useEffect, useRef, useState } from 'react';

/**
 * How to play: the first thing a new visitor sees, floating over the page. Short on purpose: four lines,
 * one button. Shown once per kind of visitor (remembered in this browser), and reopenable from the "?" button.
 */
export type HowToKind = 'visitor' | 'guest' | 'recipient';

const KEY = (k: HowToKind) => `gondola:howto:${k}`;

export function seenHowTo(kind: HowToKind) {
  try {
    return localStorage.getItem(KEY(kind)) === '1';
  } catch {
    return true;
  }
}

function markSeen(kind: HowToKind) {
  try {
    localStorage.setItem(KEY(kind), '1');
  } catch {
    /* private mode: it just shows again next time */
  }
}

interface Step {
  icon: string;
  text: React.ReactNode;
}

function steps(kind: HowToKind, name: string): { kicker: string; title: React.ReactNode; steps: Step[]; foot: string } {
  if (kind === 'recipient') {
    return {
      kicker: 'This one is for you',
      title: <>Hi {name}. <span className="title-fill">One minute.</span></>,
      steps: [
        { icon: '👆', text: <>Tap the ideas in the order <b>you’d love them</b>. Some are decoys.</> },
        { icon: '🔒', text: <>Your order gets <b>sealed</b>. Your friends never see it.</> },
        { icon: '🎈', text: <>They guess what you picked. The winner becomes <b>your gift</b>, and it stays a surprise.</> },
      ],
      foot: 'No signup. You won’t see the guesses or the gift.',
    };
  }
  const who = kind === 'guest' ? name : 'someone';
  return {
    kicker: kind === 'guest' ? `You’re in ${name}’s ring` : 'How to play · 20 seconds',
    title: <>Who knows <span className="title-fill">{kind === 'guest' ? name : 'them'}</span> best?</>,
    steps: [
      { icon: '💡', text: <>Friends add <b>gift ideas</b> for {who}.</> },
      { icon: '✉️', text: <>{kind === 'guest' ? name : 'They'} secretly <b>rank</b> them. The ranking is sealed.</> },
      { icon: '📈', text: <>Spend <b>100 points</b> on the idea you think is their #1. Prices are the ring’s odds.</> },
      { icon: '🔔', text: <>The <b>bell</b> opens the envelope. Their top real idea is <b>the gift</b>.</> },
    ],
    foot: kind === 'guest' ? `Points, never money. Don’t tell ${name}!` : 'Points, never money. Bots are labelled.',
  };
}

export function HowTo({ kind, name = '', open, onClose, cta }: { kind: HowToKind; name?: string; open: boolean; onClose: () => void; cta?: { label: string; onClick: () => void } }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    btn.current?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close();
      if (e.key !== 'Tab') return;
      // Keep focus inside the card while it's open.
      const items = [...document.querySelectorAll<HTMLElement>('[data-testid=howto] button')];
      if (!items.length) return;
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i === items.length - 1 ? 0 : i + 1);
      e.preventDefault();
      items[next].focus();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const close = () => {
    markSeen(kind);
    onClose();
  };
  const c = steps(kind, name);
  return (
    <div className="howto-back" onClick={close} role="presentation">
      <div className="howto card" role="dialog" aria-modal="true" aria-labelledby="howto-title" onClick={(e) => e.stopPropagation()} data-testid="howto">
        <div className="kicker">{c.kicker}</div>
        <h2 id="howto-title" className="display howto-title">{c.title}</h2>
        <ol className="howto-steps">
          {c.steps.map((s, i) => (
            <li key={i} style={{ '--i': i } as React.CSSProperties}>
              <span className="howto-icon" aria-hidden="true">{s.icon}</span>
              <span>{s.text}</span>
            </li>
          ))}
        </ol>
        <div className="row between wrap howto-actions">
          <span className="small muted">{c.foot}</span>
          <div className="row">
            {cta && (
              <button className="btn btn-sm btn-ghost" onClick={close} data-testid="howto-close">Got it</button>
            )}
            <button
              ref={btn}
              className="btn btn-hero"
              onClick={() => {
                close();
                cta?.onClick();
              }}
              data-testid={cta ? 'howto-cta' : 'howto-close'}
            >
              {cta?.label ?? (kind === 'recipient' ? 'Let’s go' : 'Got it')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Shows the card on a first visit; returns [open, setOpen] so a "?" button can reopen it. */
export function useHowTo(kind: HowToKind, enabled = true) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (enabled && !seenHowTo(kind)) setOpen(true);
  }, [kind, enabled]);
  return [open, setOpen] as const;
}

export function HowToButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="btn btn-sm howto-btn" onClick={onClick} aria-label="How to play" title="How to play" data-testid="howto-open">
      ?
    </button>
  );
}
