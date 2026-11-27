/**
 * Offline content rules (engine-free, tested): lucky wheel, scratch card,
 * the weekly match event, arena challenges and character collections.
 */
import type { Prize } from './daily';

// ------------------------------------------------------------------ lucky wheel

/** Eight segments, clockwise from the top; weight = relative chance. */
export const WHEEL: readonly { prize: Prize; weight: number }[] = [
  { prize: { coins: 100 }, weight: 26 },
  { prize: { gems: 5 }, weight: 14 },
  { prize: { coins: 250 }, weight: 18 },
  { prize: { pack: 0 }, weight: 10 },
  { prize: { coins: 500 }, weight: 10 },
  { prize: { gems: 15 }, weight: 8 },
  { prize: { coins: 1000 }, weight: 6 },
  { prize: { pack: 1 }, weight: 8 },
];
/** Spins per day: one free, then more with a video. */
export const WHEEL_AD_SPINS = 2;

export function spinWheel(rng: () => number): number {
  const total = WHEEL.reduce((a, s) => a + s.weight, 0);
  let r = rng() * total;
  for (let i = 0; i < WHEEL.length; i++) {
    r -= WHEEL[i].weight;
    if (r < 0) return i;
  }
  return 0;
}

// ------------------------------------------------------------------ scratch card

export const SCRATCH_PER_DAY = 3;
const SCRATCH: readonly { prize: Prize; weight: number }[] = [
  { prize: { coins: 150 }, weight: 40 },
  { prize: { coins: 400 }, weight: 25 },
  { prize: { gems: 8 }, weight: 20 },
  { prize: { pack: 0 }, weight: 12 },
  { prize: { gems: 25 }, weight: 3 },
];

export function scratchPrize(rng: () => number): Prize {
  const total = SCRATCH.reduce((a, s) => a + s.weight, 0);
  let r = rng() * total;
  for (const s of SCRATCH) {
    r -= s.weight;
    if (r < 0) return s.prize;
  }
  return SCRATCH[0].prize;
}

// ------------------------------------------------------------------ weekly event

/** Week index (Monday-based, local) for an event that resets weekly. */
export function weekOf(ms: number): number {
  const d = new Date(ms);
  const day = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 0, 5)) / 86_400_000);
  return Math.floor(day / 7);
}

export function weekEndsAt(ms: number): number {
  const d = new Date(ms);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (7 - dow)).getTime();
}

export const EVENT_STEPS: readonly { matches: number; prize: Prize }[] = [
  { matches: 1, prize: { gems: 10 } },
  { matches: 3, prize: { pack: 0 } },
  { matches: 5, prize: { coins: 800 } },
  { matches: 8, prize: { gems: 25 } },
  { matches: 12, prize: { pack: 1 } },
  { matches: 15, prize: { pack: 2 } },
];

export interface EventState {
  week: number;
  matches: number;
  claimed: number;
}

export function rollEvent(e: EventState | undefined, now: number): EventState {
  const w = weekOf(now);
  return e && e.week === w ? e : { week: w, matches: 0, claimed: 0 };
}

export function claimEvent(e: EventState): Prize | null {
  const step = EVENT_STEPS[e.claimed];
  if (!step || e.matches < step.matches) return null;
  e.claimed++;
  return step.prize;
}

// ------------------------------------------------------------------ arena

export const ARENA_TICKETS = 5;
/** Arena match: 60 s, first to 4 (the leader wins at the bell). */
export const ARENA_RULES = { seconds: 60, target: 4 };
export const ARENA_TIERS: readonly { bot: 'easy' | 'normal' | 'hard'; tokens: number }[] = [
  { bot: 'easy', tokens: 1 },
  { bot: 'normal', tokens: 2 },
  { bot: 'hard', tokens: 3 },
];
export const ARENA_ROAD: readonly { tokens: number; prize: Prize }[] = [
  { tokens: 3, prize: { coins: 400 } },
  { tokens: 6, prize: { gems: 15 } },
  { tokens: 10, prize: { pack: 0 } },
  { tokens: 15, prize: { gems: 30 } },
  { tokens: 22, prize: { pack: 1 } },
  { tokens: 30, prize: { gems: 60 } },
  { tokens: 40, prize: { pack: 2 } },
  { tokens: 60, prize: { pack: 3 } },
];

export interface ArenaState {
  /** Arena runs with the season (same id). */
  season: number;
  tokens: number;
  claimed: number;
  day: string;
  ticketsUsed: number;
}

export function rollArena(a: ArenaState | undefined, season: number, day: string): ArenaState {
  const s = a && a.season === season ? a : { season, tokens: 0, claimed: 0, day, ticketsUsed: 0 };
  if (s.day !== day) {
    s.day = day;
    s.ticketsUsed = 0;
  }
  return s;
}

export function claimArena(a: ArenaState): Prize | null {
  const step = ARENA_ROAD[a.claimed];
  if (!step || a.tokens < step.tokens) return null;
  a.claimed++;
  return step.prize;
}

// ------------------------------------------------------------------ collections

/** Own every character of a set (at least minLevel) to collect its prize. */
export const COLLECTIONS: readonly { looks: readonly number[]; minLevel: number; prize: Prize }[] = [
  { looks: [0, 1, 2], minLevel: 2, prize: { coins: 800 } },
  { looks: [3, 4, 5], minLevel: 1, prize: { gems: 40 } },
  { looks: [6, 7], minLevel: 1, prize: { pack: 2 } },
  { looks: [0, 1, 2, 3, 4, 5, 6, 7], minLevel: 3, prize: { pack: 3 } },
];
