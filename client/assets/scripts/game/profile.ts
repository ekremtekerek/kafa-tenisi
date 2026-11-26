import { sys } from 'cc';

/**
 * Local player profile (device storage). Everything shown in the UI is real
 * and earned by playing; it moves to the server when accounts arrive.
 */
export interface Profile {
  v: 1;
  name: string;
  level: number;
  xp: number;
  coins: number;
  gems: number;
  trophies: number;
  wins: number;
  losses: number;
  look: number;
}

export interface Reward {
  coins: number;
  trophies: number;
  xp: number;
  levelUp: boolean;
}

export type ResultMode = 'online' | 'bot' | 'local';

const KEY = 'kt.profile.v1';

export function xpForLevel(level: number): number {
  return 100 + (level - 1) * 60;
}

export function loadProfile(defaultName: (n: number) => string): Profile {
  try {
    const raw = sys.localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Profile;
      if (p && p.v === 1) return p;
    }
  } catch {
    // corrupted storage: start fresh
  }
  const p: Profile = {
    v: 1,
    name: defaultName(1000 + Math.floor(Math.random() * 9000)),
    level: 1,
    xp: 0,
    coins: 0,
    gems: 0,
    trophies: 0,
    wins: 0,
    losses: 0,
    look: 0,
  };
  saveProfile(p);
  return p;
}

export function saveProfile(p: Profile): void {
  sys.localStorage.setItem(KEY, JSON.stringify(p));
}

/** Rewards for one finished match; online counts for trophies, offline only for coins/xp. */
export function rewardFor(mode: ResultMode, won: boolean, difficulty: 'easy' | 'normal' | 'hard'): Reward {
  if (mode === 'local') return { coins: 0, trophies: 0, xp: 0, levelUp: false };
  if (mode === 'online') return { coins: won ? 60 : 15, trophies: won ? 30 : -15, xp: won ? 40 : 15, levelUp: false };
  const mult = difficulty === 'hard' ? 3 : difficulty === 'normal' ? 2 : 1;
  return { coins: won ? 10 * mult : 2 * mult, trophies: 0, xp: won ? 10 * mult : 4 * mult, levelUp: false };
}

/** Applies a reward to the profile (and saves it). Returns the reward with levelUp filled. */
export function applyReward(p: Profile, r: Reward, mode: ResultMode, won: boolean): Reward {
  p.coins += r.coins;
  p.trophies = Math.max(0, p.trophies + r.trophies);
  p.xp += r.xp;
  let levelUp = false;
  while (p.xp >= xpForLevel(p.level)) {
    p.xp -= xpForLevel(p.level);
    p.level++;
    levelUp = true;
  }
  if (mode !== 'local') {
    if (won) p.wins++;
    else p.losses++;
  }
  saveProfile(p);
  return { ...r, levelUp };
}
