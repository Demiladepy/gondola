# Gondola

**A live taste market for gifts.** Friends trade points on which gift idea you'll love most. Your own ranking sits in a sealed envelope the whole time. When the bell rings, the envelope opens, everyone's browser checks that it was never changed, and the winning idea becomes your gift.

Built on **Netlify Server** for Netlify Unwrapped (Track 1).

**Play it:** [gondola-ring.netlify.app](https://gondola-ring.netlify.app) · **Watch it:** [the judge path in 59 seconds, captioned](evidence/demo/judge-path.mp4) ([captions as text](evidence/demo/judge-path.srt)), recorded by [`scripts/record.cjs`](scripts/record.cjs).

Named after the basket Mathias built under BitBalloon in 2013 ([Wade Wegner, *The 13-year story of Netlify Drop*](https://www.netlify.com/blog/thirteen-years-of-netlify-drop/)). No voting-ring detectors were harmed.

---

## The 60-second path

1. Open the site and press **Try a sample ring**. You land in a live market for a fictional recipient with clues, six ideas and four bots (each one labelled as a bot).
2. Pick a handle and tap **Buy** on an idea. The bar moves on every screen in the ring. The Gondolier, the market's commentator, reacts.
3. Open **Behind the curtain** to see what the server holds right now: the process, open sockets, the market maker's numbers and the tape.
4. **Ring the bell**. The market freezes, there's a three-second hush, the envelope opens, your browser recomputes the fingerprint and stamps it **Verified**, and the gift is revealed.
5. Press **Verify it yourself** for the exact bytes that were hashed and a shell command to check them anywhere.

**Be the recipient** runs the other side: rank twelve cards (some real, some decoys) in 60 seconds, then seal the envelope.

A live ring (**Start a ring for someone**) does all of this with real friends. The host shares a private link with the recipient, who does the taste check on their phone and then sees only *"Your ring found your gift"*. The recipient never sees the market or the winner.

The recipient's link is a **gift link**, `/g#<key>`. It carries only their key, after the `#`, which browsers never send to any server, and it never names the ring. The server finds the ring from a hash of the key, and every snapshot it sends the recipient has the ring's name blanked. So the recipient can't delete the key from their link and land on the market, or open the party screen on their own phone: they never learn the ring's address. Gondola can't stop a friend forwarding the ring's own link to them.

The host can **Copy my host link** (`/r/<ring>#host=<keys>`) to keep hosting from another device: a new phone, or a laptop for the party screen. The keys also ride in the fragment and are wiped from the address bar on arrival, so a lost phone doesn't strand the ring in the ideas phase.

## The look

The first visit opens with a four-line **how to play** card (once per browser, reopenable from **?**). Behind it, the hero is a live 3D scene in [three.js](https://threejs.org): the gondola rises on load, turns, leans toward the pointer and fires its burner when tapped, with the other ideas' balloons drifting behind. In the market, the price view is a **sky race**: every idea is a balloon and its height is its price, on guide lines at 25, 50 and 75%. A buy fires that balloon's burner; the leader glows; after the bell the winner glows gold and the rest sink. Letters and percentages are real text over the canvas, so colour is never the only cue, and **Chart** switches to the 2D line chart (the choice is remembered). The party screen uses the same race.

Every model is built in code (a lathed envelope with painted gores, a wicker basket with people in it, ropes, a burner), so there are no model files to fetch. three.js loads in its own chunk only when a 3D view appears; the main bundle doesn't carry it. Without WebGL, with data saver on, on a device with two cores or fewer, or after any drawing error, Gondola shows the hand-drawn 2D art instead, and `?flat` forces it. With reduced motion the scenes draw still frames, and they stop drawing when the tab is hidden or scrolled away.

## For the real occasion

Gift-giving happens at a party in one room, or across a group chat spread over time zones. A ring handles both.

- **The party screen** (`/r/<ring>/tv`). Put a ring on a TV or projector: a big live board, the commentary, the countdown and a QR code to join. It connects as a spectator holding nobody's tokens, so it can never trade, act as host, or open the recipient's view, even on the host's own laptop.
- **Long rings.** Besides 3, 5 and 10 minutes, a market can run for **1 hour** or **1 day**. Friends trade when they can, and **Add to calendar** downloads the bell as an `.ics` event. Bots sit out long rings, since they would be trading in an empty room. A Netlify Scheduled Function (`netlify/functions/bell-keeper.mts`) asks Netlify Database every minute whether a bell is due and only then wakes the server, which restores the ring and rings the bell. The server is left asleep the rest of the time.
- **Live reactions.** Six fixed emoji float across every screen in the ring, the recipient's and the party screen's included. They travel over the same WebSocket as trades, are rate-limited per screen, and are never stored. Nothing typed ever floats. The recipient can cheer back, and their reactions are marked as theirs.
- **Sign the card.** Each friend writes one line (up to 140 characters, moderated like ideas). While the market runs, the recipient sees only how many friends have signed. The card opens on their surprise screen after the reveal, the one thing from the ring they get to read.
- **The gift plan.** After the reveal, players get the plan: the gift, a plan B (the recipient's next real pick from their own sealed ranking), the budget, and who held the winning idea at the bell. One button copies it to send to whoever is buying.
- **Link previews.** Paste a ring link into a group chat and the preview says *"Who knows Nathan best?"* and what stage the ring is at. An Edge Function (`netlify/edge-functions/ring-preview.ts`) rewrites the page's title and Open Graph tags, only for known link-preview bots; people get the page untouched. It never shows an idea, a price or the result.
- **Replay.** Watch the whole market again from the price history saved in Netlify Database, with every lead change marked and the bell at the end. The history thins its older half when it fills, so a 1-day ring replays from its first trade.

## Why it needs Netlify Server

| What | How |
|---|---|
| WebSockets for every live update | `upgradeWebSocket()` in `netlify/server/index.ts`. Trades, prices, tape, commentary, phase changes and the curtain panel are all pushed over the socket. |
| One authority in memory | Each ring's market maker (LMSR), players, sealed answer and timers live in one long-running process (`scale: { max: 1 }`). Every trade is settled in order by that process. |
| Long-running loops | Bots trade on timers, the market clock runs server-side, and AI commentary runs alongside trading (on price swings, the bell and the reveal), with template fallbacks. |
| Lifecycle hooks | `onStart` restores open rings from Netlify Database. `onHealthCheck` reports socket and ring utilization. `onShutdown` flushes everything, then closes sockets with code 1012 so clients reconnect at once. |
| Netlify Database | Rings, ideas, players, tape and seals persist (`netlify/database/migrations`). Human trades are written immediately, everything else in a 1-second batch. |
| Scheduled Functions | `bell-keeper` checks Netlify Database each minute and wakes the server only when a long ring's bell is due, so the bell rings on time with nobody connected. `keep-warm` pings every 4 minutes from 6 to 17 December (playtest and judging). |
| Edge Functions | `ring-preview` names the ring in chat link previews, for preview bots only. |
| AI Gateway | Card rewriting (one voice for every card, plus decoys), idea suggestions, moderation and commentary. Hard caps per ring and per day; every call has a non-AI fallback. |

## The seal, honestly

Before trading opens, the server publishes `SHA-256(canonicalJSON({ ringId, ranking, salt }))`, where `salt` is 32 random bytes. At the bell it reveals the ranking and salt, and every browser recomputes the hash with WebCrypto.

**What this proves:** the recipient's answer was not changed after trading began.
**What it does not prove:** that the server never looked. The server holds the answer (encrypted at rest with AES-256-GCM) so it can settle the market. In live rings, no bot and nothing in the market maker reads it. In sample rings, where the recipient is fictional, Hunch Bot gets a noisy peek, and the game says so.

## Points, not money

Everyone starts with 100 points. Points have no value, can't be bought, and disappear with the ring. There is no betting here; it's a game about knowing your friend.

## Privacy

Recipients are first names only. Ideas are short descriptions, never links. Rings are deleted 14 days after the reveal (sample rings after 24 hours), and the host can delete a ring at any time. Full notice at `/privacy`.

---

## Measured results

Every number below comes from a run recorded in [`evidence/`](evidence). Nothing is estimated.

### On the live deploy ([gondola-ring.netlify.app](https://gondola-ring.netlify.app))

Netlify Server (region `cmh`) with Netlify Database and AI Gateway, run on 5 December 2026. The test client ran in a cloud sandbox whose traffic goes through an HTTPS proxy, so every time below includes that extra hop.

**Browser** ([`evidence/live/e2e.json`](evidence/live/e2e.json), screenshots in [`evidence/live/screens`](evidence/live/screens)): 37 of 37 checks pass with no console errors on the final deploy, and did in two earlier runs on the build before it ([`evidence/live/e2e-run1.json`](evidence/live/e2e-run1.json) is one). They cover the sample judge path on desktop and phone, and a live ring in five browsers: host, recipient (phone, on a gift link), guest (phone), a party screen, and a phone that picks up hosting from the host link. One earlier run, on an older build, passed every check up to the last step and then timed out after 30 seconds waiting for the throttled phone's points counter; the throttled trade is the step that varies most through the sandbox's proxy (from 1,286 ms to 5,061 ms across runs today).

| | |
|---|---|
| Sample button → market on screen | desktop 1,393 ms · phone 1,276 ms |
| Throttled phone (4× CPU slowdown, 150 ms RTT, 1.6 Mbps): first contentful paint | 1,408 ms |
| Throttled phone: landing → **Try a sample ring** button visible | 3,188 ms |
| Throttled phone: sample button → market on screen | 3,339 ms |
| Throttled phone: tap **Buy** → confirm → points updated | 2,347 ms |

**A 1-hour bell with nobody watching** ([`evidence/live/long-ring.json`](evidence/live/long-ring.json), [`scripts/long-ring.ts`](scripts/long-ring.ts)): a real 1-hour ring was opened, sealed, traded and signed, then every socket was closed at 11:00 UTC and nothing touched the site for the hour. The bell was due at 12:00:25.916 UTC. The server stamped `closedAt` at 12:00:25.917, 1 ms later, so the bell-keeper had woken it on schedule. The check at 12:12, 707 seconds after the bell, found the ring already revealed with its signature intact, and landed on a fresh server instance (0 seconds of uptime): the server had gone back to sleep after the bell. One run.

**Link previews**: on the live site a request with a WhatsApp user agent to a ring link got `<title>Who knows Isaac best? · Gondola</title>` and an absolute `og:image`; the party-screen link from a Slackbot user agent got `Party screen · Who knows Isaac best?`; the same link from a browser user agent got the page unchanged.

The curtain panel on the live site read: socket round trip 47 ms, first socket open 162 ms, Netlify Database connected, AI Gateway on ([screenshot](evidence/live/screens/desktop-04-curtain.png)).

**Load, 180 sockets** ([`evidence/live/load-180.json`](evidence/live/load-180.json), [`scripts/load.ts`](scripts/load.ts)): 180 WebSockets held open at once across 5 sample rings (36 human players each, plus 4 bots per ring), all trading for 45 seconds. The server's health endpoint reported 180 open sockets. Each simulated player behaves like the app: it pings every 10 s, and when its socket drops it reconnects, says hello with its key, and resends any unacknowledged trade with the same id.

| | |
|---|---|
| Trades sent | 2,110 |
| Acknowledged | 2,106 |
| Settled, acknowledgement lost in a dropped socket | 4 (a resend of the same id got "duplicate": the server had settled each once) |
| Lost, or settled twice | 0 |
| Trade → own ack | p50 45 ms · p95 52 ms · p99 94 ms |
| Trade → seen by another player | p50 43 ms · p95 49 ms · p99 67 ms |
| Sockets dropped mid-run / reconnected | 10 / 10 (close code 1006: no close frame, so not closed by Gondola, which uses 1012) |

The slowest acknowledgement (14.6 s) belongs to a trade whose socket dropped and had to reconnect. All connections came from one machine behind the sandbox's proxy, so they were opened 300 ms apart to stay under the per-IP limit on new sockets. Earlier runs at this size, before the test client reconnected, are kept in [`evidence/live/load-180-no-keepalive.json`](evidence/live/load-180-no-keepalive.json): the dropped sockets there lost their in-flight trades from the test's point of view.

Finding that path turned up a real bug, now fixed: on reconnect, the app sends hello and its unacknowledged trades together, and if hello was still loading the ring from the database (after a restart), those trades were refused with "no ring", which the app read as "this ring is gone". Messages now wait for a pending hello. A local run that restarts the server mid-market ([`evidence/load-restart.json`](evidence/load-restart.json)) settles all 91 trades, and a unit test covers the race.

**Load, 50 sockets, earlier:** three runs, each 50 WebSockets across 2 rings, trading for about 33 seconds, capped at 50 by the per-IP limit of the time (since raised for shared networks).

| Run | Trades sent / acknowledged | Trade → own ack (p50 · p95 · p99) | Trade → seen by another player (p50 · p99) |
|---|---|---|---|
| 1 | 587 / 585 | 44 · 50 · 84 ms | 41 · 61 ms |
| 2 | 589 / 589 | 44 · 48 · 51 ms | 44 · 50 ms |
| 3 | 599 / 599 | 44 · 50 · 82 ms | 43 · 65 ms |

In run 1, two trades got no acknowledgement within 10 seconds; the check that tells a lost acknowledgement from a lost trade was added after that run, so those two remain undiagnosed.

**Cold start** ([`evidence/live/cold-start.json`](evidence/live/cold-start.json)): after 11 minutes with no traffic (Netlify Server stops after 5 idle minutes), a fresh visitor started a new server instance, which reported 0 seconds of uptime. The landing page's **Try a sample ring** button was visible at 1,349 ms (static files come from the CDN, so they don't wait for the server), and the sample market's prices were on screen 2,834 ms after navigation began. One run.

### Local runs

These ran on the Netlify Server harness (`scripts/dev-server.ts`) in one container, with local Postgres 16 as the database, so client-to-server network latency is near zero. They show what the server itself costs. The live numbers above show what a player sees.

**Load** ([`evidence/load.json`](evidence/load.json)): 180 concurrent WebSockets across 5 rings, 36 human players per ring, all trading for 33.3 seconds (4 bots per ring trading too).

| | |
|---|---|
| Trades sent / accepted | 2,184 / 2,184 (0 errors) |
| Throughput | 65.5 trades/s |
| Trade → own ack | p50 1.1 ms · p95 2.0 ms · p99 3.8 ms · max 8.0 ms |
| Trade → seen on another player's socket | p50 0.5 ms · p95 1.1 ms · p99 2.0 ms · max 7.5 ms |
| All 180 sockets open | 615 ms |

**Restart mid-market** ([`evidence/restore-run3.txt`](evidence/restore-run3.txt), earlier runs in `restore-run1.txt` and `restore-run2.txt`):
- **SIGTERM** (graceful): back up with a snapshot served 232 ms after restart. Market state exact (every share count matches, max diff 0), players, holdings and points restored. A trade resent with the same id is ignored. Bots resume.
- **SIGKILL** (hard): back up in 229 ms. Players, holdings and human trades restored. Lost 2 bot tape entries, which is at most one unflushed 1-second batch (across three runs: 0, 1 and 2).

**Browser** ([`evidence/e2e.json`](evidence/e2e.json), screenshots in [`evidence/screens`](evidence/screens)): 37 of 37 checks pass, with no console errors, for:
- the sample judge path on desktop (1440×900) and phone (iPhone 13 emulation);
- the full live-ring flow with host, recipient, guest and a party screen in four separate browsers, plus a fifth that picks up hosting from the host link: the recipient's gift link and screen never name the ring, the recipient sees the card's signature count but not its words until the reveal, reactions reach the recipient and the party screen, the recipient's own reaction is marked as theirs, the gift plan and the signed card appear after the reveal (the card on the recipient's screen too, the plan never), and the replay plays through to the bell.

Browser timings are single runs and move by a few hundred ms between runs (the throttled ones most).

| | |
|---|---|
| Sample button → market on screen | desktop 1,049 ms · phone 883 ms |
| Throttled phone (4× CPU slowdown, 150 ms RTT, 1.6 Mbps): first contentful paint | 1,804 ms |
| Throttled phone: landing → **Try a sample ring** button visible | 3,744 ms |
| Throttled phone: sample button → market on screen | 2,763 ms |
| Throttled phone: tap **Buy** → confirm → points updated | 1,928 ms |

**Server-side flow** ([`evidence/smoke.txt`](evidence/smoke.txt), [`evidence/live-flow.txt`](evidence/live-flow.txt)): a sample ring's market opens 36 ms after creation, and a 20-point buy in a 6-idea market moves that idea from 16.7% to 40.3%. The live-flow script runs 52 passing checks, with AI on through a mock gateway and with AI off. These cover recipient isolation, host-only actions, delete, and moderation.

**Accessibility** ([`evidence/a11y.txt`](evidence/a11y.txt), [`scripts/a11y.cjs`](scripts/a11y.cjs)): axe-core 4.14 (WCAG 2 A and AA rules plus best practice) finds no violations on 12 screens: the how-to card, landing (desktop and phone), new ring, join gate, market, trade sheet, party screen, reveal, replay, privacy and how-it-works. The first sweep found four problems, all fixed: the price chart had no accessible name, the on-air badge and the decoy tags were below 4.5:1 contrast, and the reaction bar sat outside any landmark. The same script plays the judge path with the keyboard alone (29 Tab presses from the how-to card to a confirmed trade), and it passes. axe catches only part of WCAG; no one has tested Gondola with a screen reader.

**Unit tests** ([`evidence/unit-tests.txt`](evidence/unit-tests.txt)): 44 pass.
- **LMSR:** prices sum to 1, buys raise prices, costs stay positive, and the math stays stable at large quantities.
- **Seal:** a commitment verifies, and any change to the ranking or salt fails.
- **Moderation:** blocks abuse, spaced-out letters and links, and lets innocent words like "spicy", "cocktail" and "Scunthorpe" through.
- **Content:** the AI-off card writer works, the personas are complete, and there are no money words.
- **Schema:** the copy the server applies at start matches the migration files exactly, in order, and every statement is idempotent.
- **Rings:** bots sit out a 1-hour ring even when the host asks for them; a ring restored after its bell was due rings it and opens the envelope at once; the recipient sees only the card's signature count before the reveal; signing again replaces your line, and unkind, empty or overlong lines are refused; the recipient and a party screen can't sign; reactions are limited to the fixed set and rate-limited; a party screen holds nobody's tokens even if it sends them; price history stays under its cap and keeps the opening point and the bell. Gift links: the recipient's snapshot never names the ring, and a ring is found from the recipient's key alone (never a sample ring).
- **Flood guard:** one socket gets a burst of 40 messages, then 12 a second (a hello costs 10, since a gift-link hello can reach the database); it is told to slow down once, not once per message; pings are never limited.
- **Reconnect:** trades sent right behind hello, as the app does after a reconnect, wait for the ring to load from the database instead of being refused.
- **Link previews:** a ring's preview names the recipient and the stage, never more; names are escaped; an unknown ring falls back to the generic preview.

---

## Run it locally

Needs Node 24 and a Postgres URL (optional: without one, rings live in memory only).

```bash
npm install
```

```bash
npm run build
```

```bash
NETLIFY_DB_URL='postgres://…' npm run serve
```

Open http://localhost:8888. For frontend work, run `npm run dev:server` and `npm run dev` (Vite proxies `/api` to the server).

Tests:

```bash
npm test
```

```bash
npx tsx scripts/smoke.ts && npx tsx scripts/restore-test.ts && npx tsx scripts/live-flow.ts
```

```bash
npm run e2e
```

For the load test, start the harness with `--trust-xff` so each simulated player counts as its own client against the per-IP rate limits (local use only; on Netlify `context.ip` comes from the platform):

```bash
npx tsx scripts/dev-server.ts --static dist --trust-xff
```

```bash
npm run load
```

## Deploy

Needs a Netlify team on a **credit-based** plan (the credit-based Free plan works; the older Free plan refuses Netlify Server, Netlify Database and AI Gateway). Node 24 is set in `netlify.toml`.

1. Create the site from this repo. **Netlify Database** is provisioned on the first build because `@netlify/database` is a dependency. The server also applies the schema itself at start (every statement is idempotent), so any Postgres works through `DATABASE_URL` too.
2. Set the seal key (64 hex characters; without it the server uses a development key and logs a warning):
   ```bash
   netlify env:set GONDOLA_SEAL_KEY "$(openssl rand -hex 32)"
   ```
3. **AI Gateway** is on by default on credit-based plans and injects `ANTHROPIC_API_KEY` and `ANTHROPIC_BASE_URL`. Optional:
   - `GONDOLA_AI=off` forces template mode.
   - `GONDOLA_MODEL_FAST` and `GONDOLA_MODEL_RICH` override the models.
4. Deploy (`netlify deploy --prod`, or connect the repo for builds on push).
   - `netlify/functions/keep-warm.mts` pings `/api/health` every 4 minutes from 6 to 17 December (playtest and judging), so nobody waits on a cold start.
   - Set `GONDOLA_KEEPWARM=off` or `always` to change that.

## Layout

```
netlify/server/index.ts     Netlify Server entry: handler, lifecycle hooks, config
netlify/database/           migrations
netlify/edge-functions/     ring-preview (chat link previews)
netlify/functions/          bell-keeper (long rings) and keep-warm schedules
server/                     hub (process), ring (game + market authority), store, vault, AI
shared/                     LMSR, seal, protocol, moderation, content, config
src/                        React client: landing, market, bell, reveal, curtain, phases
scripts/                    local harness, smoke / restore / live-flow / e2e / load / long-ring tests
evidence/                   recorded results and screenshots
```

## Credits

- Fonts: Anton and Geist / Geist Mono (SIL Open Font License), self-hosted.
- Every sound is synthesized in the browser with WebAudio, including the bell.
- Idea colours use the Okabe-Ito palette, always shown with a letter.
