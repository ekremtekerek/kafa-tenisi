import {
  Bin,
  CHECKSUM_BYTES,
  INPUT_BYTES,
  PROTOCOL_VERSION,
  encodeChecksum,
  encodeInput,
  readU32,
  type ClientMsg,
  type PlayerCard,
  type ServerMsg,
} from './protocol';

export interface NetHandlers {
  onQueued?(): void;
  onStart?(seat: 0 | 1, seed: number, matchId: string, opponent: PlayerCard): void;
  onRemoteInput?(tick: number, input: number): void;
  onOpponentLeft?(): void;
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
  private ws: WebSocket | null = null;
  private readonly inBuf = new Uint8Array(INPUT_BYTES);
  private readonly sumBuf = new Uint8Array(CHECKSUM_BYTES);
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private handlers: NetHandlers = {};

  connect(url: string, handlers: NetHandlers): Promise<void> {
    this.handlers = handlers;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      let opened = false;
      ws.onopen = () => {
        opened = true;
        this.sendJson({ t: 'hello', v: PROTOCOL_VERSION });
        this.pingTimer = setInterval(() => this.sendJson({ t: 'ping', c: Date.now() }), 2000);
        resolve();
      };
      ws.onerror = () => {
        if (!opened) reject(new Error('connect failed'));
      };
      ws.onclose = () => {
        this.stopPing();
        this.handlers.onClosed?.();
      };
      ws.onmessage = (ev: MessageEvent) => this.onMessage(ev.data);
    });
  }

  queue(card?: PlayerCard): void {
    this.sendJson({ t: 'queue', ...card });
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
      if (b[0] === Bin.INPUT && b.length === INPUT_BYTES) this.handlers.onRemoteInput?.(readU32(b, 1), b[5]);
      return;
    }
    let m: ServerMsg;
    try {
      m = JSON.parse(String(data)) as ServerMsg;
    } catch {
      return;
    }
    switch (m.t) {
      case 'queued':
        this.handlers.onQueued?.();
        break;
      case 'start':
        this.handlers.onStart?.(m.seat, m.seed, m.matchId, m.opponent ?? { name: '?', trophies: 0, look: 1, lvl: 1 });
        break;
      case 'opponentLeft':
        this.handlers.onOpponentLeft?.();
        break;
      case 'desync':
        this.handlers.onDesync?.(m.tick);
        break;
      case 'pong': {
        const sample = Date.now() - m.c;
        this.rtt = this.rtt === 0 ? sample : this.rtt * 0.8 + sample * 0.2;
        break;
      }
    }
  }
}
