import { CONFIG } from '../../shared/config';
import { Link } from '../lib/router';
import Footer from '../components/Footer';
import { EnvelopeArt } from '../components/Art';

export function Privacy() {
  return (
    <main className="doc">
      <div className="kicker">Privacy</div>
      <h1 className="display">What Gondola keeps</h1>
      <h2>What’s stored</h2>
      <ul>
        <li>The recipient’s <b>first name</b>, the occasion and the budget band.</li>
        <li>Players’ <b>nicknames</b>, their points and trades.</li>
        <li>The lines friends write on the <b>card</b> for the recipient.</li>
        <li>The <b>gift ideas</b> and decoys.</li>
        <li>The recipient’s <b>sealed ranking</b> and its salt, encrypted at rest (AES-256-GCM) until the bell.</li>
        <li>A hash of each private link token (host, recipient, player), never the token itself. The recipient’s gift link keeps their key after the <code>#</code>, which browsers never send to a server.</li>
      </ul>
      <h2>Why</h2>
      <p>So the market works live, survives a server restart, and so everyone can verify the envelope at the reveal.</p>
      <h2>What’s not stored</h2>
      <p>No accounts, no emails, no phone numbers, no tracking cookies, no analytics. Your tokens live in your own browser’s storage. Emoji reactions are passed between screens live and never stored.</p>
      <h2>AI</h2>
      <p>Ideas, nicknames, card lines and short game facts are sent through Netlify AI Gateway to tidy up cards, write decoys, check text is kind, and write commentary. The gateway does not store prompts or outputs.</p>
      <h2>When it’s deleted</h2>
      <p>Live rings are deleted {Math.round(CONFIG.retentionHoursLive / 24)} days after the reveal. Sample rings are deleted after {CONFIG.retentionHoursSample} hours. The host can delete a ring at any time from the ring page. The app and sample rings stay live through December 31.</p>
      <h2>Points, never money</h2>
      <p>Nothing of value is won. Bots are always labelled as bots.</p>
      <p><Link to="/">← Back</Link></p>
      <Footer />
    </main>
  );
}

export function How() {
  return (
    <main className="doc">
      <div className="kicker">How the seal works</div>
      <h1 className="display">The envelope, byte by byte</h1>
      <div className="doc-art"><EnvelopeArt size={240} fingerprint="commitment" /></div>
      <ol className="steps">
        <li>When the recipient finishes the taste check, the server generates a <b>32-byte random salt</b>.</li>
        <li>It computes <code>commitment = SHA-256( canonicalJSON({'{'} ringId, ranking, salt {'}'}) )</code>, where the ranking lists every card in order with its title and whether it was real or a decoy.</li>
        <li>The commitment is written to the ring’s public tape <b>before the market opens</b>. Every player sees it.</li>
        <li>The ranking and salt are stored encrypted at rest so a restarted server can still reveal them.</li>
        <li>At the bell, the server reveals the ranking and salt. Every browser recomputes the hash with WebCrypto and shows <b>Verified</b> or <b>Mismatch</b>.</li>
      </ol>
      <h2>Why the salt matters</h2>
      <p>Twelve cards have about 479 million possible orderings. Without a salt, anyone could try them all against the hash in minutes and learn the answer early. With 32 random bytes, they can’t.</p>
      <h2>The honest limit</h2>
      <p className="big">This proves the recipient’s answer wasn’t changed after the market opened. Gondola’s server still holds the answer while it’s sealed.</p>
      <h2>How the market works</h2>
      <p>Prices come from Hanson’s Logarithmic Market Scoring Rule: <code>C(q) = b · ln Σ exp(q_j / b)</code>, and each idea’s price <code>exp(q_i / b) / Σ exp(q_j / b)</code> is the ring’s probability that it’s the recipient’s favourite real idea. It always quotes a price, even with two players, and no single player can push a price to 100%. Each share of the winning idea pays one point.</p>
      <p><Link to="/">← Back</Link></p>
      <Footer />
    </main>
  );
}
