/**
 * Wire protocol shared by the game client and the match server.
 *
 * Hot path (60 msg/s per player) is binary and tiny:
 *   INPUT    [u8 type=1][u32 tick][u8 input]           6 bytes (client -> server)
 *   INPUT    [u8 type=1][u32 tick][u8 input][u8 seat] 7 bytes (server -> clients;
 *            the server stamps the sender's seat, clients never claim one)
 *   CHECKSUM [u8 type=2][u32 tick][u32 hash]           9 bytes
 * Control messages are rare and use JSON text frames.
 */

export const PROTOCOL_VERSION = 5;

export const Bin = {
  INPUT: 1,
  CHECKSUM: 2,
  /** From the driver of computer seats: [u8 3][u32 tick][u8 input][u8 seat] (relayed as INPUT). */
  BOT_INPUT: 3,
} as const;

export const INPUT_BYTES = 6;
export const RELAY_BYTES = 7;
export const CHECKSUM_BYTES = 9;
/** Peers exchange a state hash every this many ticks to detect desyncs. */
export const CHECKSUM_EVERY = 60;
/** Emote ids are 0..MAX_EMOTE; the relay drops faster senders (EMOTE_GAP_MS). */
export const MAX_EMOTE = 31;
export const EMOTE_GAP_MS = 1200;

/** What a player shows to the opponent (VS screen, scoreboard). */
export interface PlayerCard {
  name: string;
  trophies: number;
  look: number;
  /** Level of the chosen character (1..MAX_LEVEL): stats come from look + lvl. */
  lvl: number;
  /** Last results shown on the VS screen: up to 5 of "W"/"L". */
  form?: string;
  /** Equipped super powers (sim/powers.ts ids). */
  pw?: [number, number];
  /** Accessory stat bonus [spd, jmp, pwr, size] (validated on the server). */
  acc?: [number, number, number, number];
  /** Accessory looks [glasses, trail, shoefx, celebrate] (variants, 0 = none). */
  gear?: [number, number, number, number];
  /** Kit colour variant (0 = original). */
  kit?: number;
  /** Country (ISO 3166 alpha-2, lower case; 'xx' unknown) for the flag. */
  cc?: string;
}

export type BoardPeriod = 'week' | 'month' | 'all';

export interface BoardRow {
  rank: number;
  name: string;
  cc: string;
  look: number;
  /** Points of the period (all time: trophies). */
  points: number;
  /** All-time trophies (for the league badge). */
  trophies: number;
  /** This row is the asker. */
  me: boolean;
}

/** Answer to a nickname claim. */
export interface NameResult {
  ok: boolean;
  name: string;
  reason?: 'taken' | 'invalid';
  suggestions: string[];
}

/** A month-end ranking prize waiting to be collected. */
export interface MonthlyPrize {
  pid: number;
  /** 'm2026-11' */
  period: string;
  rank: number;
  gems: number;
  pack: number;
}

/**
 * A match region. The central server (matchmaking, rooms, rankings) lists them;
 * matches are played on the region's relay. url '' = the central server itself.
 */
export interface Region {
  id: string;
  url: string;
}

/** Measured round trip (ms) per region id, sent with every matchmaking request. */
export type Pings = Record<string, number>;

/** 1v1 or 2v2 (seats 0 and 2 play left, 1 and 3 right). */
export type MatchMode = '1v1' | '2v2';

/**
 * A private room joined with a 4-digit code:
 * - 'party': you and a friend form a team, then queue together for 2v2;
 * - 'friendly': four friends, two teams, a match among themselves.
 */
export type RoomKind = 'party' | 'friendly';

export interface RoomMember {
  card: PlayerCard;
  /** 0 = left team, 1 = right team (friendly rooms). */
  team: 0 | 1;
}

/** Card fields as sent by a client (validated by the server). */
export type CardMsg = { name?: string; trophies?: number; look?: number; lvl?: number; form?: string; pw?: [number, number]; acc?: number[]; gear?: number[]; kit?: number; cc?: string };

/** Client -> server control messages. */
export type ClientMsg =
  | { t: 'hello'; v: number }
  | ({ t: 'queue'; mode?: MatchMode; pings?: Pings } & CardMsg)
  | ({ t: 'roomCreate'; kind: RoomKind; pings?: Pings } & CardMsg)
  | ({ t: 'roomJoin'; code: string; pings?: Pings } & CardMsg)
  /** To a relay: the ticket the central server gave for this match. */
  | { t: 'join'; ticket: string }
  /** In-match quick chat: an emote id (game/emotes.ts), forwarded to the other players. */
  | { t: 'emote'; e: number; seat?: number }
  /** Friendly room: move to the other team. */
  | { t: 'roomTeam' }
  /** Host: start the friendly match, or queue the party for 2v2. */
  | { t: 'roomStart' }
  | { t: 'leave' }
  | { t: 'ping'; c: number }
  /** Sign in for rankings: id is public, token stays on the phone. */
  | ({ t: 'auth'; id: string; token: string } & CardMsg)
  /** Match over: the team (0/1) this client saw win. Rated when both teams agree. */
  | { t: 'result'; matchId: string; winner: number }
  | { t: 'board'; period: BoardPeriod }
  | { t: 'prizes' }
  | { t: 'claim'; pid: number }
  /** Cloud save (signed in): store the profile if `rev` is newer than the stored one. */
  | { t: 'save'; rev: number; data: string }
  | { t: 'load' }
  /** A 12-digit code that moves this account to another phone. */
  | { t: 'transferCode' }
  /** On the new phone (no sign-in needed): the account's id and a fresh token. */
  | { t: 'redeem'; code: string }
  /** Deletes this account and everything the server holds about it. */
  | { t: 'deleteAccount' }
  /** Claims a nickname (signed in); answered with 'nameResult'. */
  | { t: 'setName'; name: string }
  /** Reports another player's nickname (App Store rule 1.2); reason 'name' | 'cheat' | 'other'. */
  | { t: 'report'; name: string; reason: string };

/** Server -> client control messages. */
export type ServerMsg =
  | { t: 'welcome'; v: number; regions?: Region[] }
  /** Central: a match is ready, play it on this relay (url '' = this server). */
  | { t: 'assign'; url: string; ticket: string; matchId: string }
  | { t: 'queued' }
  /** seat 0..3; players[seat] = that seat's card; opponent = seat ^ 1 (the 1v1 opponent). */
  | { t: 'start'; seat: number; seed: number; matchId: string; mode: MatchMode; friendly?: boolean; players: PlayerCard[]; opponent: PlayerCard; bots?: number[]; driver?: number; skill?: number }
  | { t: 'opponentLeft' }
  /**
   * Matchmaking found nobody in time: a match against computer players, run on
   * this phone, shown like any match (cards look like players). Rated by the
   * player's own report.
   */
  | { t: 'bot'; matchId: string; seat: number; seed: number; mode: MatchMode; players: PlayerCard[]; skill: number }
  /** Quick chat from the player in `seat`. */
  | { t: 'emote'; seat: number; e: number }
  /** 2v2: a player left, the match is over (seat tells which team lost one). */
  | { t: 'playerLeft'; seat: number }
  | { t: 'room'; code: string; kind: RoomKind; host: boolean; you: number; members: RoomMember[] }
  | { t: 'roomError'; code: 'notFound' | 'full' | 'teams' }
  /** Signed in: the server's trophy count is the truth for online play. */
  | { t: 'authed'; trophies: number }
  | { t: 'authFail' }
  | { t: 'rated'; trophies: number }
  | { t: 'board'; period: BoardPeriod; rows: BoardRow[]; me: { rank: number; points: number } }
  | { t: 'prizes'; list: MonthlyPrize[] }
  | { t: 'claimed'; pid: number; ok: boolean }
  | { t: 'saved'; rev: number; ok: boolean }
  | { t: 'loaded'; rev: number; data: string | null }
  | { t: 'transferCode'; code: string }
  | { t: 'redeemed'; id: string; token: string }
  | { t: 'redeemFail'; code: 'bad' | 'tries' }
  | { t: 'deleted'; ok: boolean }
  /** Nickname claim: ok, or why not plus a few free names like it. */
  | { t: 'nameResult'; ok: boolean; name: string; reason?: 'taken' | 'invalid'; suggestions?: string[] }
  | { t: 'desync'; tick: number }
  | { t: 'pong'; c: number }
  | { t: 'error'; code: string };

export function encodeInput(out: Uint8Array, tick: number, input: number): Uint8Array {
  out[0] = Bin.INPUT;
  writeU32(out, 1, tick);
  out[5] = input & 0xff;
  return out;
}

export function encodeChecksum(out: Uint8Array, tick: number, hash: number): Uint8Array {
  out[0] = Bin.CHECKSUM;
  writeU32(out, 1, tick);
  writeU32(out, 5, hash);
  return out;
}

export function readU32(b: Uint8Array, o: number): number {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

function writeU32(b: Uint8Array, o: number, v: number): void {
  b[o] = v & 0xff;
  b[o + 1] = (v >>> 8) & 0xff;
  b[o + 2] = (v >>> 16) & 0xff;
  b[o + 3] = (v >>> 24) & 0xff;
}
