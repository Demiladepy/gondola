/**
 * Gondola on Netlify Server.
 *
 * Every ring is a live market held in this one long-lived process:
 *  - Connections stay open: each player holds a WebSocket; every trade, tick and line is pushed instantly.
 *  - State sticks around: the market maker, sealed answer, timers and bots live in memory; one authority settles every trade.
 *  - Waiting is cheap: AI commentary and card rewriting wait on models while the event loop keeps serving trades.
 *  - Lifecycle hooks: restore open rings on start, report load on health checks, flush to Netlify Database on shutdown.
 */
import { onStart, onShutdown, onHealthCheck, getWebSockets, type Config, type Context } from '@netlify/server';
import { hub } from '../../server/hub';
import { handle } from '../../server/app';

onStart(async () => {
  await hub.start();
});

onHealthCheck(() => hub.health());

onShutdown(async ({ drained }) => {
  await hub.shutdown();
  for (const socket of getWebSockets()) socket.close(1012, 'Server restarting');
  await drained;
  await hub.store?.close();
});

export default async (req: Request, context: Context) => handle(req, context);

export const config: Config = {
  path: '/api/*',
  // One authority per ring: every ring lives in a single process, so we hold the server to one instance.
  scale: { max: 1 },
};
