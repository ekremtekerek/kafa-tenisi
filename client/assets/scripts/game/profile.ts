import { sys } from 'cc';
import { type DailyState, type LoginState, type Prize, type QuestId, dayKey, progressQuest, rollDaily, streakWin } from '../meta/daily';
import { COIN_BUNDLES, PACKS, type PackResult, openPack, rngFrom } from '../meta/economy';
import { MAX_LEVEL, ROSTER, cardsToUpgrade, clampLevel, coinsToUpgrade } from '../sim/roster';

/**
 * Local player profile (device storage). Everything shown in the UI is real
 * and earned by playing; it moves to the server when accounts arrive.
 */
/** One owned character: level and spare cards toward the next level. */
export interface OwnedChar {
  lvl: number;
  cards: number;
}

export interface Profile {
  v: 2;
  name: string;
  level: number;
  xp: number;
  coins: number;
  gems: number;
  trophies: number;
  wins: number;
  losses: number;
  look: number;
  /** Owned characters by roster index (sim/roster.ts). */
  chars: Record<string, OwnedChar>;
  /** Last results, newest last: "W" / "L" (max 5). */
  form?: string;
  /** Today's streak / quests / videos (meta/daily.ts). */
  daily?: DailyState;
  login?: LoginState;
  /** When the coach's coins were last collected (ms). */
  coachSince?: number;
}

export interface Reward {
  coins: number;
  trophies: number;
  xp: number;
  levelUp: boolean;
}

export type ResultMode = 'online' | 'bot' | 'local';

const KEY = 'kt.profile.v1';
/** Characters everyone starts with (the commons). */
export const STARTER_LOOKS = [0, 1, 2];

export function xpForLevel(level: number): number {
  return 100 + (level - 1) * 60;
}

export function loadProfile(defaultName: (n: number) => string): Profile {
  try {
    const raw = sys.localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Profile | (Omit<Profile, 'v' | 'chars'> & { v: 1 });
      if (p && p.v === 2) return p;
      if (p && p.v === 1) {
        // v1 -> v2: keep everything, add the starter characters.
        const up: Profile = { ...p, v: 2, chars: starterChars() };
        if (!up.chars[String(up.look)]) up.look = 0;
        saveProfile(up);
        return up;
      }
    }
  } catch {
    // corrupted storage: start fresh
  }
  const p: Profile = {
    v: 2,
    name: defaultName(1000 + Math.floor(Math.random() * 9000)),
    level: 1,
    xp: 0,
    // Starter purse: enough to try the shop once.
    coins: 300,
    gems: 60,
    trophies: 0,
    wins: 0,
    losses: 0,
    look: 0,
    chars: starterChars(),
  };
  saveProfile(p);
  return p;
}

function starterChars(): Record<string, OwnedChar> {
  const c: Record<string, OwnedChar> = {};
  for (const l of STARTER_LOOKS) c[String(l)] = { lvl: 1, cards: 0 };
  return c;
}

export function owns(p: Profile, look: number): boolean {
  return p.chars[String(look)] !== undefined;
}

/** Level of an owned character (1 if not owned). */
export function charLevel(p: Profile, look: number): number {
  return clampLevel(p.chars[String(look)]?.lvl ?? 1);
}

export type UpgradeCheck = 'ok' | 'max' | 'cards' | 'coins' | 'locked';

export function canUpgrade(p: Profile, look: number): UpgradeCheck {
  const c = p.chars[String(look)];
  if (!c) return 'locked';
  if (c.lvl >= MAX_LEVEL) return 'max';
  if (c.cards < cardsToUpgrade(c.lvl)) return 'cards';
  if (p.coins < coinsToUpgrade(c.lvl)) return 'coins';
  return 'ok';
}

/** Spends cards + coins for one level. Returns false (and changes nothing) if not possible. */
export function upgradeChar(p: Profile, look: number): boolean {
  if (canUpgrade(p, look) !== 'ok') return false;
  const c = p.chars[String(look)];
  p.coins -= coinsToUpgrade(c.lvl);
  c.cards -= cardsToUpgrade(c.lvl);
  c.lvl++;
  progressQuest(daily(p), 'upgrade');
  saveProfile(p);
  return true;
}

/** Adds character cards (from rewards/packs); the first card unlocks the character. */
export function addCards(p: Profile, look: number, n: number): void {
  if (look < 0 || look >= ROSTER.length || n <= 0) return;
  const key = String(look);
  if (!p.chars[key]) {
    p.chars[key] = { lvl: 1, cards: n - 1 };
  } else {
    p.chars[key].cards += n;
  }
  saveProfile(p);
}

export function selectChar(p: Profile, look: number): boolean {
  if (!owns(p, look)) return false;
  p.look = look;
  saveProfile(p);
  return true;
}

/** Extra reward from a rewarded ad (double coins, or win back lost trophies). */
export function grantExtra(p: Profile, coins: number, trophies: number): void {
  p.coins += Math.max(0, coins);
  p.trophies = Math.max(0, p.trophies + Math.max(0, trophies));
  saveProfile(p);
}

export type BuyResult = { ok: true; pack: PackResult } | { ok: false };

/** Buys and opens a pack: pays, adds the cards (unlocking new characters) and coins. */
export function buyPack(p: Profile, packId: number, seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0): BuyResult {
  const def = PACKS[packId];
  if (!def || p[def.currency] < def.price) return { ok: false };
  p[def.currency] -= def.price;
  const pack = openPack(rngFrom(seed), packId);
  for (const d of pack.drops) addCards(p, d.look, d.cards);
  p.coins += pack.coins;
  progressQuest(daily(p), 'pack');
  saveProfile(p);
  return { ok: true, pack };
}

/** Gems -> coins. */
export function buyCoins(p: Profile, bundle: number): boolean {
  const b = COIN_BUNDLES[bundle];
  if (!b || p.gems < b.gems) return false;
  p.gems -= b.gems;
  p.coins += b.coins;
  saveProfile(p);
  return true;
}

/** Today's daily state (rolled over at local midnight). */
export function daily(p: Profile, now = Date.now()): DailyState {
  p.daily = rollDaily(p.daily, dayKey(now));
  return p.daily;
}

export function login(p: Profile): LoginState {
  if (!p.login) p.login = { lastDay: '', next: 0 };
  return p.login;
}

export interface Granted {
  coins: number;
  gems: number;
  pack: PackResult | null;
  packId: number;
  /** Characters unlocked by the pack. */
  fresh: number[];
}

/** Gives a prize; packs are opened right away (no payment). */
export function grantPrize(p: Profile, prize: Prize | null): Granted {
  const g: Granted = { coins: prize?.coins ?? 0, gems: prize?.gems ?? 0, pack: null, packId: prize?.pack ?? -1, fresh: [] };
  p.coins += g.coins;
  p.gems += g.gems;
  if (prize?.pack !== undefined) {
    const before = ROSTER.map((_, i) => owns(p, i));
    g.pack = openPack(rngFrom((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0), prize.pack);
    for (const d of g.pack.drops) addCards(p, d.look, d.cards);
    p.coins += g.pack.coins;
    g.fresh = g.pack.drops.map((d) => d.look).filter((l) => !before[l]);
  }
  saveProfile(p);
  return g;
}

/** Match finished: quest progress and, for a win, the streak prize. */
export function recordMatch(p: Profile, mode: ResultMode, won: boolean, myPoints: number): Prize | null {
  if (mode === 'local') return null;
  const d = daily(p);
  progressQuest(d, 'play');
  progressQuest(d, 'points', myPoints);
  if (mode === 'online') progressQuest(d, 'online');
  let prize: Prize | null = null;
  if (won) {
    progressQuest(d, 'win');
    prize = streakWin(d);
  }
  saveProfile(p);
  return prize;
}

export function questEvent(p: Profile, id: QuestId): void {
  progressQuest(daily(p), id);
  saveProfile(p);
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
    p.form = ((p.form ?? '') + (won ? 'W' : 'L')).slice(-5);
  }
  saveProfile(p);
  return { ...r, levelUp };
}
