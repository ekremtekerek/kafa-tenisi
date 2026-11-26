import { resetMatch } from '../sim/match';
import { createState } from '../sim/state';
import { NetClient } from './client';
import { CHECKSUM_EVERY } from './protocol';
import { RollbackSession } from './rollback';

export type OnlineStatus = 'connecting' | 'queued' | 'playing' | 'opponentLeft' | 'desync' | 'disconnected' | 'failed';

export interface OnlineEvents {
  onStatus(status: OnlineStatus): void;
  /** A match was found: the renderer should switch to `state`. */
  onMatchStart(seat: 0 | 1): void;
}

/**
 * One online 1v1 match: matchmaking, rollback session, desync checks.
 * Engine-independent so it runs in Cocos and in Node tests alike.
 */
export class OnlineMatch {
  readonly state = createState();
  readonly net = new NetClient();
  session: RollbackSession | null = null;
  seat: 0 | 1 = 0;
  status: OnlineStatus = 'connecting';
  private nextChecksum = CHECKSUM_EVERY;
  private readonly events: OnlineEvents;

  constructor(events: OnlineEvents) {
    this.events = events;
  }

  async connect(url: string): Promise<void> {
    this.set('connecting');
    try {
      await this.net.connect(url, {
        onQueued: () => this.set('queued'),
        onStart: (seat) => this.begin(seat),
        onRemoteInput: (t, i) => this.session?.receiveRemote(t, i),
        onOpponentLeft: () => this.set('opponentLeft'),
        onDesync: () => this.set('desync'),
        onClosed: () => {
          if (this.status === 'playing' || this.status === 'queued' || this.status === 'connecting') this.set('disconnected');
        },
      });
      this.net.queue();
    } catch {
      this.set('failed');
    }
  }

  /** Advances one tick with the local input; false while waiting for the peer. */
  advance(localInput: number): boolean {
    const s = this.session;
    if (!s || this.status !== 'playing') return false;
    const ok = s.advance(localInput);
    // Report final (fully confirmed) states only.
    while (this.nextChecksum <= s.tick) {
      const h = s.confirmedChecksum(this.nextChecksum);
      if (h < 0) break;
      this.net.sendChecksum(this.nextChecksum, h);
      this.nextChecksum += CHECKSUM_EVERY;
    }
    return ok;
  }

  close(): void {
    this.net.leave();
    this.net.close();
    this.session = null;
  }

  private begin(seat: 0 | 1): void {
    this.seat = seat;
    resetMatch(this.state);
    this.nextChecksum = CHECKSUM_EVERY;
    this.session = new RollbackSession(this.state, {
      localPlayer: seat,
      send: (t, i) => this.net.sendInput(t, i),
    });
    this.set('playing');
    this.events.onMatchStart(seat);
  }

  private set(s: OnlineStatus): void {
    this.status = s;
    this.events.onStatus(s);
  }
}
