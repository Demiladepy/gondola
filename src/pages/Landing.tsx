import { useEffect, useRef, useState } from 'react';
import Sky from '../components/Sky';
import Balloon from '../components/Balloon';
import { BellArt, EnvelopeArt, RingArt, PersonaScene } from '../components/Art';
import { PERSONAS } from '../../shared/content';
import { Link } from '../lib/router';
import { startSample } from '../lib/api';
import { unlockAudio } from '../lib/sound';
import Footer from '../components/Footer';
import { HowTo, useHowTo } from '../components/HowTo';

function useReveal() {
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('in')),
      { threshold: 0.18 },
    );
    document.querySelectorAll('.reveal-on-scroll').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

function Tilt({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className={`tilt ${className ?? ''}`}
      onPointerMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        ref.current!.style.setProperty('--rx', `${-y * 8}deg`);
        ref.current!.style.setProperty('--ry', `${x * 10}deg`);
        ref.current!.style.setProperty('--gx', `${(x + 0.5) * 100}%`);
        ref.current!.style.setProperty('--gy', `${(y + 0.5) * 100}%`);
      }}
      onPointerLeave={() => {
        ref.current!.style.setProperty('--rx', '0deg');
        ref.current!.style.setProperty('--ry', '0deg');
      }}
    >
      {children}
    </div>
  );
}

export default function Landing() {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [health, setHealth] = useState<{ rings: number; sockets: number } | null>(null);
  const [scrollY, setScrollY] = useState(0);
  const [howOpen, setHowOpen] = useHowTo('visitor');
  useReveal();

  useEffect(() => {
    // Also wakes the server, so a sample ring is warm by the time someone clicks.
    fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => {});
    const on = () => setScrollY(window.scrollY);
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  async function go(mode: 'trade' | 'recipient', persona?: string) {
    unlockAudio();
    setBusy(mode + (persona ?? ''));
    setErr(null);
    try {
      await startSample(mode, persona);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  }

  const heroShift = Math.min(scrollY, 900);

  return (
    <main className="landing">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-sky" style={{ transform: `translateY(${heroShift * 0.25}px)` }}>
          <Sky />
        </div>
        <div className="hero-balloon" style={{ transform: `translateY(${-heroShift * 0.45}px)` }}>
          <Balloon size={380} people={6} className="bob" />
        </div>
        <div className="hero-copy">
          <div className="kicker rise">A taste market for gifts</div>
          <h1 id="hero-title" className="display title-fill hero-title rise d1">Gondola</h1>
          <div className="display hero-tag rise d2">Everyone in the basket.</div>
          <ol className="hero-steps rise d3" aria-label="How it works">
            <li><b>1</b><span>Friends add gift ideas</span></li>
            <li><b>2</b><span>You secretly rank them</span></li>
            <li><b>3</b><span>They trade points on your #1</span></li>
            <li><b>4</b><span>The bell opens the envelope: <em>that’s the gift</em></span></li>
          </ol>
          <div className="hero-ctas rise d4">
            <button className="btn btn-hero" onClick={() => go('trade')} disabled={!!busy} data-testid="try-sample">
              {busy === 'trade' ? 'Inflating…' : 'Try a sample ring'}
            </button>
            <button className="btn" onClick={() => go('recipient')} disabled={!!busy}>
              {busy === 'recipient' ? 'Inflating…' : 'Be the recipient'}
            </button>
          </div>
          <div className="hero-sub rise d5">
            <span className="mono">No signup · live in seconds · labelled bots keep it busy</span>
            <button type="button" className="hero-link link-btn" onClick={() => setHowOpen(true)} data-testid="howto-open">How to play</button>
            <Link to="/new" className="hero-link">Start a ring for someone →</Link>
          </div>
          {err && <p className="err" role="alert">{err}</p>}
        </div>
        <div className="hero-status mono fade d6" aria-live="polite">
          <span className={`dot ${health ? 'on' : ''}`} />
          {health ? `Server awake · ${health.rings} ring${health.rings === 1 ? '' : 's'} in the air · ${health.sockets} open socket${health.sockets === 1 ? '' : 's'}` : 'Waking the server…'}
        </div>
        <div className="scroll-cue mono" aria-hidden="true">Scroll</div>
      </section>

      <HowTo kind="visitor" open={howOpen} onClose={() => setHowOpen(false)} cta={{ label: 'Try a sample ring', onClick: () => go('trade') }} />

      <section className="marquee" aria-hidden="true">
        <div className="marquee-track display">
          {Array.from({ length: 2 }).map((_, k) => (
            <span key={k}>
              Who knows Caleb best? <i>✦</i> The right gift is the prize everyone wins <i>✦</i> Prices are probabilities <i>✦</i> Points, never money <i>✦</i>
            </span>
          ))}
        </div>
      </section>

      <section className="how" id="how" aria-labelledby="how-title">
        <div className="section-head reveal-on-scroll">
          <div className="kicker">How it plays</div>
          <h2 id="how-title" className="display section-title">Three acts. <span className="title-fill">One gift.</span></h2>
        </div>
        <div className="postcards">
          <Tilt className="postcard pc-1 reveal-on-scroll">
            <div className="pc-num display">01</div>
            <div className="pc-art"><RingArt size={190} /></div>
            <h3 className="display">The ring</h3>
            <p>Start a ring for someone you love. Friends add ideas, AI suggests a few, and every card is rewritten in one voice with decoys shuffled in.</p>
          </Tilt>
          <Tilt className="postcard pc-2 reveal-on-scroll">
            <div className="pc-num display">02</div>
            <div className="pc-art"><EnvelopeArt size={220} fingerprint="9f3ac2e18b07d4f6a1c3" /></div>
            <h3 className="display">The envelope</h3>
            <p>The recipient ranks the cards in a sixty-second taste check, never knowing which are real. Their answer is sealed with a salted fingerprint before anyone trades.</p>
          </Tilt>
          <Tilt className="postcard pc-3 reveal-on-scroll">
            <div className="pc-num display">03</div>
            <div className="pc-art"><BellArt size={150} /></div>
            <h3 className="display">The bell</h3>
            <p>A live market. Prices are probabilities. The bell rings, the envelope opens, every browser checks the fingerprint, and the winning idea becomes the gift.</p>
          </Tilt>
        </div>
      </section>

      <section className="cast" aria-labelledby="cast-title">
        <div className="section-head reveal-on-scroll">
          <div className="kicker">Sample rings · all fictional</div>
          <h2 id="cast-title" className="display section-title">Who do you <span className="title-fill">know best?</span></h2>
          <p className="muted section-lede">Each sample recipient has a sealed answer and a few clues. Read the clues, trade on your hunch, ring the bell.</p>
        </div>
        <div className="cast-grid">
          {PERSONAS.map((p, i) => (
            <article key={p.key} className={`cast-card cc-${i} reveal-on-scroll`}>
              <div className="cast-scene"><PersonaScene k={p.key} size={300} /></div>
              <div className="cast-body">
                <div className="kicker">{p.occasion}</div>
                <h3 className="display cast-name">{p.name}</h3>
                <p className="cast-tag">{p.tagline}</p>
                <ul className="cast-clues">
                  {p.bio.slice(1, 3).map((b) => <li key={b}>{b}</li>)}
                </ul>
                <button className="btn btn-hot" onClick={() => go('trade', p.key)} disabled={!!busy} aria-label={`Play ${p.name}'s sample ring`}>
                  {busy === 'trade' + p.key ? 'Inflating…' : `Play ${p.name}’s ring`}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="server party" aria-labelledby="party-title">
        <div className="section-head reveal-on-scroll">
          <div className="kicker">For the real occasion</div>
          <h2 id="party-title" className="display section-title">One room, <span className="title-fill">or five time zones.</span></h2>
          <p className="muted section-lede">A ring runs for three minutes at a party, or for a whole day when friends are scattered.</p>
        </div>
        <div className="tiles">
          {[
            ['The party screen', 'Put a ring on the TV. A big live board, the commentary and a QR code to climb in; everyone trades from their phone.'],
            ['Long rings', 'One hour or one day. Friends trade when they can, add the bell to their calendar, and the bell rings on time even if nobody has the page open.'],
            ['Sign the card', 'Each friend leaves a line. The recipient sees the card fill up while they wait, and reads it when the envelope opens.'],
            ['The plan', 'After the reveal: the gift, a plan B from the recipient’s own ranking, who called it, and a replay of the whole market.'],
          ].map(([t, d], i) => (
            <div key={t} className={`tile reveal-on-scroll d${i + 1}`}>
              <div className="tile-n mono">0{i + 1}</div>
              <h3>{t}</h3>
              <p className="muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="server" aria-labelledby="server-title">
        <div className="section-head reveal-on-scroll">
          <div className="kicker">Built on Netlify Server</div>
          <h2 id="server-title" className="display section-title">Impossible as functions. <span className="title-fill">Easy as a server.</span></h2>
          <p className="muted section-lede">Every ring is a live market held in one long-running process. Open <b>Behind the curtain</b> in any ring to watch what the server is holding right now.</p>
        </div>
        <div className="tiles">
          {[
            ['Connections stay open', 'Every player holds a WebSocket. Every trade, tick and commentary line is pushed the instant it happens.'],
            ['State sticks around', 'The market maker, the sealed answer, the timers and the bots live in memory. One authority settles every trade.'],
            ['Waiting is cheap', 'Commentary and card rewriting wait on AI models while the same event loop keeps serving trades.'],
            ['Lifecycle hooks', 'Open rings are restored on start, load is reported on health checks, and everything is flushed to Netlify Database on shutdown. A scheduled function wakes the server when a long ring’s bell is due.'],
          ].map(([t, d], i) => (
            <div key={t} className={`tile reveal-on-scroll d${i + 1}`}>
              <div className="tile-n mono">0{i + 1}</div>
              <h3>{t}</h3>
              <p className="muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="honest reveal-on-scroll" aria-labelledby="honest-title">
        <div className="honest-env"><EnvelopeArt size={260} fingerprint="sha-256 · salted · 32 bytes" /></div>
        <div>
          <div className="kicker">The honest bit</div>
          <h2 id="honest-title" className="display section-title">What the seal proves.</h2>
          <p className="big">It proves the recipient’s answer wasn’t changed after the market opened. Gondola’s server still holds the answer while it’s sealed.</p>
          <ul className="honest-list">
            <li><b>Points, never money.</b> Nothing of value is won, except the right gift.</li>
            <li><b>Bots are always labelled.</b> They trade to keep the market alive, never to pass as people.</li>
            <li><b>Kind scores.</b> Only the top three are public. Your own rank is yours alone.</li>
            <li><b>A surprise that fits.</b> The recipient says what they want among decoys, then never learns which idea won.</li>
          </ul>
        </div>
      </section>

      <section className="final">
        <div className="final-sky"><Sky mood="dusk" intensity={0.5} horizon={0.82} /></div>
        <div className="final-copy reveal-on-scroll">
          <h2 className="display title-fill final-title">Step into the basket.</h2>
          <div className="hero-ctas center">
            <button className="btn btn-hero" onClick={() => go('trade')} disabled={!!busy}>Try a sample ring</button>
            <Link to="/new" className="btn">Start a ring</Link>
          </div>
        </div>
      </section>
      <Footer />
    </main>
  );
}
