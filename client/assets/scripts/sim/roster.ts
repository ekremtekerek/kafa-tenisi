/**
 * Playable characters: rarity and the four stats that change play.
 * Pure data (no engine imports): the simulation, the client and the tests
 * share it, so both peers of an online match derive identical numbers.
 *
 * Index in ROSTER = "look" id on the wire and in saves (never reorder).
 * Stats are percentages of the base physics (100 = constants.ts):
 *   spd -> run speed, jmp -> jump take-off speed, pwr -> drive/smash pace,
 *   size -> head collision radius (and drawn size).
 */

export const Rarity = { COMMON: 0, RARE: 1, EPIC: 2, LEGENDARY: 3 } as const;
export type Rarity = (typeof Rarity)[keyof typeof Rarity];

export interface Stats {
  spd: number;
  jmp: number;
  pwr: number;
  size: number;
}

export interface CharacterDef {
  readonly id: string;
  readonly rarity: Rarity;
  readonly base: Readonly<Stats>;
}

/** Every character trades one strength for one weakness; rarer ones total a bit more. */
export const ROSTER: readonly CharacterDef[] = [
  { id: 'deniz', rarity: Rarity.COMMON, base: { spd: 100, jmp: 100, pwr: 100, size: 100 } },
  { id: 'kofi', rarity: Rarity.COMMON, base: { spd: 104, jmp: 102, pwr: 96, size: 98 } },
  { id: 'ravi', rarity: Rarity.COMMON, base: { spd: 98, jmp: 98, pwr: 104, size: 100 } },
  { id: 'yuki', rarity: Rarity.RARE, base: { spd: 106, jmp: 103, pwr: 98, size: 97 } },
  { id: 'bruno', rarity: Rarity.RARE, base: { spd: 98, jmp: 100, pwr: 103, size: 105 } },
  { id: 'lena', rarity: Rarity.RARE, base: { spd: 103, jmp: 106, pwr: 99, size: 98 } },
  { id: 'anya', rarity: Rarity.EPIC, base: { spd: 104, jmp: 102, pwr: 108, size: 98 } },
  { id: 'mateo', rarity: Rarity.LEGENDARY, base: { spd: 98, jmp: 104, pwr: 108, size: 106 } },
];

export const MAX_LEVEL = 10;
/** Each level above 1 adds this many percent to every stat. */
export const LEVEL_STEP = 1;
/** Hard bounds so no combination breaks the physics. */
const MIN_PCT = 85;
const MAX_PCT = 125;

export const BASE_STATS: Readonly<Stats> = { spd: 100, jmp: 100, pwr: 100, size: 100 };

export function clampLevel(level: number): number {
  return Number.isInteger(level) ? Math.max(1, Math.min(MAX_LEVEL, level)) : 1;
}

/** Stats of character `look` at `level` (integers, deterministic). */
export function statsFor(look: number, level: number): Stats {
  const def = ROSTER[look] ?? ROSTER[0];
  const bonus = (clampLevel(level) - 1) * LEVEL_STEP;
  const c = (v: number) => Math.max(MIN_PCT, Math.min(MAX_PCT, v + bonus));
  // Size grows slower than the rest: a big head is strong but must stay fair.
  return { spd: c(def.base.spd), jmp: c(def.base.jmp), pwr: c(def.base.pwr), size: Math.max(MIN_PCT, Math.min(MAX_PCT, def.base.size + (bonus >> 1))) };
}

/** Adds accessory bonuses (percent points) and clamps to safe physics. */
export function withBonus(s: Stats, b: Stats): Stats {
  const c = (v: number) => Math.max(MIN_PCT, Math.min(MAX_PCT + 15, Math.round(v)));
  return { spd: c(s.spd + b.spd), jmp: c(s.jmp + b.jmp), pwr: c(s.pwr + b.pwr), size: c(s.size + b.size) };
}

/** Power score shown in the UI (sum of stats above the 400 base, one decimal). */
export function powerOf(s: Stats): number {
  return Math.round((s.spd + s.jmp + s.pwr + s.size - 300) * 10) / 10;
}

/** Cards needed to go from `level` to `level + 1`. */
export function cardsToUpgrade(level: number): number {
  return [0, 2, 4, 10, 20, 50, 100, 200, 400, 800][clampLevel(level)] ?? 0;
}

/** Coins needed to go from `level` to `level + 1`. */
export function coinsToUpgrade(level: number): number {
  return [0, 20, 50, 150, 400, 1000, 2000, 4000, 8000, 15000][clampLevel(level)] ?? 0;
}
