import { randomBytes } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { normalize, resolve, sep } from 'node:path';
import type { AddressInfo } from 'node:net';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { PROTOCOL_VERSION, type Region, type ServerMsg } from '../../client/assets/scripts/net/protocol';
import { createLobby, type LobbyPlayer } from './lobby';
import { createAdmin } from './admin';
import { Ranking } from './ranking';
import { createRelay, type RelayConn, type RelayEvents } from './relay';

/**
 * Kafa Tenisi server. One program, three roles:
 * - 'central': matchmaking, rooms, rankings (SQLite), region choice;
 * - 'relay':   a regional match relay (no database), trusts central's tickets;
 * - 'all':     both in one process (development, and the first deployment).
 *
 * The simulation runs on the phones (rollback); the relay only forwards
 * 6-byte inputs, so one small VM hosts thousands of matches.
 *
 * HTTP on the same port: GET /health; POST /internal/relay (relay -> central
 * events, with the shared secret).
 */

export type Role = 'all' | 'central' | 'relay';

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

export interface ServerOptions {
  role?: Role;
  /** Central: match regions in preference order (default: one, this server). */
  regions?: Region[];
  /** Shared by central and relays to sign tickets and events. */
  secret?: string;
  /** Relay: the central server's http(s) base URL for events. */
  centralUrl?: string;
  /** SQLite file for rankings (default: in memory). */
  dbFile?: string;
  /** Folder served at /ota/ (over-the-air game updates, tools/ota.mjs); unset = off. */
  otaDir?: string;
  /** Password of the owner's player list at /admin (unset = off). */
  adminToken?: string;
  ranking?: Ranking;
  /** Filler matches against computer players after this wait (ms range); null = never. */
  botAfter?: [number, number] | null;
  minBotMatchMs?: number;
  /** Resident computer players on the boards (default 0). */
  residentBots?: number;
  /** New players meet only gentle computer opponents at first. */
  newbies?: boolean;
}

interface Conn extends RelayConn {
  alive: boolean;
  lobby: LobbyPlayer | null;
}

/**
 * Static files for over-the-air updates. Manifests are never cached (phones must
 * see a new version at once); revision folders never change once written.
 */
function serveOta(dir: string, rel: string, res: ServerResponse): void {
  const root = resolve(dir);
  const file = resolve(root, normalize(decodeURIComponent(rel.split('?')[0])));
  if (!file.startsWith(root + sep)) return void res.writeHead(403).end();
  let size = 0;
  try {
    const st = statSync(file);
    if (!st.isFile()) return void res.writeHead(404).end();
    size = st.size;
  } catch {
    return void res.writeHead(404).end();
  }
  const manifest = file.endsWith('.manifest');
  res.writeHead(200, {
    'content-type': manifest ? 'application/json' : 'application/octet-stream',
    'content-length': size,
    'cache-control': manifest ? 'no-cache' : 'public, max-age=31536000, immutable',
  });
  createReadStream(file).pipe(res);
}
export function startServer(port = 3720, log: (msg: string) => void = () => {}, opts: ServerOptions = {}): Promise<MatchServer> {
  const role = opts.role ?? 'all';
  const secret = opts.secret ?? randomBytes(32).toString('hex');
  const regions = opts.regions?.length ? opts.regions : [{ id: 'eu', url: '' }];
  const stats: ServerStats = { connected: 0, queued: 0, matches: 0, desyncs: 0, relayed: 0, rooms: 0 };

  const ranking = role === 'relay' ? null : (opts.ranking ?? new Ranking(opts.dbFile ?? ':memory:'));
  const lobby = ranking ? createLobby({ regions, secret, ranking, log, botAfter: opts.botAfter, minBotMatchMs: opts.minBotMatchMs, residentBots: opts.residentBots, newbies: opts.newbies }) : null;

  // Relay events go straight to the lobby in one process, else over HTTP.
  const remote = (ev: string) => (matchId: string, seat = -1) => {
    if (!opts.centralUrl) return;
    fetch(`${opts.centralUrl.replace(/\/$/, '')}/internal/relay`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-relay-secret': secret },
      body: JSON.stringify({ ev, matchId, seat }),
    }).catch((e) => log(`event ${ev} to central failed: ${String(e)}`));
  };
  const events: RelayEvents = lobby
    ? lobby.relayEvents
    : { left: remote('left'), desync: (id) => remote('desync')(id), noshow: (id) => remote('noshow')(id) };
  const relay = role === 'central' ? null : createRelay(secret, events, log, stats);

  // Lag watch: how late timers fire (a busy or blocked loop is what players feel as stutter).
  const loop = monitorEventLoopDelay({ resolution: 10 });
  loop.enable();
  const started = Date.now();
  /** Health beyond counters: uptime, memory, event-loop delay (ms) since the last read. */
  const vitals = () => {
    const mem = process.memoryUsage();
    const v = {
      uptimeS: Math.round((Date.now() - started) / 1000),
      rssMB: Math.round(mem.rss / 1048576),
      heapMB: Math.round(mem.heapUsed / 1048576),
      lagP50: Math.round(loop.percentile(50) / 1e6),
      lagP99: Math.round(loop.percentile(99) / 1e6),
      lagMax: Math.round(loop.max / 1e6),
    };
    loop.reset();
    return v;
  };

  const syncStats = () => {
    if (lobby) {
      stats.queued = lobby.stats.queued;
      stats.rooms = lobby.stats.rooms;
    }
    return stats;
  };

  // ------------------------------------------------------------ http

  const admin = createAdmin(opts.adminToken, ranking, () => ({ ...syncStats() }));
  const http = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (admin(req, res)) return;
    if (req.method === 'GET' && (req.url === '/health' || req.url === '/')) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, role, ...syncStats(), ...vitals() }));
      return;
    }
    if (req.method === 'GET' && opts.otaDir && req.url?.startsWith('/ota/')) {
      serveOta(opts.otaDir, req.url.slice(5), res);
      return;
    }
    if (req.method === 'POST' && req.url === '/internal/relay' && lobby) {
      if (req.headers['x-relay-secret'] !== secret) return void res.writeHead(403).end();
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        try {
          const e = JSON.parse(body) as { ev: string; matchId: string; seat: number };
          if (e.ev === 'left') lobby.relayEvents.left(String(e.matchId), Number(e.seat));
          else if (e.ev === 'desync') lobby.relayEvents.desync(String(e.matchId));
          else if (e.ev === 'noshow') lobby.relayEvents.noshow(String(e.matchId));
          res.writeHead(204).end();
        } catch {
          res.writeHead(400).end();
        }
      });
      return;
    }
    res.writeHead(404).end();
  });

  // Cloud saves are the largest messages (a profile, a few KB; capped in the lobby).
  const wss = new WebSocketServer({ server: http, perMessageDeflate: false, maxPayload: 256 * 1024 });
  const conns = new Set<Conn>();

  const send = (c: Conn, m: ServerMsg) => {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(m));
  };

  const onText = (c: Conn, text: string) => {
    let msg: { t: string } & Record<string, unknown>;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (!msg || typeof msg.t !== 'string') return;
    switch (msg.t) {
      case 'hello':
        if (msg.v !== PROTOCOL_VERSION) {
          send(c, { t: 'error', code: 'version' });
          c.ws.close();
          return;
        }
        send(c, { t: 'welcome', v: PROTOCOL_VERSION, ...(lobby ? { regions } : {}) });
        return;
      case 'ping':
        send(c, { t: 'pong', c: Number(msg.c) || 0 });
        return;
      case 'join':
        relay?.join(c, msg.ticket);
        return;
      case 'emote':
        relay?.emote(c, msg.e, msg.seat);
        return;
      case 'leave':
        relay?.leave(c);
        if (c.lobby) lobby!.onMessage(c.lobby, msg);
        return;
    }
    if (lobby) {
      c.lobby ??= lobby.newPlayer(
        (m) => send(c, m),
        () => c.ws.readyState === WebSocket.OPEN,
      );
      lobby.onMessage(c.lobby, msg);
    }
  };

  wss.on('connection', (ws) => {
    const c: Conn = { ws, rm: null, seat: 0, alive: true, lobby: null };
    stats.connected++;
    conns.add(c);
    ws.on('pong', () => (c.alive = true));
    ws.on('message', (data: RawData, isBinary: boolean) => {
      if (isBinary) relay?.binary(c, data as Buffer);
      else onText(c, data.toString());
    });
    ws.on('close', () => {
      stats.connected--;
      conns.delete(c);
      relay?.leave(c);
      if (c.lobby) lobby!.closed(c.lobby);
    });
  });

  // Drop dead connections (phones that lost network without closing).
  const heartbeat = setInterval(() => {
    for (const c of conns) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      c.ws.ping();
    }
  }, 10_000);

  return new Promise((resolve) => {
    http.listen(port, () => {
      const actual = (http.address() as AddressInfo).port;
      resolve({
        port: actual,
        get stats() {
          return syncStats();
        },
        close: () =>
          new Promise<void>((done) => {
            clearInterval(heartbeat);
            loop.disable();
            lobby?.close();
            relay?.close();
            for (const ws of wss.clients) ws.terminate();
            wss.close(() =>
              http.close(() => {
                if (ranking && !opts.ranking) ranking.close();
                done();
              }),
            );
          }),
      });
    });
  });
}

/** REGIONS="eu=,us=wss://us.example.com" -> regions ('' = this server). */
export function parseRegions(v: string | undefined): Region[] {
  if (!v) return [];
  return v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const i = s.indexOf('=');
      return i < 0 ? { id: s, url: '' } : { id: s.slice(0, i).trim(), url: s.slice(i + 1).trim() };
    });
}
