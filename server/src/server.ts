import { randomBytes, randomInt } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import {
  Bin,
  CHECKSUM_BYTES,
  INPUT_BYTES,
  PROTOCOL_VERSION,
  RELAY_BYTES,
  readU32,
  type CardMsg,
  type ClientMsg,
  type MatchMode,
  type PlayerCard,
  type RoomKind,
  type ServerMsg,
} from '../../client/assets/scripts/net/protocol';
import { Ranking } from './ranking';

/**
 * Match server: matchmaking (1v1, 2v2, private rooms) + input relay + desync
 * detection.
 *
 * The simulation runs on the clients (rollback). The server never simulates
 * per tick, so one small VM can host thousands of concurrent matches. Inputs
 * are forwarded the moment they arrive, stamped with the sender's seat.
 */

interface Player {
  readonly ws: WebSocket;
  match: Match | null;
  seat: number;
  card: PlayerCard;
  alive: boolean;
  room: Room | null;
  /** Friendly rooms: 0 left team, 1 right team. */
  team: 0 | 1;
  /** Signed-in ranking id (null = not signed in, never rated). */
  id: string | null;
}

interface Match {
  readonly id: string;
  readonly mode: MatchMode;
  /** Indexed by seat. */
  readonly players: Player[];
  /** tick -> first reported hash and how many peers reported it. */
  readonly sums: Map<number, { hash: number; n: number }>;
  desynced: boolean;
  /** Friendly room matches are never rated. */
  readonly friendly: boolean;
  /** Ranking ids by seat, kept after players leave. */
  readonly ids: (string | null)[];
  /** seat -> winning team that seat reported at the end. */
  readonly reports: Map<number, number>;
  rated: boolean;
}

interface Room {
  readonly code: string;
  readonly kind: RoomKind;
  /** In join order; members[0] is the host. */
  readonly members: Player[];
  /** A party waiting in the 2v2 queue. */
  queued: boolean;
}

/** A 2v2 queue entry: a solo player or a party of two. */
type Unit = Player[];

export interface ServerStats {
  connected: number;
  queued: number;
  matches: number;
  desyncs: number;
  relayed: number;
  rooms: number;
}

export interface MatchServer {
  readonly port: number;
  readonly stats: ServerStats;
  close(): Promise<void>;
}

const ROOM_SIZE: Record<RoomKind, number> = { party: 2, friendly: 4 };

export interface ServerOptions {
  /** SQLite file for rankings (default: in memory). */
  dbFile?: string;
  ranking?: Ranking;
}

export function startServer(port = 3720, log: (msg: string) => void = () => {}, opts: ServerOptions = {}): Promise<MatchServer> {
  const ranking = opts.ranking ?? new Ranking(opts.dbFile ?? ':memory:');
  /** Matches waiting for end-of-match reports (kept a minute after they end). */
  const byId = new Map<string, Match>();
  const wss = new WebSocketServer({ port, perMessageDeflate: false, maxPayload: 2048 });
  const stats: ServerStats = { connected: 0, queued: 0, matches: 0, desyncs: 0, relayed: 0, rooms: 0 };
  let waiting1v1: Player | null = null;
  const waiting2v2: Unit[] = [];
  const rooms = new Map<string, Room>();
  const players = new Set<Player>();
  const relay = Buffer.alloc(RELAY_BYTES);

  const send = (p: Player, m: ServerMsg) => {
    if (p.ws.readyState === WebSocket.OPEN) p.ws.send(JSON.stringify(m));
  };
  const open = (p: Player) => p.ws.readyState === WebSocket.OPEN;

  // ------------------------------------------------------------ matches

  const startMatch = (mode: MatchMode, bySeat: Player[], friendly = false) => {
    const m: Match = { id: randomBytes(6).toString('hex'), mode, players: bySeat, sums: new Map(), desynced: false, friendly, ids: bySeat.map((p) => p.id), reports: new Map(), rated: false };
    byId.set(m.id, m);
    setTimeout(() => byId.delete(m.id), 60 * 60_000).unref();
    const cards = bySeat.map((p) => p.card);
    const seed = randomInt(0x7fffffff);
    bySeat.forEach((p, seat) => {
      p.match = m;
      p.seat = seat;
    });
    stats.matches++;
    bySeat.forEach((p, seat) => send(p, { t: 'start', seat, seed, matchId: m.id, mode, friendly, players: cards, opponent: cards[seat ^ 1] }));
    log(`match ${m.id} (${mode}${friendly ? ', friendly' : ''}) started`);
  };

  /** Rates a match once: winners/losers by team, then tells everyone still online their trophies. */
  const rate = (m: Match, winnerTeam: number) => {
    if (m.rated || m.friendly || m.desynced) return;
    m.rated = true;
    const win: string[] = [];
    const lose: string[] = [];
    m.ids.forEach((id, seat) => {
      if (id) ((seat & 1) === winnerTeam ? win : lose).push(id);
    });
    const now = ranking.record(win, lose);
    for (const p of m.players) if (p.id && now.has(p.id)) send(p, { t: 'rated', trophies: now.get(p.id)! });
    log(`match ${m.id} rated: team ${winnerTeam} won`);
  };

  /** End-of-match reports: rated when every report agrees and both teams reported. */
  const onResult = (p: Player, matchId: string, winner: number) => {
    const m = byId.get(matchId);
    if (!m || (winner !== 0 && winner !== 1)) return;
    const seat = m.players.indexOf(p);
    if (seat < 0 || m.reports.has(seat)) return;
    m.reports.set(seat, winner);
    const teams = new Set([...m.reports.keys()].map((st) => st & 1));
    const winners = new Set(m.reports.values());
    if (teams.size === 2 && winners.size === 1) rate(m, winner);
  };

  const endMatch = (m: Match, leaver: Player | null) => {
    // Leaving a running match (nobody has reported an end yet) forfeits it:
    // the leaver loses, the other team wins, the leaver's 2v2 mate is spared.
    if (leaver && m.reports.size === 0 && !m.rated && !m.friendly && !m.desynced) {
      m.rated = true;
      const win: string[] = [];
      m.ids.forEach((id, seat) => {
        if (id && (seat & 1) !== (leaver.seat & 1)) win.push(id);
      });
      const now = ranking.record(win, leaver.id ? [leaver.id] : []);
      for (const p of m.players) if (p !== leaver && p.id && now.has(p.id)) send(p, { t: 'rated', trophies: now.get(p.id)! });
    }
    for (const p of m.players) {
      if (p !== leaver && p.match === m) {
        if (m.mode === '1v1') send(p, { t: 'opponentLeft' });
        else send(p, { t: 'playerLeft', seat: leaver ? leaver.seat : -1 });
      }
      p.match = null;
    }
    stats.matches--;
  };

  // ------------------------------------------------------------ queues

  const queue1v1 = (p: Player) => {
    const other = waiting1v1;
    if (other && other !== p && open(other) && !other.match) {
      waiting1v1 = null;
      stats.queued--;
      // Random seats so nobody is always on the left.
      startMatch('1v1', randomInt(2) === 1 ? [p, other] : [other, p]);
      return;
    }
    if (waiting1v1 !== p) {
      waiting1v1 = p;
      stats.queued++;
    }
    send(p, { t: 'queued' });
  };

  const dropUnit = (u: Unit) => {
    const i = waiting2v2.indexOf(u);
    if (i < 0) return;
    waiting2v2.splice(i, 1);
    stats.queued -= u.length;
  };

  /** Builds teams from the queue (parties stay together, solos pair up) and starts a match when two exist. */
  const pair2v2 = () => {
    for (const u of [...waiting2v2]) if (!u.every(open)) dropUnit(u);
    const teams: Unit[][] = [];
    let solo: Unit | null = null;
    for (const u of waiting2v2) {
      if (u.length === 2) teams.push([u]);
      else if (solo) {
        teams.push([solo, u]);
        solo = null;
      } else solo = u;
      if (teams.length === 2) break;
    }
    if (teams.length < 2) return;
    for (const team of teams) for (const u of team) dropUnit(u);
    const [ta, tb] = randomInt(2) === 1 ? [teams[1], teams[0]] : [teams[0], teams[1]];
    const a = ta.flat();
    const b = tb.flat();
    for (const p of [...a, ...b]) if (p.room) p.room.queued = false;
    startMatch('2v2', [a[0], b[0], a[1], b[1]]);
  };

  const queue2v2 = (unit: Unit) => {
    if (waiting2v2.some((u) => u.some((p) => unit.includes(p)))) return;
    waiting2v2.push(unit);
    stats.queued += unit.length;
    for (const p of unit) send(p, { t: 'queued' });
    pair2v2();
  };

  const leaveQueues = (p: Player) => {
    if (waiting1v1 === p) {
      waiting1v1 = null;
      stats.queued--;
    }
    const u = waiting2v2.find((x) => x.includes(p));
    if (u) {
      dropUnit(u);
      if (p.room) p.room.queued = false;
    }
  };

  // ------------------------------------------------------------ rooms

  const roomState = (room: Room) => {
    room.members.forEach((p, i) =>
      send(p, {
        t: 'room',
        code: room.code,
        kind: room.kind,
        host: i === 0,
        you: i,
        members: room.members.map((m) => ({ card: m.card, team: m.team })),
      }),
    );
  };

  const newCode = () => {
    for (;;) {
      const c = String(randomInt(10000)).padStart(4, '0');
      if (!rooms.has(c)) return c;
    }
  };

  const leaveRoom = (p: Player) => {
    const room = p.room;
    if (!room) return;
    // A party in the queue leaves it as a whole.
    const u = waiting2v2.find((x) => x.some((q) => room.members.includes(q)));
    if (u) dropUnit(u);
    room.queued = false;
    room.members.splice(room.members.indexOf(p), 1);
    p.room = null;
    if (room.members.length === 0) {
      rooms.delete(room.code);
      stats.rooms--;
    } else roomState(room);
  };

  const createRoom = (p: Player, kind: RoomKind) => {
    leaveRoom(p);
    leaveQueues(p);
    const room: Room = { code: newCode(), kind, members: [p], queued: false };
    rooms.set(room.code, room);
    stats.rooms++;
    p.room = room;
    p.team = 0;
    roomState(room);
  };

  const joinRoom = (p: Player, code: string) => {
    const room = rooms.get(code);
    if (!room) return send(p, { t: 'roomError', code: 'notFound' });
    if (room.members.includes(p)) return roomState(room);
    if (room.members.length >= ROOM_SIZE[room.kind] || room.queued) return send(p, { t: 'roomError', code: 'full' });
    leaveRoom(p);
    leaveQueues(p);
    // Fill the smaller team.
    const left = room.members.filter((m) => m.team === 0).length;
    const right = room.members.length - left;
    p.team = room.kind === 'party' ? 0 : left <= right ? 0 : 1;
    room.members.push(p);
    p.room = room;
    roomState(room);
  };

  const switchTeam = (p: Player) => {
    const room = p.room;
    if (!room || room.kind !== 'friendly') return;
    const to = (1 - p.team) as 0 | 1;
    if (room.members.filter((m) => m.team === to).length >= 2) return send(p, { t: 'roomError', code: 'teams' });
    p.team = to;
    roomState(room);
  };

  const startRoom = (p: Player) => {
    const room = p.room;
    if (!room || room.members[0] !== p || room.queued) return;
    if (!room.members.every(open)) return;
    if (room.kind === 'party') {
      if (room.members.length !== 2) return send(p, { t: 'roomError', code: 'teams' });
      room.queued = true;
      queue2v2([...room.members]);
      return;
    }
    const left = room.members.filter((m) => m.team === 0);
    const right = room.members.filter((m) => m.team === 1);
    if (left.length !== 2 || right.length !== 2) return send(p, { t: 'roomError', code: 'teams' });
    startMatch('2v2', [left[0], right[0], left[1], right[1]], true);
  };

  // ------------------------------------------------------------ traffic

  const onBinary = (p: Player, buf: Buffer) => {
    const m = p.match;
    if (!m) return;
    const type = buf[0];
    if (type === Bin.INPUT && buf.length === INPUT_BYTES) {
      buf.copy(relay, 0, 0, INPUT_BYTES);
      relay[INPUT_BYTES] = p.seat;
      for (const other of m.players) {
        if (other !== p && open(other)) {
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
      if (prev.n >= m.players.length) m.sums.delete(tick);
      if (prev.hash !== hash && !m.desynced) {
        m.desynced = true;
        stats.desyncs++;
        log(`match ${m.id} DESYNC at tick ${tick}`);
        for (const q of m.players) send(q, { t: 'desync', tick });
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
        if (p.match || p.room) break;
        if (msg.mode === '2v2') queue2v2([p]);
        else queue1v1(p);
        break;
      case 'roomCreate':
        if (p.match) break;
        p.card = sanitizeCard(msg);
        createRoom(p, msg.kind === 'friendly' ? 'friendly' : 'party');
        break;
      case 'roomJoin':
        if (p.match) break;
        p.card = sanitizeCard(msg);
        joinRoom(p, typeof msg.code === 'string' ? msg.code.replace(/\D/g, '').slice(0, 4) : '');
        break;
      case 'roomTeam':
        switchTeam(p);
        break;
      case 'roomStart':
        startRoom(p);
        break;
      case 'leave':
        if (p.match) endMatch(p.match, p);
        leaveQueues(p);
        leaveRoom(p);
        break;
      case 'ping':
        send(p, { t: 'pong', c: msg.c });
        break;
      case 'auth': {
        p.card = sanitizeCard(msg);
        const tr = ranking.auth(String(msg.id ?? ''), String(msg.token ?? ''), p.card);
        if (tr === null) send(p, { t: 'authFail' });
        else {
          p.id = String(msg.id);
          send(p, { t: 'authed', trophies: tr });
        }
        break;
      }
      case 'result':
        onResult(p, String(msg.matchId ?? ''), msg.winner);
        break;
      case 'board': {
        const period = msg.period === 'week' || msg.period === 'month' ? msg.period : 'all';
        const b = ranking.board(period, p.id);
        send(p, { t: 'board', period, rows: b.rows, me: b.me });
        break;
      }
      case 'prizes':
        if (p.id) send(p, { t: 'prizes', list: ranking.prizes(p.id) });
        break;
      case 'claim':
        if (p.id && Number.isInteger(msg.pid)) send(p, { t: 'claimed', pid: msg.pid, ok: ranking.claim(p.id, msg.pid) });
        break;
    }
  };

  wss.on('connection', (ws) => {
    const p: Player = { ws, match: null, seat: 0, alive: true, room: null, team: 0, id: null, card: { name: 'Player', trophies: 0, look: 0, lvl: 1 } };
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
      leaveQueues(p);
      leaveRoom(p);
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
            wss.close(() => {
              if (!opts.ranking) ranking.close();
              done();
            });
          }),
      });
    });
  });
}

/** Never trust client text: trim, strip control characters, cap length. */
function sanitizeCard(m: CardMsg): PlayerCard {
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
  const cc = typeof m.cc === 'string' && /^[a-z]{2}$/.test(m.cc) ? m.cc : 'xx';
  return { name, trophies, look, lvl, form, pw, acc: four(m.acc, 20), gear: four(m.gear, 12), kit: Number.isInteger(m.kit) ? Math.max(0, Math.min(6, m.kit as number)) : 0, cc };
}
