import { usePath } from './lib/router';
import Landing from './pages/Landing';
import RingPage from './pages/RingPage';
import Tv from './pages/Tv';
import NewRing from './pages/NewRing';
import { Privacy, How } from './pages/Static';

export default function App() {
  const path = usePath().split('?')[0];
  const m = path.match(/^\/r\/([a-z0-9-]+)\/?$/);
  const tv = path.match(/^\/r\/([a-z0-9-]+)\/tv\/?$/);
  let page: React.ReactNode;
  // A gift link (/g#token) carries only the recipient's key, in the fragment, which browsers never send to a server.
  const gift = path === '/g' || path === '/g/' ? location.hash.slice(1) : '';
  if (gift) page = <RingPage key={gift} ringId={`gift-${gift.slice(0, 12)}`} giftToken={gift} />;
  else if (tv) page = <Tv key={tv[1]} ringId={tv[1]} />;
  else if (m) page = <RingPage key={m[1]} ringId={m[1]} />;
  else if (path === '/new') page = <NewRing />;
  else if (path === '/privacy') page = <Privacy />;
  else if (path === '/how') page = <How />;
  else page = <Landing />;
  return (
    <>
      {page}
      <div className="vignette" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
    </>
  );
}
