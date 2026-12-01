import {
  Bin,
  CHECKSUM_BYTES,
  INPUT_BYTES,
  PROTOCOL_VERSION,
  RELAY_BYTES,
  encodeChecksum,
  encodeInput,
  readU32,
  type ClientMsg,
  type BoardPeriod,
  type BoardRow,
  type MatchMode,
  type MonthlyPrize,
  type NameResult,
  type Pings,
  type Region,
  type PlayerCard,
  type RoomKind,
  type RoomMember,
  type ServerMsg,
} from './protocol';

/** Computer seats of a match against a party, driven by the player in seat `driver`. */
export interface Computers {
  bots: number[];
  driver: number;
  skill: number;
}

export interface NetHandlers {
  /** Central: a match is ready on this relay (url '' = this same server). */
  onAssign?(url: string, ticket: string, matchId: string): void;
  /** Server error (e.g. 'noshow': not everyone reached the match). */
  onError?(code: string): void;
  onQueued?(): void;
  onStart?(seat: number, seed: number, matchId: string, opponent: PlayerCard, mode: MatchMode, players: PlayerCard[], friendly: boolean, computers?: Computers): void;
  onRemoteInput?(tick: number, input: number, seat: number): void;
  onOpponentLeft?(): void;
  /** A filler match against computer players (see protocol 'bot'). */
  onBot?(m: { matchId: string; seat: number; seed: number; mode: MatchMode; players: PlayerCard[]; skill: number }): void;
  /** Quick chat from another player. */
  onEmote?(seat: number, e: number): void;
  /** 2v2: someone left (the match is over). */
  onPlayerLeft?(seat: number): void;
  onRoom?(room: { code: string; kind: RoomKind; host: boolean; you: number; members: RoomMember[] }): void;
  onRoomError?(code: string): void;
  /** Rankings: signed in (server trophies), refused, a rated result, a board, prizes. */
  onAuthed?(trophies: number): void;
  onAuthFail?(): void;
  onRated?(trophies: number): void;
  onBoard?(period: BoardPeriod, rows: BoardRow[], me: { rank: number; points: number }): void;
  onPrizes?(list: MonthlyPrize[]): void;
  onClaimed?(pid: number, ok: boolean): void;
  /** Cloud save replies. */
  onSaved?(rev: number, ok: boolean): void;
  onLoaded?(rev: number, data: string | null): void;
  onTransferCode?(code: string): void;
  onRedeemed?(id: string, token: string): void;
  onRedeemFail?(code: string): void;
  onDeleted?(ok: boolean): void;
  onNameResult?(r: NameResult): void;
  onDesync?(tick: number): void;
  onClosed?(): void;
}

/**
 * Thin match-server connection over the standard WebSocket API (browser,
 * Cocos native with the websocket module, and Node >= 22 all provide it).
 * Send buffers are reused: the hot path allocates nothing.
 */
export class NetClient {
  /** Smoothed round-trip time in ms (EWMA), 0 until measured. */
  rtt = 0;
  /** Match regions the central server listed in its welcome (empty for a relay). */
  regions: Region[] = [];
  private pongWait = new Map<number, (ms: number) => void>();
  private ws: WebSocket | null = null;
  private readonly inBuf = new Uint8Array(INPUT_BYTES);
  private readonly sumBuf = new Uint8Array(CHECKSUM_BYTES);
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private handlers: NetHandlers = {};

  /** Resolves once the server welcomed us (same protocol version). */
  connect(url: string, handlers: NetHandlers): Promise<void> {
    this.handlers = handlers;
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch (e) {
        reject(e);
        return;
      }
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      let welcomed = false;
      this.welcomed = () => {
        welcomed = true;
        this.pingTimer = setInterval(() => this.sendJson({ t: 'ping', c: Date.now() }), 2000);
        resolve();
      };
      ws.onopen = () => this.sendJson({ t: 'hello', v: PROTOCOL_VERSION });
      ws.onerror = () => {
        if (!welcomed) reject(new Error('connect failed'));
      };
      ws.onclose = () => {
        this.stopPing();
        if (!welcomed) reject(new Error('closed'));
        else this.handlers.onClosed?.();
      };
      ws.onmessage = (ev: MessageEvent) => this.onMessage(ev.data);
    });
  }

  private welcomed: (() => void) | null = null;

  /** One round trip in ms (rejects after `timeoutMs`). */
  pingOnce(timeoutMs = 2000): Promise<number> {
    return new Promise((resolve, reject) => {
      const c = Date.now() + Math.random();
      const timer = setTimeout(() => {
        this.pongWait.delete(c);
        reject(new Error('timeout'));
      }, timeoutMs);
      this.pongWait.set(c, (ms) => {
        clearTimeout(timer);
        resolve(ms);
      });
      this.sendJson({ t: 'ping', c });
    });
  }

  /** Relay: enter the match the central server assigned. */
  join(ticket: string): void {
    this.sendJson({ t: 'join', ticket });
  }

  queue(card?: PlayerCard, mode: MatchMode = '1v1', pings?: Pings): void {
    this.sendJson({ t: 'queue', mode, pings, ...card });
  }

  roomCreate(kind: RoomKind, card?: PlayerCard, pings?: Pings): void {
    this.sendJson({ t: 'roomCreate', kind, pings, ...card });
  }

  roomJoin(code: string, card?: PlayerCard, pings?: Pings): void {
    this.sendJson({ t: 'roomJoin', code, pings, ...card });
  }

  roomTeam(): void {
    this.sendJson({ t: 'roomTeam' });
  }

  roomStart(): void {
    this.sendJson({ t: 'roomStart' });
  }

  /** Signs in for rankings (send before queueing so the match is rated). */
  auth(id: string, token: string, card?: PlayerCard): void {
    this.sendJson({ t: 'auth', id, token, ...card });
  }

  /** Match over: which team this client saw win. */
  result(matchId: string, winner: number): void {
    this.sendJson({ t: 'result', matchId, winner });
  }

  board(period: BoardPeriod): void {
    this.sendJson({ t: 'board', period });
  }

  prizes(): void {
    this.sendJson({ t: 'prizes' });
  }

  claim(pid: number): void {
    this.sendJson({ t: 'claim', pid });
  }

  /** Quick chat; the driver of computer seats may speak as one (`seat`). */
  emote(e: number, seat?: number): void {
    this.sendJson(seat === undefined ? { t: 'emote', e } : { t: 'emote', e, seat });
  }

  /** Driver of computer seats: one of their inputs. */
  sendBotInput(tick: number, input: number, seat: number): void {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const b = this.botBuf;
    encodeInput(b, tick, input);
    b[0] = Bin.BOT_INPUT;
    b[INPUT_BYTES] = seat;
    ws.send(b);
  }

  private readonly botBuf = new Uint8Array(RELAY_BYTES);

  /** Any control message (cloud save calls). */
  send(m: ClientMsg): void {
    this.sendJson(m);
  }

  leave(): void {
    this.sendJson({ t: 'leave' });
  }

  close(): void {
    this.stopPing();
    this.ws?.close();
    this.ws = null;
  }

  sendInput(tick: number, input: number): void {
    const ws = this.ws;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(encodeInput(this.inBuf, tick, input));
  }

  sendChecksum(tick: number, hash: number): void {
    const ws = this.ws;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(encodeChecksum(this.sumBuf, tick, hash));
  }

  isOpen(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  private sendJson(m: ClientMsg): void {
    const ws = this.ws;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  }

  private stopPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  private onMessage(data: unknown): void {
    if (data instanceof ArrayBuffer) {
      const b = new Uint8Array(data);
      if (b[0] === Bin.INPUT && b.length === RELAY_BYTES) this.handlers.onRemoteInput?.(readU32(b, 1), b[5], b[6]);
      return;
    }
    let m: ServerMsg;
    try {
      m = JSON.parse(String(data)) as ServerMsg;
    } catch {
      return;
    }
    switch (m.t) {
      case 'welcome':
        this.regions = Array.isArray(m.regions) ? m.regions : [];
        this.welcomed?.();
        this.welcomed = null;
        break;
      case 'assign':
        this.handlers.onAssign?.(m.url, m.ticket, m.matchId);
        break;
      case 'error':
        this.handlers.onError?.(m.code);
        break;
      case 'queued':
        this.handlers.onQueued?.();
        break;
      case 'start':
        this.handlers.onStart?.(m.seat, m.seed, m.matchId, m.opponent ?? { name: '?', trophies: 0, look: 1, lvl: 1 }, m.mode ?? '1v1', m.players ?? [], !!m.friendly, Array.isArray(m.bots) && m.bots.length ? { bots: m.bots, driver: m.driver ?? -1, skill: m.skill ?? 50 } : undefined);
        break;
      case 'emote':
        this.handlers.onEmote?.(m.seat, m.e);
        break;
      case 'bot':
        this.handlers.onBot?.(m);
        break;
      case 'opponentLeft':
        this.handlers.onOpponentLeft?.();
        break;
      case 'playerLeft':
        this.handlers.onPlayerLeft?.(m.seat);
        break;
      case 'room':
        this.handlers.onRoom?.(m);
        break;
      case 'roomError':
        this.handlers.onRoomError?.(m.code);
        break;
      case 'authed':
        this.handlers.onAuthed?.(m.trophies);
        break;
      case 'authFail':
        this.handlers.onAuthFail?.();
        break;
      case 'rated':
        this.handlers.onRated?.(m.trophies);
        break;
      case 'board':
        this.handlers.onBoard?.(m.period, m.rows, m.me);
        break;
      case 'prizes':
        this.handlers.onPrizes?.(m.list);
        break;
      case 'claimed':
        this.handlers.onClaimed?.(m.pid, m.ok);
        break;
      case 'saved':
        this.handlers.onSaved?.(m.rev, m.ok);
        break;
      case 'loaded':
        this.handlers.onLoaded?.(m.rev, m.data);
        break;
      case 'transferCode':
        this.handlers.onTransferCode?.(m.code);
        break;
      case 'redeemed':
        this.handlers.onRedeemed?.(m.id, m.token);
        break;
      case 'redeemFail':
        this.handlers.onRedeemFail?.(m.code);
        break;
      case 'deleted':
        this.handlers.onDeleted?.(m.ok);
        break;
      case 'nameResult':
        this.handlers.onNameResult?.({ ok: m.ok, name: m.name, reason: m.reason, suggestions: m.suggestions ?? [] });
        break;
      case 'desync':
        this.handlers.onDesync?.(m.tick);
        break;
      case 'pong': {
        const sample = Date.now() - m.c;
        const w = this.pongWait.get(m.c);
        if (w) {
          this.pongWait.delete(m.c);
          w(sample);
          break;
        }
        this.rtt = this.rtt === 0 ? sample : this.rtt * 0.8 + sample * 0.2;
        break;
      }
    }
  }
}
