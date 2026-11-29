import { resetMatch } from '../sim/match';
import { type Stats, statsFor, withBonus } from '../sim/roster';
import { createState } from '../sim/state';
import { type Computers, NetClient, type NetHandlers } from './client';
import { Bot } from '../sim/bot';
import { Ev, S_EVENTS, S_POINT_WINNER } from '../sim/state';
import { levelFor } from './ghost';
import { answer, hello, reactToPoint } from './quickchat';
import { CHECKSUM_EVERY, type MatchMode, type PlayerCard, type RoomKind, type RoomMember } from './protocol';
import { measureRegions } from './regions';
import { GhostSession } from './ghost';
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
  /** Quick chat from another player. */
  onEmote?(seat: number, e: number): void;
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
  /** Central server: matchmaking, rooms, results. */
  readonly net = new NetClient();
  /** Carries the match: the region relay, or `net` itself when central serves it. */
  relay: NetClient = this.net;
  session: RollbackSession | GhostSession | null = null;
  /** Filler match against computer players on this phone (the player is never told). */
  ghost = false;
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
    // What the match connection reports (the relay, or central itself).
    const match: NetHandlers = {
      onStart: (seat, seed, id, opponent, mode, players, friendly, computers) => {
        this.matchId = id;
        this.begin(seat, opponent, mode, players, friendly, undefined, computers && computers.driver === seat ? { ...computers, seed } : undefined);
      },
      onRemoteInput: (t, i, seat) => this.session?.receiveRemote(t, i, seat),
      onOpponentLeft: () => this.set('opponentLeft'),
      onEmote: (seat, e) => {
        this.events.onEmote?.(seat, e);
        // A mate's taunt may get an answer from the computer side.
        if (this.driven && !this.driven.seats.includes(seat)) this.botSay(answer(e), 0.8 + Math.random() * 1.2);
      },
      onPlayerLeft: (seat) => {
        this.leftSeat = seat;
        this.set('playerLeft');
      },
      onDesync: () => this.set('desync'),
      // 'noshow' (someone never reached the match) or a refused ticket.
      onError: () => {
        if (this.status !== 'playing') this.set('failed');
      },
    };
    try {
      await this.net.connect(url, {
        ...match,
        onQueued: () => this.set('queued'),
        onBot: (b) => {
          this.matchId = b.matchId;
          this.begin(b.seat, b.players[b.seat ^ 1], b.mode, b.players, false, { skill: b.skill, seed: b.seed });
        },
        onAssign: (relayUrl, ticket, id) => void this.goToRelay(relayUrl, ticket, id, match),
        onAuthed: (tr) => this.events.onTrophies?.(tr),
        onRated: (tr) => this.events.onTrophies?.(tr),
        onRoom: (room) => {
          this.room = room;
          if (this.status !== 'playing') this.set('room');
          this.events.onRoom?.(room);
        },
        onRoomError: (code) => this.events.onRoomError?.(code),
        onClosed: () => {
          // A match on its own relay (or on this phone) goes on without the lobby.
          if (this.status === 'playing' && (this.relay !== this.net || this.ghost)) return;
          if (this.status === 'playing' || this.status === 'queued' || this.status === 'connecting' || this.status === 'room') this.set('disconnected');
        },
      });
      // Signed in first, so the match can be rated.
      this.identity = identity ?? null;
      this.url = url;
      if (identity) this.net.auth(identity.id, identity.token, me);
      // Region round trips go with the request so the match is played close to everyone.
      const pings = await measureRegions(this.net.regions, this.net);
      if (this.closed) return;
      if ('queue' in entry) this.net.queue(me, entry.queue, pings);
      else if ('create' in entry) this.net.roomCreate(entry.create, me, pings);
      else this.net.roomJoin(entry.join, me, pings);
    } catch {
      this.set('failed');
    }
  }

  private closed = false;
  /** This phone drives the computer seats of a party-vs-computer match. */
  private driven: { seats: number[]; bots: Bot[]; lastTick: number } | null = null;
  private readonly chatTimers: ReturnType<typeof setTimeout>[] = [];

  /** A computer seat says something (to everyone, and here). */
  private botSay(e: number, delayS: number): void {
    const d = this.driven;
    if (e < 0 || !d) return;
    const seat = d.seats[Math.floor(Math.random() * d.seats.length)];
    this.chatTimers.push(
      setTimeout(() => {
        if (this.status !== 'playing') return;
        this.relay.emote(e, seat);
        this.events.onEmote?.(seat, e);
      }, delayS * 1000),
    );
  }
  private identity: Identity | null = null;
  private url = '';

  /** Central found the match: enter it on the assigned relay. */
  private async goToRelay(url: string, ticket: string, matchId: string, handlers: NetHandlers): Promise<void> {
    this.matchId = matchId;
    if (!url) {
      this.relay = this.net;
      this.net.join(ticket);
      return;
    }
    const relay = new NetClient();
    this.relay = relay;
    try {
      await relay.connect(url, {
        ...handlers,
        onClosed: () => {
          if (this.relay === relay && this.status === 'playing') this.set('disconnected');
        },
      });
      if (this.closed || this.relay !== relay) return relay.close();
      relay.join(ticket);
    } catch {
      if (this.relay === relay) this.set('failed');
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
    const d = this.driven;
    if (d && s instanceof RollbackSession) {
      // Computer seats decide on this phone and go to everyone like a player's input.
      const t = s.tick + s.inputDelay;
      if (t > d.lastTick) {
        d.lastTick = t;
        d.seats.forEach((seat, i) => {
          const input = d.bots[i].think(this.state);
          s.receiveRemote(t, input, seat);
          this.relay.sendBotInput(t, input, seat);
        });
      }
    }
    const ok = s.advance(localInput);
    if (d && this.state[S_EVENTS] & Ev.POINT) this.botSay(reactToPoint((this.state[S_POINT_WINNER] & 1) === (d.seats[0] & 1)), 0.7 + Math.random() * 0.8);
    // Report final (fully confirmed) states only.
    while (this.nextChecksum <= s.tick) {
      const h = s.confirmedChecksum(this.nextChecksum);
      if (h < 0) break;
      this.relay.sendChecksum(this.nextChecksum, h);
      this.nextChecksum += CHECKSUM_EVERY;
    }
    return ok;
  }

  /** Quick chat to the other players of this match. */
  sendEmote(e: number): void {
    if (this.status !== 'playing') return;
    if (this.session instanceof GhostSession) this.session.heard(e);
    else {
      this.relay.emote(e);
      if (this.driven) this.botSay(answer(e), 0.8 + Math.random() * 1.2);
    }
  }

  /** Match over: tell the server which team won (rated when both teams agree). */
  reportResult(winnerTeam: number): void {
    if (!this.matchId) return;
    if (this.net.isOpen()) {
      this.net.result(this.matchId, winnerTeam);
      return;
    }
    // The lobby connection dropped during the match: report on a fresh one.
    const id = this.identity;
    if (!id || !this.url) return;
    const nc = new NetClient();
    const matchId = this.matchId;
    nc.connect(this.url, {})
      .then(() => {
        nc.auth(id.id, id.token, this.me);
        nc.result(matchId, winnerTeam);
        setTimeout(() => nc.close(), 3000);
      })
      .catch(() => nc.close());
  }

  close(): void {
    this.closed = true;
    if (this.session instanceof GhostSession) this.session.close();
    for (const t of this.chatTimers) clearTimeout(t);
    this.chatTimers.length = 0;
    this.driven = null;
    if (this.relay !== this.net) {
      this.relay.leave();
      this.relay.close();
    }
    this.net.leave();
    this.net.close();
    this.session = null;
  }

  private begin(seat: number, opponent: PlayerCard, mode: MatchMode, players: PlayerCard[], friendly: boolean, ghost?: { skill: number; seed: number }, drive?: Computers & { seed: number }): void {
    this.ghost = !!ghost;
    this.driven = drive
      ? { seats: drive.bots, bots: drive.bots.map((p) => new Bot(p, levelFor(drive.skill), (drive.seed ^ (p * 0x9e3779b1)) | 0)), lastTick: -1 }
      : null;
    if (this.driven) this.botSay(hello(), 1.5 + Math.random() * 2);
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
    this.session = ghost
      ? new GhostSession(this.state, { seat, players: doubles ? 4 : 2, skill: ghost.skill, seed: ghost.seed, emote: (s, e) => this.events.onEmote?.(s, e) })
      : new RollbackSession(this.state, {
          localPlayer: seat,
          players: doubles ? 4 : 2,
          send: (t, i) => this.relay.sendInput(t, i),
        });
    this.set('playing');
    this.events.onMatchStart(seat, opponent);
  }

  private set(s: OnlineStatus): void {
    this.status = s;
    this.events.onStatus(s);
  }
}
