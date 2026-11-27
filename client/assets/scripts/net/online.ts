import { resetMatch } from '../sim/match';
import { type Stats, statsFor, withBonus } from '../sim/roster';
import { createState } from '../sim/state';
import { NetClient } from './client';
import { CHECKSUM_EVERY, type MatchMode, type PlayerCard, type RoomKind, type RoomMember } from './protocol';
import { RollbackSession } from './rollback';

export type OnlineStatus = 'connecting' | 'queued' | 'room' | 'playing' | 'opponentLeft' | 'playerLeft' | 'desync' | 'disconnected' | 'failed';

export interface RoomInfo {
  code: string;
  kind: RoomKind;
  host: boolean;
  /** My index in `members`. */
  you: number;
  members: RoomMember[];
}

export interface OnlineEvents {
  onStatus(status: OnlineStatus): void;
  /** A match was found: the renderer should switch to `state`. */
  onMatchStart(seat: number, opponent: PlayerCard): void;
  /** Private room changed (members, teams, host). */
  onRoom?(room: RoomInfo): void;
  onRoomError?(code: string): void;
  /** The server's trophy count for this player (after sign-in or a rated match). */
  onTrophies?(trophies: number): void;
}

/** Ranking credentials kept on the phone. */
export interface Identity {
  id: string;
  token: string;
}

/** How to get into a match. */
export type Entry = { queue: MatchMode } | { create: RoomKind } | { join: string };

/**
 * One online match (1v1 or 2v2): matchmaking or a private room, rollback
 * session, desync checks. Engine-independent so it runs in Cocos and in
 * Node tests alike.
 */
export class OnlineMatch {
  readonly state = createState();
  readonly net = new NetClient();
  session: RollbackSession | null = null;
  seat = 0;
  mode: MatchMode = '1v1';
  /** A friendly room match (no trophies). */
  friendly = false;
  status: OnlineStatus = 'connecting';
  /** Cards by seat (2v2: 0 and 2 left team, 1 and 3 right). */
  players: PlayerCard[] = [];
  /** Seat that left a 2v2 match (-1 unknown). */
  leftSeat = -1;
  room: RoomInfo | null = null;
  matchId = '';
  private nextChecksum = CHECKSUM_EVERY;
  private readonly events: OnlineEvents;

  constructor(events: OnlineEvents) {
    this.events = events;
  }

  opponent: PlayerCard = { name: '', trophies: 0, look: 0, lvl: 1 };
  private me: PlayerCard = { name: '', trophies: 0, look: 0, lvl: 1 };

  async connect(url: string, me?: PlayerCard, entry: Entry = { queue: '1v1' }, identity?: Identity): Promise<void> {
    this.set('connecting');
    if (me) this.me = me;
    try {
      await this.net.connect(url, {
        onQueued: () => this.set('queued'),
        onStart: (seat, _seed, id, opponent, mode, players, friendly) => {
          this.matchId = id;
          this.begin(seat, opponent, mode, players, friendly);
        },
        onAuthed: (tr) => this.events.onTrophies?.(tr),
        onRated: (tr) => this.events.onTrophies?.(tr),
        onRemoteInput: (t, i, seat) => this.session?.receiveRemote(t, i, seat),
        onOpponentLeft: () => this.set('opponentLeft'),
        onPlayerLeft: (seat) => {
          this.leftSeat = seat;
          this.set('playerLeft');
        },
        onRoom: (room) => {
          this.room = room;
          if (this.status !== 'playing') this.set('room');
          this.events.onRoom?.(room);
        },
        onRoomError: (code) => this.events.onRoomError?.(code),
        onDesync: () => this.set('desync'),
        onClosed: () => {
          if (this.status === 'playing' || this.status === 'queued' || this.status === 'connecting' || this.status === 'room') this.set('disconnected');
        },
      });
      // Signed in first, so the match can be rated.
      if (identity) this.net.auth(identity.id, identity.token, me);
      if ('queue' in entry) this.net.queue(me, entry.queue);
      else if ('create' in entry) this.net.roomCreate(entry.create, me);
      else this.net.roomJoin(entry.join, me);
    } catch {
      this.set('failed');
    }
  }

  /** Friendly room: move to the other team. */
  switchTeam(): void {
    this.net.roomTeam();
  }

  /** Room host: start the friendly match / queue the party. */
  startRoom(): void {
    this.net.roomStart();
  }

  /** Advances one tick with the local input; false while waiting for a peer. */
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

  /** Match over: tell the server which team won (rated when both teams agree). */
  reportResult(winnerTeam: number): void {
    if (this.matchId) this.net.result(this.matchId, winnerTeam);
  }

  close(): void {
    this.net.leave();
    this.net.close();
    this.session = null;
  }

  private begin(seat: number, opponent: PlayerCard, mode: MatchMode, players: PlayerCard[], friendly: boolean): void {
    this.seat = seat;
    this.mode = mode;
    this.friendly = friendly;
    this.opponent = opponent;
    // Servers before 2v2 sent only the opponent: rebuild the 1v1 seat list.
    this.players = players.length ? players : seat === 0 ? [this.me, opponent] : [opponent, this.me];
    const stats = (c: PlayerCard): Stats => {
      const v = c.acc ?? [0, 0, 0, 0];
      return withBonus(statsFor(c.look, c.lvl), { spd: v[0], jmp: v[1], pwr: v[2], size: v[3] });
    };
    const pw = (c: PlayerCard) => c.pw ?? ([0, 0] as [number, number]);
    const [a, b, c, d] = this.players;
    const doubles = mode === '2v2' && this.players.length === 4;
    resetMatch(this.state, stats(a), stats(b), pw(a), pw(b), undefined, doubles ? { stats: [stats(c), stats(d)], loads: [pw(c), pw(d)] } : undefined);
    this.nextChecksum = CHECKSUM_EVERY;
    this.session = new RollbackSession(this.state, {
      localPlayer: seat,
      players: doubles ? 4 : 2,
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
