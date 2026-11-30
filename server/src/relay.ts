import { WebSocket } from 'ws';
import { Bin, CHECKSUM_BYTES, EMOTE_GAP_MS, INPUT_BYTES, MAX_EMOTE, RELAY_BYTES, readU32, type MatchMode, type PlayerCard, type ServerMsg } from '../../client/assets/scripts/net/protocol';
import { verifyTicket } from './ticket';

/**
 * Match relay: forwards inputs between the players of a match and compares
 * their state hashes. It never simulates and keeps no database, so relays can
 * run in any region next to the players; only a ticket signed by the central
 * server lets a socket into a match.
 */

/** What the relay keeps per socket. */
export interface RelayConn {
  readonly ws: WebSocket;
  rm: RelayMatch | null;
  seat: number;
  /** Last emote time (flood guard). */
  emoteAt?: number;
}

export interface RelayMatch {
  readonly id: string;
  readonly mode: MatchMode;
  readonly friendly: boolean;
  readonly seed: number;
  readonly cards: PlayerCard[];
  /** Computer seats and the seat whose phone drives them. */
  readonly bots: number[];
  readonly driver: number;
  readonly skill: number;
  /** By seat; null until that seat joins. */
  readonly conns: (RelayConn | null)[];
  started: boolean;
  desynced: boolean;
  /** tick -> first reported hash and how many peers reported it. */
  readonly sums: Map<number, { hash: number; n: number }>;
  timer: ReturnType<typeof setTimeout> | null;
}

/** Reported to the central server (rankings, forfeits). */
export interface RelayEvents {
  /** A player left a running match. */
  left(matchId: string, seat: number): void;
  desync(matchId: string): void;
  /** Not everyone showed up in time: the match never started. */
  noshow(matchId: string): void;
}

export interface RelayStats {
  matches: number;
  desyncs: number;
  relayed: number;
}

/** Seats must all join within this long after the first one. */
export const JOIN_WINDOW_MS = 20_000;

export function createRelay(secret: string, events: RelayEvents, log: (m: string) => void, stats: RelayStats) {
  const matches = new Map<string, RelayMatch>();

  const send = (c: RelayConn, m: ServerMsg) => {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(m));
  };

  const drop = (m: RelayMatch) => {
    if (m.timer) clearTimeout(m.timer);
    m.timer = null;
    if (matches.get(m.id) === m) matches.delete(m.id);
    for (const c of m.conns) if (c && c.rm === m) c.rm = null;
    if (m.started) stats.matches--;
  };

  const noshow = (m: RelayMatch) => {
    for (const c of m.conns) if (c) send(c, { t: 'error', code: 'noshow' });
    drop(m);
    events.noshow(m.id);
    log(`match ${m.id} no-show`);
  };

  const join = (c: RelayConn, ticket: unknown) => {
    const t = verifyTicket(secret, ticket);
    if (!t || c.rm) return send(c, { t: 'error', code: 'ticket' });
    let m = matches.get(t.m);
    if (!m) {
      const bots = Array.isArray(t.bots) ? t.bots.filter((x) => Number.isInteger(x) && x >= 0 && x < t.players.length) : [];
      m = { id: t.m, mode: t.mode, friendly: !!t.friendly, seed: t.seed, cards: t.players, bots, driver: t.driver ?? -1, skill: t.skill ?? 50, conns: t.players.map(() => null), started: false, desynced: false, sums: new Map(), timer: null };
      const mm = m;
      m.timer = setTimeout(() => noshow(mm), JOIN_WINDOW_MS);
      m.timer.unref?.();
      matches.set(m.id, m);
    }
    const held = m.conns[t.s];
    if (m.started || (held && held !== c && held.ws.readyState === WebSocket.OPEN)) return send(c, { t: 'error', code: 'ticket' });
    m.conns[t.s] = c;
    c.rm = m;
    c.seat = t.s;
    if (!m.conns.every((x, s) => m!.bots.includes(s) || (x && x.ws.readyState === WebSocket.OPEN))) return;
    // Everyone is here: start together.
    if (m.timer) clearTimeout(m.timer);
    m.timer = null;
    m.started = true;
    stats.matches++;
    const cards = m.cards;
    const extra = m.bots.length ? { bots: m.bots, driver: m.driver, skill: m.skill } : {};
    m.conns.forEach((x, seat) => {
      if (x) send(x, { t: 'start', seat, seed: m!.seed, matchId: m!.id, mode: m!.mode, friendly: m!.friendly, players: cards, opponent: cards[seat ^ 1], ...extra });
    });
    log(`match ${m.id} (${m.mode}${m.friendly ? ', friendly' : ''}) started`);
  };

  /** The socket left its match (closed, or said so). */
  const leave = (c: RelayConn) => {
    const m = c.rm;
    if (!m) return;
    c.rm = null;
    if (!m.started) {
      m.conns[c.seat] = null;
      if (m.conns.every((x) => !x)) {
        drop(m);
        events.noshow(m.id);
      }
      return;
    }
    for (const other of m.conns) {
      if (!other || other === c || other.rm !== m) continue;
      if (m.mode === '1v1') send(other, { t: 'opponentLeft' });
      else send(other, { t: 'playerLeft', seat: c.seat });
    }
    drop(m);
    events.left(m.id, c.seat);
  };

  const binary = (c: RelayConn, buf: Buffer) => {
    const m = c.rm;
    if (!m || !m.started) return;
    const type = buf[0];
    if ((type === Bin.INPUT && buf.length === INPUT_BYTES) || (type === Bin.BOT_INPUT && buf.length === RELAY_BYTES)) {
      let seat = c.seat;
      if (type === Bin.BOT_INPUT) {
        // Only the driver may speak for computer seats.
        seat = buf[INPUT_BYTES];
        if (c.seat !== m.driver || !m.bots.includes(seat)) return;
      }
      // A fresh buffer per message: ws hands it to the socket without copying, and a
      // congested socket keeps it queued, so a shared buffer would be overwritten
      // by the next input before it goes out (wrong inputs, desyncs under load).
      const relay = Buffer.allocUnsafe(RELAY_BYTES);
      buf.copy(relay, 0, 0, INPUT_BYTES);
      relay[0] = Bin.INPUT;
      relay[INPUT_BYTES] = seat;
      for (const other of m.conns) {
        if (other && other !== c && other.ws.readyState === WebSocket.OPEN) {
          other.ws.send(relay, { binary: true });
          stats.relayed++;
        }
      }
    } else if (type === Bin.CHECKSUM && buf.length === CHECKSUM_BYTES) {
      const tick = readU32(buf, 1);
      const hash = readU32(buf, 5);
      const prev = m.sums.get(tick);
      if (!prev) {
        m.sums.set(tick, { hash, n: 1 });
        if (m.sums.size > 64) m.sums.delete(m.sums.keys().next().value as number);
        return;
      }
      prev.n++;
      if (prev.n >= m.conns.length - m.bots.length) m.sums.delete(tick);
      if (prev.hash !== hash && !m.desynced) {
        m.desynced = true;
        stats.desyncs++;
        log(`match ${m.id} DESYNC at tick ${tick}`);
        for (const q of m.conns) if (q) send(q, { t: 'desync', tick });
        events.desync(m.id);
      }
    }
  };

  /** Quick chat: forwarded to everyone else in the match, at most one per EMOTE_GAP_MS. */
  const emote = (c: RelayConn, e: unknown, as?: unknown) => {
    const m = c.rm;
    if (!m || !m.started || !Number.isInteger(e) || (e as number) < 0 || (e as number) > MAX_EMOTE) return;
    // The driver also speaks for its computer seats (their own pace, no flood guard).
    const bot = Number.isInteger(as) && c.seat === m.driver && m.bots.includes(as as number);
    if (!bot) {
      const now = Date.now();
      if (c.emoteAt !== undefined && now - c.emoteAt < EMOTE_GAP_MS) return;
      c.emoteAt = now;
    }
    const seat = bot ? (as as number) : c.seat;
    for (const other of m.conns) if (other && other !== c) send(other, { t: 'emote', seat, e: e as number });
  };

  const close = () => {
    for (const m of [...matches.values()]) drop(m);
  };

  return { join, leave, binary, emote, close, matches };
}
