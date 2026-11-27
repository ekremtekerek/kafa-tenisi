import { randomBytes, randomInt } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import {
  Bin,
  CHECKSUM_BYTES,
  INPUT_BYTES,
  PROTOCOL_VERSION,
  readU32,
  type ClientMsg,
  type PlayerCard,
  type ServerMsg,
} from '../../client/assets/scripts/net/protocol';

/**
 * Match server: matchmaking + input relay + desync detection.
 *
 * The simulation runs on the clients (rollback). The server never simulates
 * per tick, so one small VM can host thousands of concurrent matches. Inputs
 * are forwarded as-is (6 bytes) the moment they arrive.
 */

interface Player {
  readonly ws: WebSocket;
  match: Match | null;
  seat: 0 | 1;
  card: PlayerCard;
  alive: boolean;
}

interface Match {
  readonly id: string;
  readonly players: [Player, Player];
  /** tick -> hash reported by the first peer, awaiting the second. */
  readonly sums: Map<number, number>;
  desynced: boolean;
}

export interface ServerStats {
  connected: number;
  queued: number;
  matches: number;
  desyncs: number;
  relayed: number;
}

export interface MatchServer {
  readonly port: number;
  readonly stats: ServerStats;
  close(): Promise<void>;
}

export function startServer(port = 3720, log: (msg: string) => void = () => {}): Promise<MatchServer> {
  const wss = new WebSocketServer({ port, perMessageDeflate: false, maxPayload: 1024 });
  const stats: ServerStats = { connected: 0, queued: 0, matches: 0, desyncs: 0, relayed: 0 };
  let waiting: Player | null = null;
  const players = new Set<Player>();

  const send = (p: Player, m: ServerMsg) => {
    if (p.ws.readyState === WebSocket.OPEN) p.ws.send(JSON.stringify(m));
  };

  const endMatch = (m: Match, leaver: Player | null) => {
    for (const p of m.players) {
      if (p !== leaver && p.match === m) send(p, { t: 'opponentLeft' });
      p.match = null;
    }
    stats.matches--;
  };

  const tryPair = (p: Player) => {
    if (waiting && waiting !== p && waiting.ws.readyState === WebSocket.OPEN && !waiting.match) {
      const other = waiting;
      waiting = null;
      stats.queued--;
      // Random seats so nobody is always on the left.
      const flip = randomInt(2) === 1;
      const a = flip ? p : other;
      const b = flip ? other : p;
      const m: Match = { id: randomBytes(6).toString('hex'), players: [a, b], sums: new Map(), desynced: false };
      a.match = m;
      a.seat = 0;
      b.match = m;
      b.seat = 1;
      stats.matches++;
      const seed = randomInt(0x7fffffff);
      send(a, { t: 'start', seat: 0, seed, matchId: m.id, opponent: b.card });
      send(b, { t: 'start', seat: 1, seed, matchId: m.id, opponent: a.card });
      log(`match ${m.id} started`);
      return;
    }
    if (waiting !== p) {
      waiting = p;
      stats.queued++;
    }
    send(p, { t: 'queued' });
  };

  const onBinary = (p: Player, buf: Buffer) => {
    const m = p.match;
    if (!m) return;
    const type = buf[0];
    if (type === Bin.INPUT && buf.length === INPUT_BYTES) {
      const other = m.players[1 - p.seat];
      if (other.ws.readyState === WebSocket.OPEN) {
        other.ws.send(buf, { binary: true });
        stats.relayed++;
      }
    } else if (type === Bin.CHECKSUM && buf.length === CHECKSUM_BYTES) {
      const tick = readU32(buf, 1);
      const hash = readU32(buf, 5);
      const prev = m.sums.get(tick);
      if (prev === undefined) {
        m.sums.set(tick, hash);
        if (m.sums.size > 64) m.sums.delete(m.sums.keys().next().value as number);
      } else {
        m.sums.delete(tick);
        if (prev !== hash && !m.desynced) {
          m.desynced = true;
          stats.desyncs++;
          log(`match ${m.id} DESYNC at tick ${tick}`);
          for (const q of m.players) send(q, { t: 'desync', tick });
        }
      }
    }
  };

  const onText = (p: Player, text: string) => {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(text) as ClientMsg;
    } catch {
      return;
    }
    switch (msg.t) {
      case 'hello':
        if (msg.v !== PROTOCOL_VERSION) {
          send(p, { t: 'error', code: 'version' });
          p.ws.close();
          return;
        }
        send(p, { t: 'welcome', v: PROTOCOL_VERSION });
        break;
      case 'queue':
        p.card = sanitizeCard(msg);
        if (!p.match) tryPair(p);
        break;
      case 'leave':
        if (p.match) endMatch(p.match, p);
        if (waiting === p) {
          waiting = null;
          stats.queued--;
        }
        break;
      case 'ping':
        send(p, { t: 'pong', c: msg.c });
        break;
    }
  };

  wss.on('connection', (ws) => {
    const p: Player = { ws, match: null, seat: 0, alive: true, card: { name: 'Player', trophies: 0, look: 0, lvl: 1 } };
    stats.connected++;
    players.add(p);
    ws.on('pong', () => (p.alive = true));
    ws.on('message', (data: RawData, isBinary: boolean) => {
      if (isBinary) onBinary(p, data as Buffer);
      else onText(p, data.toString());
    });
    ws.on('close', () => {
      stats.connected--;
      players.delete(p);
      if (waiting === p) {
        waiting = null;
        stats.queued--;
      }
      if (p.match) endMatch(p.match, p);
    });
  });

  // Drop dead connections (phones that lost network without closing).
  const heartbeat = setInterval(() => {
    for (const p of players) {
      if (!p.alive) {
        p.ws.terminate();
        continue;
      }
      p.alive = false;
      p.ws.ping();
    }
  }, 10_000);

  return new Promise((resolve) => {
    wss.on('listening', () => {
      const actual = (wss.address() as AddressInfo).port;
      resolve({
        port: actual,
        stats,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(heartbeat);
            for (const ws of wss.clients) ws.terminate();
            wss.close(() => done());
          }),
      });
    });
  });
}

/** Never trust client text: trim, strip control characters, cap length. */
function sanitizeCard(m: { name?: unknown; trophies?: unknown; look?: unknown; lvl?: unknown; form?: unknown; pw?: unknown; acc?: unknown; gear?: unknown; kit?: unknown }): PlayerCard {
  const raw = typeof m.name === 'string' ? m.name : '';
  const name = [...raw.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()].slice(0, 16).join('') || 'Player';
  const trophies = Number.isFinite(m.trophies) ? Math.max(0, Math.min(1_000_000, Math.floor(m.trophies as number))) : 0;
  const look = Number.isInteger(m.look) ? Math.max(0, Math.min(255, m.look as number)) : 0;
  const lvl = Number.isInteger(m.lvl) ? Math.max(1, Math.min(10, m.lvl as number)) : 1;
  const form = typeof m.form === 'string' ? m.form.replace(/[^WL]/g, '').slice(-5) : '';
  const okPw = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6 ? (v as number) : 0);
  const pw: [number, number] = Array.isArray(m.pw) ? [okPw(m.pw[0]), okPw(m.pw[1])] : [0, 0];
  const four = (v: unknown, max: number): [number, number, number, number] => {
    const a = Array.isArray(v) ? v : [];
    const c = (x: unknown) => (Number.isInteger(x) ? Math.max(0, Math.min(max, x as number)) : 0);
    return [c(a[0]), c(a[1]), c(a[2]), c(a[3])];
  };
  return { name, trophies, look, lvl, form, pw, acc: four(m.acc, 20), gear: four(m.gear, 12), kit: Number.isInteger(m.kit) ? Math.max(0, Math.min(6, m.kit as number)) : 0 };
}
