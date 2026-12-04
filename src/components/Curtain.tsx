import { useEffect } from 'react';
import type { CurtainStats, RingSnapshot } from '../../shared/protocol';
import { pct1, short, uptime } from '../lib/format';

/** "What the server is holding right now." Live numbers from the process itself. */
export default function Curtain({ stats, snap, onClose, latency, firstConnectMs }: {
  stats: CurtainStats | null; snap: RingSnapshot; onClose: () => void; latency: number | null; firstConnectMs: number | null;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const trades = snap.tape.filter((e) => e.kind === 'trade').slice(-14).reverse();
  const byId = new Map(snap.ideas.map((i) => [i.id, i]));
  return (
    <aside className="curtain" aria-label="Behind the curtain">
      <div className="curtain-head">
        <div>
          <div className="kicker">Behind the curtain</div>
          <h2 className="display">What the server is holding right now</h2>
        </div>
        <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close panel" data-testid="curtain-close">✕</button>
      </div>
      {!stats ? (
        <p className="muted">Asking the server…</p>
      ) : (
        <>
          <section>
            <h3>This process</h3>
            <dl className="kv">
              <dt>Instance</dt><dd className="mono">{stats.instanceId}{stats.region ? ` · ${stats.region}` : ''}</dd>
              <dt>Up for</dt><dd className="mono">{uptime(stats.uptimeSec)}</dd>
              <dt>Open WebSockets</dt><dd className="mono">{stats.openSockets} <span className="muted">({stats.ringSockets} on this ring)</span></dd>
              <dt>Rings in memory</dt><dd className="mono">{stats.ringsInMemory}</dd>
              <dt>Memory</dt><dd className="mono">{stats.memoryMb} MB</dd>
              <dt>Netlify Database</dt><dd className="mono">{stats.dbConnected ? `connected · tape persisted to #${stats.persistedSeq}` : 'not connected (memory only)'}</dd>
              <dt>AI Gateway</dt><dd className="mono">{stats.aiEnabled ? 'on' : 'off (templates)'} · ring commentary {stats.aiCallsRing}/{stats.aiCapRing} · today {stats.aiCallsToday}/{stats.aiCapDay}</dd>
              <dt>Your round trip</dt><dd className="mono">{latency != null ? `${latency} ms` : '…'}{firstConnectMs != null ? ` · first socket in ${firstConnectMs} ms` : ''}</dd>
            </dl>
          </section>
          {stats.q.length > 0 && (
            <section>
              <h3>Market maker (LMSR)</h3>
              <p className="muted small">C(q) = b · ln Σ e^(q/b). Price = probability. One authority settles every trade.</p>
              <table className="mm">
                <thead><tr><th>Idea</th><th>q (shares out)</th><th>Price</th></tr></thead>
                <tbody>
                  {snap.ideas.map((i, k) => (
                    <tr key={i.id}><td>{i.letter} · {i.title}</td><td className="mono">{stats.q[k]?.toFixed(2)}</td><td className="mono">{pct1(stats.prices[k] ?? 0)}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="mono small">b = {stats.b} · trades settled: {stats.tradesTotal}</p>
            </section>
          )}
          <section>
            <h3>The tape</h3>
            <ol className="tape-list mono">
              {trades.length === 0 && <li className="muted">No trades yet.</li>}
              {trades.map((e) => (
                <li key={e.seq}>
                  <span className="muted">#{e.seq} {new Date(e.at).toLocaleTimeString()}</span> {e.handle}{e.isBot ? ' [bot]' : ''} · {byId.get(e.ideaId!)?.letter ?? '?'} · {e.cost} pts → {e.shares} sh
                </li>
              ))}
            </ol>
          </section>
          <section>
            <h3>The envelope</h3>
            {snap.commitment ? (
              <>
                <p className="small">Commitment published to the tape before the market opened:</p>
                <code className="hash">{snap.commitment}</code>
                {snap.reveal ? (
                  <p className="small">Revealed: salt <code>{short(snap.reveal.salt, 10)}</code> and a {snap.reveal.ranking.length}-card ranking. Open “Verify it yourself” for every byte.</p>
                ) : (
                  <p className="small muted">Ranking and salt are encrypted at rest (AES-256-GCM) and revealed at the bell.</p>
                )}
              </>
            ) : (
              <p className="muted small">Not sealed yet.</p>
            )}
          </section>
          <section className="small muted">
            Why a server: connections stay open, state sticks around, waiting on AI is cheap, and lifecycle hooks restore rings on start and flush them on shutdown.
          </section>
        </>
      )}
    </aside>
  );
}
