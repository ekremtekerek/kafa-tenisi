import { resetMatch } from '../sim/match';
import { statsFor, withBonus } from '../sim/roster';
import { createState } from '../sim/state';
import { NetClient } from './client';
import { CHECKSUM_EVERY, type PlayerCard } from './protocol';
import { RollbackSession } from './rollback';

export type OnlineStatus = 'connecting' | 'queued' | 'playing' | 'opponentLeft' | 'desync' | 'disconnected' | 'failed';

export interface OnlineEvents {
  onStatus(status: OnlineStatus): void;
  /** A match was found: the renderer should switch to `state`. */
  onMatchStart(seat: 0 | 1, opponent: PlayerCard): void;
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

  opponent: PlayerCard = { name: '', trophies: 0, look: 0, lvl: 1 };
  private me: PlayerCard = { name: '', trophies: 0, look: 0, lvl: 1 };

  async connect(url: string, me?: PlayerCard): Promise<void> {
    this.set('connecting');
    if (me) this.me = me;
    try {
      await this.net.connect(url, {
        onQueued: () => this.set('queued'),
        onStart: (seat, _seed, _id, opponent) => this.begin(seat, opponent),
        onRemoteInput: (t, i) => this.session?.receiveRemote(t, i),
        onOpponentLeft: () => this.set('opponentLeft'),
        onDesync: () => this.set('desync'),
        onClosed: () => {
          if (this.status === 'playing' || this.status === 'queued' || this.status === 'connecting') this.set('disconnected');
        },
      });
      this.net.queue(me);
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

  private begin(seat: 0 | 1, opponent: PlayerCard): void {
    this.seat = seat;
    this.opponent = opponent;
    const a = seat === 0 ? this.me : opponent;
    const b = seat === 0 ? opponent : this.me;
    const bonus = (c: PlayerCard) => {
      const v = c.acc ?? [0, 0, 0, 0];
      return { spd: v[0], jmp: v[1], pwr: v[2], size: v[3] };
    };
    resetMatch(this.state, withBonus(statsFor(a.look, a.lvl), bonus(a)), withBonus(statsFor(b.look, b.lvl), bonus(b)), a.pw ?? [0, 0], b.pw ?? [0, 0]);
    this.nextChecksum = CHECKSUM_EVERY;
    this.session = new RollbackSession(this.state, {
      localPlayer: seat,
      send: (t, i) => this.net.sendInput(t, i),
    });
    this.set('playing');
    this.events.onMatchStart(seat, opponent);
  }

  private set(s: OnlineStatus): void {
    this.status = s;
    this.events.onStatus(s);
  }
}
