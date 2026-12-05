/**
 * Link previews for ring links.
 *
 * When a host pastes a ring link into a group chat, the chat app's preview bot fetches the page. This edge
 * function names the ring in that preview ("Who knows Nathan best?") and says what stage it's at. It only
 * touches requests from known preview bots, so people loading the page pay nothing extra. It never says
 * anything the ring page itself wouldn't show a stranger with the link: no ideas, no prices, no result.
 */
const PREVIEW_BOTS =
  /facebookexternalhit|facebot|whatsapp|slackbot|slack-imgproxy|discordbot|telegrambot|twitterbot|linkedinbot|skypeuripreview|embedly|applebot|iframely|pinterest|redditbot|mastodon|signal|bot\b.*preview|preview/i;

export interface RingSummary {
  recipient: string;
  phase: string;
  isSample: boolean;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function previewText(r: RingSummary, tv = false) {
  const name = r.recipient;
  const title = tv ? `Party screen · Who knows ${name} best?` : `Who knows ${name} best?`;
  const stage: Record<string, string> = {
    ideas: `${name}'s friends are adding gift ideas. Climb in and add yours.`,
    normalising: `The ideas are locked and the cards are being shuffled. Climb in before the market opens.`,
    sealing: `${name} is sealing the envelope. The market opens the moment it's sealed.`,
    market: `The market is open. Trade points on what ${name} will love before the bell.`,
    closed: `The bell just rang. The envelope is opening.`,
    revealed: `The envelope is open: the ring found the gift.`,
  };
  const description = (r.isSample ? 'A sample ring with a fictional recipient. ' : '') + (stage[r.phase] ?? 'A live taste market for a gift.');
  return { title: `${title} · Gondola`, description };
}

/** Swap the page's generic title and Open Graph tags for this ring's, and make the image URL absolute. */
export function rewrite(html: string, r: RingSummary | null, origin: string, tv = false) {
  let out = html.replace(/(property="og:image" content=")\/og\.png"/, `$1${origin}/og.png"`);
  if (!r) return out;
  const { title, description } = previewText(r, tv);
  out = out
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(property="og:title" content=")[^"]*"/, `$1${esc(title)}"`)
    .replace(/(property="og:description" content=")[^"]*"/, `$1${esc(description)}"`)
    .replace(/(name="description" content=")[^"]*"/, `$1${esc(description)}"`);
  return out;
}

export default async (req: Request, context: { next: () => Promise<Response> }) => {
  if (!PREVIEW_BOTS.test(req.headers.get('user-agent') ?? '')) return; // people: straight through, untouched
  const url = new URL(req.url);
  const m = url.pathname.match(/^\/r\/([a-z0-9-]+)(\/tv)?\/?$/);
  if (!m) return;
  const res = await context.next();
  if (!(res.headers.get('content-type') ?? '').includes('text/html')) return res;
  let summary: RingSummary | null = null;
  try {
    const r = await fetch(`${url.origin}/api/rings/${m[1]}`, { signal: AbortSignal.timeout(2500) });
    if (r.ok) summary = (await r.json()) as RingSummary;
  } catch {
    /* the server is waking or busy: fall back to the generic preview */
  }
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  headers.set('cache-control', 'public, max-age=60');
  return new Response(rewrite(await res.text(), summary, url.origin, !!m[2]), { status: res.status, headers });
};

export const config = { path: '/r/*' };
