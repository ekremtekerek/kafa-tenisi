/**
 * Long-term progression (engine-free, tested): trophy leagues, the season
 * pass, achievements and the career (total power) road.
 *
 * The weekly league LEADERBOARD needs real players and arrives with the
 * server (roadmap step 4); until then leagues are trophy tiers with rewards.
 */
import type { Prize } from './daily';

// ------------------------------------------------------------------ leagues

/** Trophy floor of each league (index = league id). */
export const LEAGUES: readonly { min: number; prize: Prize }[] = [
  { min: 0, prize: {} },
  { min: 100, prize: { coins: 300 } },
  { min: 250, prize: { gems: 15 } },
  { min: 450, prize: { pack: 0 } },
  { min: 700, prize: { gems: 30 } },
  { min: 1000, prize: { pack: 1 } },
  { min: 1400, prize: { gems: 60 } },
  { min: 2000, prize: { pack: 2 } },
  { min: 3000, prize: { pack: 3 } },
];

/**
 * Stadiums grow with you: each opens at a league (trophies, online) OR a
 * player level (so offline players get there too), whichever comes first.
 */
export const STADIUMS: readonly { league: number; level: number }[] = [
  { league: 0, level: 1 },
  { league: 2, level: 8 },
  { league: 4, level: 16 },
  { league: 6, level: 25 },
];

/** Stadium tier 0..3 for this progress. */
export function stadiumFor(trophies: number, level: number): number {
  const league = leagueOf(trophies);
  let tier = 0;
  STADIUMS.forEach((s, i) => {
    if (league >= s.league || level >= s.level) tier = i;
  });
  return tier;
}

export function leagueOf(trophies: number): number {
  let l = 0;
  for (let i = 0; i < LEAGUES.length; i++) if (trophies >= LEAGUES[i].min) l = i;
  return l;
}

// ------------------------------------------------------------------ season pass

export const SEASON_DAYS = 28;
/** Season 1 starts on this date (UTC). */
const SEASON_EPOCH = Date.UTC(2026, 10, 2);
const DAY = 86_400_000;
export const SEASON_TIERS = 30;
export const POINTS_PER_TIER = 10;

export function seasonOf(now: number): number {
  return Math.max(1, Math.floor((now - SEASON_EPOCH) / (SEASON_DAYS * DAY)) + 1);
}

export function seasonEndsAt(now: number): number {
  return SEASON_EPOCH + seasonOf(now) * SEASON_DAYS * DAY;
}

/** Season points for one match. */
export function seasonPoints(mode: 'online' | 'bot', won: boolean): number {
  const base = won ? 3 : 1;
  return mode === 'online' ? base * 2 : base;
}

/** Free and premium track rewards for tier i (0-based). */
export function seasonPrize(i: number, premium: boolean): Prize {
  const n = i + 1;
  if (premium) {
    if (n % 10 === 0) return { pack: n === 30 ? 3 : 2 };
    if (n % 5 === 0) return { gems: 40 };
    return n % 2 === 0 ? { gems: 10 } : { coins: 400 };
  }
  if (n % 10 === 0) return { pack: 1 };
  if (n % 5 === 0) return { gems: 10 };
  return n % 2 === 0 ? { pack: 0 } : { coins: 150 };
}

export interface SeasonState {
  id: number;
  points: number;
  /** Tiers claimed on each track (claimed in order). */
  free: number;
  premium: number;
  hasPremium: boolean;
}

export function freshSeason(id: number): SeasonState {
  return { id, points: 0, free: 0, premium: 0, hasPremium: false };
}

export function rollSeason(s: SeasonState | undefined, now: number): SeasonState {
  const id = seasonOf(now);
  return s && s.id === id ? s : freshSeason(id);
}

export function tiersReached(s: SeasonState): number {
  return Math.min(SEASON_TIERS, Math.floor(s.points / POINTS_PER_TIER));
}

/** Claims the next tier on a track; returns the prize or null. */
export function claimSeason(s: SeasonState, premium: boolean): Prize | null {
  const reached = tiersReached(s);
  if (premium) {
    if (!s.hasPremium || s.premium >= reached) return null;
    return seasonPrize(s.premium++, true);
  }
  if (s.free >= reached) return null;
  return seasonPrize(s.free++, false);
}

// ------------------------------------------------------------------ achievements

export type StatKey = 'matches' | 'wins' | 'points' | 'packs' | 'upgrades' | 'chars' | 'level' | 'trophies';

export interface Achievement {
  id: StatKey;
  steps: readonly number[];
}

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'matches', steps: [5, 25, 100, 500] },
  { id: 'wins', steps: [3, 20, 75, 300] },
  { id: 'points', steps: [25, 150, 600, 2500] },
  { id: 'packs', steps: [1, 10, 40, 150] },
  { id: 'upgrades', steps: [1, 10, 30, 70] },
  { id: 'chars', steps: [4, 5, 6, 8] },
  { id: 'level', steps: [3, 8, 15, 30] },
  { id: 'trophies', steps: [100, 500, 1500, 3000] },
];

/** Prize for step k (0-based) of any achievement: bigger each step. */
export function achievementPrize(k: number): Prize {
  return { gems: [5, 15, 40, 100][k] ?? 100 };
}

// ------------------------------------------------------------------ career

/** Total power (sum of owned characters' power) thresholds and prizes. */
export const CAREER: readonly { power: number; prize: Prize }[] = [
  { power: 320, prize: { coins: 300 } },
  { power: 400, prize: { gems: 10 } },
  { power: 500, prize: { pack: 0 } },
  { power: 600, prize: { gems: 25 } },
  { power: 700, prize: { pack: 1 } },
  { power: 800, prize: { gems: 50 } },
  { power: 900, prize: { pack: 2 } },
  { power: 1000, prize: { pack: 3 } },
];
