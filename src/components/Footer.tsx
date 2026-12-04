import { Link } from '../lib/router';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-row">
        <div className="display footer-word">Gondola</div>
        <nav className="footer-links" aria-label="Footer">
          <Link to="/new">Start a ring</Link>
          <Link to="/how">How the seal works</Link>
          <Link to="/privacy">Privacy</Link>
        </nav>
      </div>
      <p className="footer-note">
        Named after the basket Mathias built under BitBalloon in 2013 (
        <a href="https://www.netlify.com/blog/thirteen-years-of-netlify-drop/" target="_blank" rel="noreferrer">the story</a>).
        <br />
        No voting-ring detectors were harmed. Points, never money. Bots are always labelled.
      </p>
    </footer>
  );
}
