/**
 * Wire protocol shared by the game client and the match server.
 *
 * Hot path (60 msg/s per player) is binary and tiny:
 *   INPUT    [u8 type=1][u32 tick][u8 input]           6 bytes
 *   CHECKSUM [u8 type=2][u32 tick][u32 hash]           9 bytes
 * Control messages are rare and use JSON text frames.
 */

export const PROTOCOL_VERSION = 1;

export const Bin = {
  INPUT: 1,
  CHECKSUM: 2,
} as const;

export const INPUT_BYTES = 6;
export const CHECKSUM_BYTES = 9;
/** Peers exchange a state hash every this many ticks to detect desyncs. */
export const CHECKSUM_EVERY = 60;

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
}

/** Client -> server control messages. */
export type ClientMsg =
  | { t: 'hello'; v: number }
  | { t: 'queue'; name?: string; trophies?: number; look?: number; lvl?: number; form?: string; pw?: [number, number]; acc?: number[]; gear?: number[]; kit?: number }
  | { t: 'leave' }
  | { t: 'ping'; c: number };

/** Server -> client control messages. */
export type ServerMsg =
  | { t: 'welcome'; v: number }
  | { t: 'queued' }
  | { t: 'start'; seat: 0 | 1; seed: number; matchId: string; opponent: PlayerCard }
  | { t: 'opponentLeft' }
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
