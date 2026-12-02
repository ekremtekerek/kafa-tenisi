/**
 * Super powers (deterministic, part of the simulation so online peers agree).
 * Each player brings up to two powers. A shared meter fills with time and
 * touches; a full meter fires one power. Effects are tick timers in the
 * player block (sim/state.ts P_T_*).
 */
import { TICK_RATE } from './constants';

export const Power = {
  NONE: 0,
  /** Opponent cannot move or jump. */
  FREEZE: 1,
  /** Your head (and its hit circle) grows. */
  BIG_HEAD: 2,
  /** Your next shot flies much faster. */
  FIRE: 3,
  /** Opponent's head shrinks. */
  SHRINK: 4,
  /** Opponent runs slower. */
  SLOW: 5,
  /** You jump higher. */
  SUPER_JUMP: 6,
} as const;
export type Power = (typeof Power)[keyof typeof Power];

/** Every power id that exists (for the UI and validation). */
export const POWER_IDS: readonly Power[] = [Power.FREEZE, Power.BIG_HEAD, Power.FIRE, Power.SHRINK, Power.SLOW, Power.SUPER_JUMP];

/** Effect length in ticks. */
export const POWER_TICKS: Record<Power, number> = {
  [Power.NONE]: 0,
  [Power.FREEZE]: 2 * TICK_RATE,
  [Power.BIG_HEAD]: 6 * TICK_RATE,
  [Power.FIRE]: 8 * TICK_RATE,
  [Power.SHRINK]: 6 * TICK_RATE,
  [Power.SLOW]: 5 * TICK_RATE,
  [Power.SUPER_JUMP]: 6 * TICK_RATE,
};

/** Powers that hit the opponent (the rest boost yourself). */
export function targetsOpponent(id: number): boolean {
  return id === Power.FREEZE || id === Power.SHRINK || id === Power.SLOW;
}

/** Meter: full after ~18 s of play; each touch of the ball adds a chunk. */
export const METER_MAX = 18 * TICK_RATE;
export const METER_TOUCH = 2 * TICK_RATE;
/** Start of a match: half full, so the first power comes early. */
export const METER_START = METER_MAX >> 1;

/** Effect multipliers in percent. */
export const BIG_HEAD_PCT = 150;
export const SHRINK_PCT = 65;
export const SLOW_PCT = 55;
export const SUPER_JUMP_PCT = 125;
/** Fire shot pace in percent of the shooter's own; capped by FIRE_MAX_V (sim/constants.ts). */
export const FIRE_PCT = 160;

export function validPower(id: unknown): Power {
  return typeof id === 'number' && (POWER_IDS as readonly number[]).includes(id) ? (id as Power) : Power.NONE;
}
