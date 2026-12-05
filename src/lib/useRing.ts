import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMsg, CurtainStats, RingSnapshot, ServerMsg, TapeEntry } from '../../shared/protocol';
import { getKeys, setKeys } from './storage';
import { uid } from './format';
import { tick } from './sound';
import { pushHistory } from '../../shared/history';

export interface Reaction {
  id: number;
  emoji: string;
  from: string;
  recipient?: boolean;
}

export type ConnState = 'connecting' | 'open' | 'reconnecting' | 'gone';

export interface Toast {
  id: number;
  kind: 'error' | 'info' | 'ok';
  text: string;
}

interface PendingTrade {
  clientTradeId: string;
  ideaId: string;
  spend: number;
  sentAt: number;
}

/**
 * One WebSocket to the ring. Reconnects with backoff (immediately on 1012, the server-restart
 * code), says hello with its tokens and last seen tape seq, and re-sends unacknowledged trades
 * with the same client_trade_id, which the server de-duplicates.
 */
export function useRing(ringId: string, opts: { spectate?: boolean; gift?: boolean } = {}) {
  const spectate = !!opts.spectate;
  const gift = !!opts.gift;
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [snap, setSnap] = useState<RingSnapshot | null>(null);
  const [conn, setConn] = useState<ConnState>('connecting');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [curtain, setCurtain] = useState<CurtainStats | null>(null);
  const [latency, setLatency] = useState<number | null>(null);
  const [firstConnectMs, setFirstConnectMs] = useState<number | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const ws = useRef<WebSocket | null>(null);
  const attempts = useRef(0);
  const lastSeq = useRef(0);
  const offset = useRef(0);
  const pending = useRef(new Map<string, PendingTrade>());
  const curtainOn = useRef(false);
  const stopped = useRef(false);
  const t0 = useRef(performance.now());
  const myId = useRef<string | null>(null);

  const toast = useCallback((kind: Toast['kind'], text: string) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 4200 : 3000);
  }, []);

  const rawSend = useCallback((m: ClientMsg) => {
    const s = ws.current;
    if (s && s.readyState === WebSocket.OPEN) {
      s.send(JSON.stringify(m));
      return true;
    }
    return false;
  }, []);

  const onMessage = useCallback((m: ServerMsg) => {
    switch (m.t) {
      case 'snapshot': {
        offset.current = m.ring.serverNow - Date.now();
        lastSeq.current = Math.max(lastSeq.current, m.ring.lastSeq);
        myId.current = m.ring.you.playerId;
        setSnap((prev) => {
          // Merge tape: keep what we had, add anything newer.
          if (!prev || prev.id !== m.ring.id) return m.ring;
          const seen = new Set(prev.tape.map((e) => e.seq));
          const tape = [...prev.tape, ...m.ring.tape.filter((e) => !seen.has(e.seq))].sort((a, b) => a.seq - b.seq).slice(-300);
          return { ...m.ring, tape };
        });
        break;
      }
      case 'tape': {
        const fresh = m.entries.filter((e) => e.seq > 0);
        if (!fresh.length) break;
        lastSeq.current = Math.max(lastSeq.current, ...fresh.map((e) => e.seq));
        for (const e of fresh) if (e.kind === 'trade') tick(e.priceAfter ?? 0.5, e.playerId === myId.current);
        setSnap((prev) => {
          if (!prev) return prev;
          const seen = new Set(prev.tape.map((e) => e.seq));
          const tape: TapeEntry[] = [...prev.tape, ...fresh.filter((e) => !seen.has(e.seq))].slice(-300);
          // Keep idea q in step from trades for the curtain and the trade preview.
          let ideas = prev.ideas;
          return { ...prev, tape, ideas, lastSeq: lastSeq.current };
        });
        break;
      }
      case 'prices':
        setSnap((prev) => {
          if (!prev || prev.ideas.length !== m.prices.length) return prev;
          const ideas = prev.ideas.map((i, k) => ({ ...i, q: m.q[k] }));
          const last = prev.history[prev.history.length - 1];
          const history = last && m.at - last.t < 600 ? prev.history : pushHistory(prev.history.slice(), { t: m.at, p: m.prices }, 240);
          return { ...prev, prices: m.prices, ideas, history };
        });
        break;
      case 'you':
        setSnap((prev) => (prev ? { ...prev, you: { ...m.you } } : prev));
        break;
      case 'joined':
        setKeys(ringId, { playerToken: m.playerToken });
        myId.current = m.playerId;
        break;
      case 'tradeAck': {
        const had = pending.current.get(m.clientTradeId);
        pending.current.delete(m.clientTradeId);
        setPendingCount(pending.current.size);
        if (!m.ok && m.error) toast('error', m.error);
        else if (m.ok && had && m.duplicate) toast('info', 'Reconnected: your trade had already gone through.');
        break;
      }
      case 'curtain':
        setCurtain(m.stats);
        break;
      case 'error':
        if (m.code === 'no_hello') break; // a message overtook hello during a reconnect: the resend covers it
        if (m.code === 'no_ring') {
          stopped.current = true;
          setConn('gone');
        }
        toast('error', m.message);
        break;
      case 'notice':
        toast('info', m.message);
        break;
      case 'react': {
        const r: Reaction = { id: Math.random(), emoji: m.emoji, from: m.from, recipient: m.recipient };
        setReactions((x) => [...x.slice(-24), r]);
        setTimeout(() => setReactions((x) => x.filter((y) => y.id !== r.id)), 4200);
        break;
      }
      case 'notes':
        setSnap((prev) => (prev ? { ...prev, notes: m.notes, noteCount: m.noteCount, yourNote: m.yourNote } : prev));
        break;
      case 'pong':
        setLatency(Math.round(performance.now() - m.at));
        offset.current = m.serverNow - Date.now();
        break;
    }
  }, [ringId, toast]);

  const connect = useCallback(() => {
    if (stopped.current) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws`;
    const s = new WebSocket(url);
    ws.current = s;
    s.onopen = () => {
      attempts.current = 0;
      setConn('open');
      if (firstConnectMs == null) setFirstConnectMs(Math.round(performance.now() - t0.current));
      const keys = spectate ? {} : getKeys(ringId);
      s.send(JSON.stringify({ t: 'hello', ringId: gift ? undefined : ringId, playerToken: keys.playerToken, hostToken: keys.hostToken, recipientToken: keys.recipientToken, lastSeq: lastSeq.current, spectate: spectate || undefined } satisfies ClientMsg));
      if (curtainOn.current) s.send(JSON.stringify({ t: 'curtain', on: true }));
      s.send(JSON.stringify({ t: 'ping', at: performance.now() } satisfies ClientMsg));
      // Re-send trades that never got an ack. Same id, so the server ignores duplicates.
      for (const p of pending.current.values()) s.send(JSON.stringify({ t: 'trade', clientTradeId: p.clientTradeId, ideaId: p.ideaId, spend: p.spend }));
    };
    s.onmessage = (ev) => {
      try {
        onMessage(JSON.parse(ev.data));
      } catch {
        /* ignore */
      }
    };
    s.onclose = (ev) => {
      if (ws.current !== s) return;
      if (stopped.current) return;
      setConn('reconnecting');
      const n = attempts.current++;
      const delay = ev.code === 1012 ? 0 : Math.min(8000, 400 * 2 ** n) + Math.random() * 300;
      setTimeout(connect, delay);
    };
  }, [ringId, onMessage, firstConnectMs, spectate, gift]);

  useEffect(() => {
    stopped.current = false;
    t0.current = performance.now();
    connect();
    const ping = setInterval(() => rawSend({ t: 'ping', at: performance.now() }), 10_000);
    const vis = () => {
      if (document.visibilityState === 'visible' && ws.current?.readyState !== WebSocket.OPEN) {
        ws.current?.close();
        connect();
      }
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      stopped.current = true;
      clearInterval(ping);
      document.removeEventListener('visibilitychange', vis);
      ws.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringId]);

  const send = useCallback((m: ClientMsg) => {
    if (!rawSend(m)) toast('error', 'Reconnecting… try again in a moment.');
  }, [rawSend, toast]);

  const trade = useCallback((ideaId: string, spend: number) => {
    const p: PendingTrade = { clientTradeId: uid(), ideaId, spend, sentAt: Date.now() };
    pending.current.set(p.clientTradeId, p);
    setPendingCount(pending.current.size);
    rawSend({ t: 'trade', clientTradeId: p.clientTradeId, ideaId, spend }); // if offline, it's re-sent on reconnect
  }, [rawSend]);

  const setCurtainOn = useCallback((on: boolean) => {
    curtainOn.current = on;
    rawSend({ t: 'curtain', on });
  }, [rawSend]);

  const serverNow = useCallback(() => Date.now() + offset.current, []);

  const react = useCallback((emoji: string) => {
    rawSend({ t: 'react', emoji });
  }, [rawSend]);

  return { snap, conn, toasts, toast, send, trade, curtain, setCurtainOn, serverNow, latency, firstConnectMs, pendingCount, reactions, react };
}

export type RingApi = ReturnType<typeof useRing>;
