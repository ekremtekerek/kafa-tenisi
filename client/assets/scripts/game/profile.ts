import { sys } from 'cc';
import { type DailyState, type LoginState, type Prize, type QuestId, dayKey, progressQuest, rollDaily, streakWin } from '../meta/daily';
import { ACHIEVEMENTS, CAREER, LEAGUES, type SeasonState, type StatKey, achievementPrize, leagueOf, rollSeason, seasonPoints, stadiumFor } from '../meta/progress';
import { ARENA_TICKETS, ARENA_TIERS, type ArenaState, COLLECTIONS, type EventState, rollArena, rollEvent } from '../meta/content';
import { CARD_SHOP, cardPrice } from '../meta/economy';
import { ACCESSORIES, ACC_MAX_LEVEL, type AccCategory, LEVEL_GATES, type OwnedAcc, accBonuses, accCards, accCoins, accDef, unlockedAccs } from '../meta/accessories';
import type { Stats } from '../sim/roster';
import { COIN_BUNDLES, PACKS, POWER_BUNDLES, type PackResult, STARTER_POWERS, openPack, rngFrom } from '../meta/economy';
import { validPower } from '../sim/powers';
import { MAX_LEVEL, ROSTER, cardsToUpgrade, clampLevel, coinsToUpgrade, powerOf, statsFor } from '../sim/roster';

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
  /** Lifetime counters for achievements. */
  stats?: { points: number; packs: number; upgrades: number };
  season?: SeasonState;
  /** Highest league whose reward was taken. */
  leagueClaimed?: number;
  /** Achievement id -> steps claimed. */
  ach?: Partial<Record<StatKey, number>>;
  /** Career rewards taken (in order). */
  career?: number;
  /** Super power copies by id. */
  powers?: Record<string, number>;
  /** Two equipped power ids (0 = empty slot). */
  loadout?: [number, number];
  /** Sound, music, vibration toggles. */
  sound?: { sfx: boolean; music: boolean; vibration: boolean };
  /** Hide other players' quick-chat bubbles. */
  chatMuted?: boolean;
  /** The first-run training match was played (or skipped). */
  tutorialDone?: boolean;
  /** The player chose a nickname (the server confirmed nobody else has it). */
  named?: boolean;
  /** Cloud save: local revision (bumped on every save) and the last one the server took. */
  rev?: number;
  cloudRev?: number;
  /** When the server last took a save (ms). */
  cloudAt?: number;
  event?: EventState;
  arena?: ArenaState;
  /** Collection indices already rewarded. */
  collections?: number[];
  /** Bought "remove ads" (no interstitials). */
  noAds?: boolean;
  /** Club Card active until (ms). */
  clubUntil?: number;
  /** Gift box: prizes waiting to be collected (welcome, level-ups). */
  inbox?: InboxItem[];
  welcomed?: boolean;
  /** Ranking sign-in (id public, token private), made once per install. */
  net?: { id: string; token: string };
  /** Country for the flag (ISO alpha-2, lower case). */
  cc?: string;
  /** Owned accessories by id (meta/accessories.ts). */
  acc?: Record<string, OwnedAcc>;
  /** Worn accessory id per category (the look only). */
  wear?: Partial<Record<AccCategory, string>>;
}

export interface InboxItem {
  id: number;
  /** i18n key of the title; n = its number (e.g. the level). */
  key: string;
  n?: number;
  prize: Prize;
  at: number;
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
  counters(p).upgrades++;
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
  for (const w of pack.powers) addPowers(p, w.id, w.n);
  p.coins += pack.coins;
  progressQuest(daily(p), 'pack');
  counters(p).packs++;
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
    for (const w of g.pack.powers) addPowers(p, w.id, w.n);
    p.coins += g.pack.coins;
    counters(p).packs++;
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
  counters(p).points += myPoints;
  season(p).points += seasonPoints(mode, won);
  if (mode === 'online') progressQuest(d, 'online');
  weeklyEvent(p).matches++;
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

export function counters(p: Profile): { points: number; packs: number; upgrades: number } {
  if (!p.stats) p.stats = { points: 0, packs: 0, upgrades: 0 };
  return p.stats;
}

export function season(p: Profile, now = Date.now()): SeasonState {
  p.season = rollSeason(p.season, now);
  return p.season;
}

export function ownedCount(p: Profile): number {
  return ROSTER.filter((_, i) => owns(p, i)).length;
}

/** Sum of the power of every owned character (career road). */
export function totalPower(p: Profile): number {
  let sum = 0;
  ROSTER.forEach((_, i) => {
    if (owns(p, i)) sum += powerOf(statsFor(i, charLevel(p, i)));
  });
  return Math.round(sum);
}

export function statValue(p: Profile, k: StatKey): number {
  const c = counters(p);
  switch (k) {
    case 'matches':
      return p.wins + p.losses;
    case 'wins':
      return p.wins;
    case 'points':
      return c.points;
    case 'packs':
      return c.packs;
    case 'upgrades':
      return c.upgrades;
    case 'chars':
      return ownedCount(p);
    case 'level':
      return p.level;
    case 'trophies':
      return p.trophies;
  }
}

/** Next achievement step that can be claimed (index into ACHIEVEMENTS), or -1. */
export function claimableAchievement(p: Profile): number {
  return ACHIEVEMENTS.findIndex((a) => {
    const k = p.ach?.[a.id] ?? 0;
    return k < a.steps.length && statValue(p, a.id) >= a.steps[k];
  });
}

export function claimAchievement(p: Profile, i: number): Prize | null {
  const a = ACHIEVEMENTS[i];
  if (!a) return null;
  const k = p.ach?.[a.id] ?? 0;
  if (k >= a.steps.length || statValue(p, a.id) < a.steps[k]) return null;
  p.ach = { ...(p.ach ?? {}), [a.id]: k + 1 };
  saveProfile(p);
  return achievementPrize(k);
}

/** Next league reward (by trophies) not yet taken, or -1. */
export function claimableLeague(p: Profile): number {
  const next = (p.leagueClaimed ?? 0) + 1;
  return next < LEAGUES.length && leagueOf(p.trophies) >= next ? next : -1;
}

export function claimLeague(p: Profile): Prize | null {
  const i = claimableLeague(p);
  if (i < 0) return null;
  p.leagueClaimed = i;
  saveProfile(p);
  return LEAGUES[i].prize;
}

export function claimableCareer(p: Profile): boolean {
  const i = p.career ?? 0;
  return i < CAREER.length && totalPower(p) >= CAREER[i].power;
}

export function claimCareer(p: Profile): Prize | null {
  if (!claimableCareer(p)) return null;
  const i = p.career ?? 0;
  p.career = i + 1;
  saveProfile(p);
  return CAREER[i].prize;
}

/** Power inventory (new players get the starter powers, 5 each, equipped). */
export function powers(p: Profile): Record<string, number> {
  if (!p.powers) {
    p.powers = {};
    for (const id of STARTER_POWERS) p.powers[String(id)] = 5;
    p.loadout = [STARTER_POWERS[0], STARTER_POWERS[1]];
  }
  return p.powers;
}

export function powerCount(p: Profile, id: number): number {
  return powers(p)[String(id)] ?? 0;
}

export function addPowers(p: Profile, id: number, n: number): void {
  if (!validPower(id) || n <= 0) return;
  const inv = powers(p);
  inv[String(id)] = (inv[String(id)] ?? 0) + n;
}

/** The loadout a match starts with: empty slots for powers you ran out of. */
export function matchLoadout(p: Profile): [number, number] {
  powers(p);
  const l = p.loadout ?? [0, 0];
  return [powerCount(p, l[0]) > 0 ? l[0] : 0, powerCount(p, l[1]) > 0 ? l[1] : 0];
}

/** Puts power id into slot (0/1); the same power cannot be in both slots. */
export function equipPower(p: Profile, slot: 0 | 1, id: number): void {
  powers(p);
  const l: [number, number] = p.loadout ? [p.loadout[0], p.loadout[1]] : [0, 0];
  if (l[1 - slot] === id) l[1 - slot] = l[slot];
  l[slot] = validPower(id);
  p.loadout = l;
  saveProfile(p);
}

/** Charges the copies used in a match. */
export function spendPowers(p: Profile, load: readonly [number, number], uses: readonly [number, number]): void {
  const inv = powers(p);
  for (let i = 0; i < 2; i++) {
    const id = load[i];
    if (id && uses[i] > 0) inv[String(id)] = Math.max(0, (inv[String(id)] ?? 0) - uses[i]);
  }
  saveProfile(p);
}

/** Buys bundle `b` (POWER_BUNDLES index) of power id with coins. */
export function buyPower(p: Profile, id: number, b = 1): boolean {
  const bundle = POWER_BUNDLES[b];
  if (!bundle || !validPower(id) || p.coins < bundle.price) return false;
  p.coins -= bundle.price;
  addPowers(p, id, bundle.n);
  saveProfile(p);
  return true;
}

export function weeklyEvent(p: Profile, now = Date.now()): EventState {
  p.event = rollEvent(p.event, now);
  return p.event;
}

export function arena(p: Profile, now = Date.now()): ArenaState {
  p.arena = rollArena(p.arena, season(p, now).id, dayKey(now));
  return p.arena;
}

export function arenaTicketsLeft(p: Profile): number {
  return Math.max(0, ARENA_TICKETS - arena(p).ticketsUsed);
}

/** Uses a ticket; false when none are left today. */
export function startArena(p: Profile): boolean {
  if (arenaTicketsLeft(p) <= 0) return false;
  arena(p).ticketsUsed++;
  saveProfile(p);
  return true;
}

/** Arena result: tokens for a win at this tier. Returns tokens gained. */
export function finishArena(p: Profile, tier: number, won: boolean): number {
  const gain = won ? ARENA_TIERS[tier]?.tokens ?? 0 : 0;
  arena(p).tokens += gain;
  saveProfile(p);
  return gain;
}

/** Is collection i complete (every character owned at its level)? */
export function collectionDone(p: Profile, i: number): boolean {
  const c = COLLECTIONS[i];
  return !!c && c.looks.every((l) => owns(p, l) && charLevel(p, l) >= c.minLevel);
}

export function claimCollection(p: Profile, i: number): Prize | null {
  if (!collectionDone(p, i) || (p.collections ?? []).includes(i)) return null;
  p.collections = (p.collections ?? []).concat(i);
  saveProfile(p);
  return COLLECTIONS[i].prize;
}

const DAY_MS = 86_400_000;
/** Gems in each gem product. */
export const GEM_PRODUCTS: Record<string, number> = { kt_gems_80: 80, kt_gems_500: 500, kt_gems_1200: 1200 };

export function clubActive(p: Profile, now = Date.now()): boolean {
  return (p.clubUntil ?? 0) > now;
}

/** No interstitials for buyers of either product. */
export function adFree(p: Profile): boolean {
  return !!p.noAds || clubActive(p);
}

/** Applies a completed store purchase. */
export function grantProduct(p: Profile, id: string, now = Date.now()): void {
  if (id === 'kt_noads') p.noAds = true;
  else if (id === 'kt_club30') {
    p.clubUntil = Math.max(now, p.clubUntil ?? 0) + 30 * DAY_MS;
    p.coins += 20_000;
    p.gems += 100;
  } else if (id === 'kt_goldpass') season(p, now).hasPremium = true;
  else if (GEM_PRODUCTS[id]) p.gems += GEM_PRODUCTS[id];
  saveProfile(p);
}

/** Shop bundle of cards for one character (unlocks it if new). */
export function buyCardBundle(p: Profile, look: number): boolean {
  const def = ROSTER[look];
  if (!def) return false;
  const offer = CARD_SHOP[def.rarity];
  if (p.coins < offer.price) return false;
  p.coins -= offer.price;
  addCards(p, look, offer.cards);
  return true;
}

/** Cards still missing for the next level of an owned character (0 if none / max). */
export function missingCards(p: Profile, look: number): number {
  const c = p.chars[String(look)];
  if (!c || c.lvl >= MAX_LEVEL) return 0;
  return Math.max(0, cardsToUpgrade(c.lvl) - c.cards);
}

export function missingCardsPrice(p: Profile, look: number): number {
  return missingCards(p, look) * cardPrice(ROSTER[look]?.rarity ?? 0);
}

/** Buys exactly the missing cards for the next level with coins. */
export function buyMissingCards(p: Profile, look: number): boolean {
  const n = missingCards(p, look);
  const price = missingCardsPrice(p, look);
  if (n <= 0 || p.coins < price) return false;
  p.coins -= price;
  p.chars[String(look)].cards += n;
  saveProfile(p);
  return true;
}

export function addInbox(p: Profile, key: string, prize: Prize, n?: number): void {
  const list = p.inbox ?? (p.inbox = []);
  const id = list.reduce((m, i) => Math.max(m, i.id), 0) + 1;
  list.push({ id, key, n, prize, at: Date.now() });
  saveProfile(p);
}

/** One-time welcome gift (also for players who installed before the gift box). */
export function ensureWelcome(p: Profile): void {
  if (p.welcomed) return;
  p.welcomed = true;
  addInbox(p, 'inbox.welcome', { coins: 500, gems: 20 });
}

/** Removes an item and returns its prize (the caller grants it). */
export function takeInbox(p: Profile, id: number): Prize | null {
  const list = p.inbox ?? [];
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const [item] = list.splice(i, 1);
  saveProfile(p);
  return item.prize;
}

/** Owned accessories; everyone starts with the level-1 effects (and one pair of glasses, not worn). */
export function accs(p: Profile): Record<string, OwnedAcc> {
  if (!p.acc) {
    p.acc = {};
    for (const id of ['glasses.1', 'trail.1', 'shoefx.1', 'celebrate.1']) p.acc[id] = { lvl: 1, cards: 0 };
    p.wear = { trail: 'trail.1', shoefx: 'shoefx.1', celebrate: 'celebrate.1' };
  }
  // Kit colours arrived later: everyone owns the first one (not worn).
  if (!p.acc['kit.1']) p.acc['kit.1'] = { lvl: 1, cards: 0 };
  return p.acc;
}

export function wear(p: Profile): Partial<Record<AccCategory, string>> {
  accs(p);
  return p.wear ?? (p.wear = {});
}

/** Adds accessory cards; the first card unlocks the item. */
export function addAccCards(p: Profile, id: string, n: number): void {
  if (!accDef(id) || n <= 0) return;
  const a = accs(p);
  if (!a[id]) a[id] = { lvl: 1, cards: n - 1 };
  else a[id].cards += n;
  saveProfile(p);
}

/** Bonus stats from accessories (best owned per category). */
export function accStats(p: Profile): Stats {
  return accBonuses(accs(p));
}

export function equipAcc(p: Profile, cat: AccCategory, id: string | null): void {
  const w = wear(p);
  if (id && !accs(p)[id]) return;
  if (id) w[cat] = id;
  else delete w[cat];
  saveProfile(p);
}

export type AccUpgrade = 'ok' | 'max' | 'cards' | 'coins' | 'locked';

export function canUpgradeAcc(p: Profile, id: string): AccUpgrade {
  const o = accs(p)[id];
  if (!o) return 'locked';
  if (o.lvl >= ACC_MAX_LEVEL) return 'max';
  if (o.cards < accCards(o.lvl)) return 'cards';
  if (p.coins < accCoins(o.lvl)) return 'coins';
  return 'ok';
}

export function upgradeAcc(p: Profile, id: string): boolean {
  if (canUpgradeAcc(p, id) !== 'ok') return false;
  const o = accs(p)[id];
  p.coins -= accCoins(o.lvl);
  o.cards -= accCards(o.lvl);
  o.lvl++;
  counters(p).upgrades++;
  saveProfile(p);
  return true;
}

export function missingAccCards(p: Profile, id: string): number {
  const o = accs(p)[id];
  if (!o || o.lvl >= ACC_MAX_LEVEL) return 0;
  return Math.max(0, accCards(o.lvl) - o.cards);
}

export function missingAccPrice(p: Profile, id: string): number {
  return missingAccCards(p, id) * cardPrice(accDef(id)?.rarity ?? 0);
}

export function buyMissingAccCards(p: Profile, id: string): boolean {
  const n = missingAccCards(p, id);
  const price = missingAccPrice(p, id);
  if (n <= 0 || p.coins < price) return false;
  p.coins -= price;
  accs(p)[id].cards += n;
  saveProfile(p);
  return true;
}

export interface CardDrop {
  /** "char:<look>" or an accessory id. */
  key: string;
  n: number;
}

/**
 * Cards for playing a match (the play-based path): 2 for a win, 1 for a loss.
 * Each goes to an owned character or an accessory your level has unlocked
 * (an unowned one is unlocked by its first card).
 */
export function matchCards(p: Profile, won: boolean, rng: () => number = Math.random): CardDrop[] {
  const pool: string[] = [];
  ROSTER.forEach((_, i) => {
    if (owns(p, i) && charLevel(p, i) < MAX_LEVEL) pool.push('char:' + i);
  });
  for (const a of unlockedAccs(p.level)) if ((accs(p)[a.id]?.lvl ?? 0) < ACC_MAX_LEVEL) pool.push(a.id);
  const drops: CardDrop[] = [];
  for (let i = 0; i < (won ? 2 : 1) && pool.length; i++) {
    const key = pool[Math.floor(rng() * pool.length)];
    const n = key.startsWith('char:') ? 1 + Math.floor(rng() * 2) : 1;
    if (key.startsWith('char:')) addCards(p, Number(key.slice(5)), n);
    else addAccCards(p, key, n);
    const same = drops.find((d) => d.key === key);
    if (same) same.n += n;
    else drops.push({ key, n });
  }
  saveProfile(p);
  return drops;
}

export function saveProfile(p: Profile): void {
  p.rev = (p.rev ?? 0) + 1;
  sys.localStorage.setItem(KEY, JSON.stringify(p));
}

/** The server took the save of local revision `rev` (written without bumping it). */
export function markCloud(p: Profile, rev: number): void {
  p.cloudRev = rev;
  p.cloudAt = Date.now();
  sys.localStorage.setItem(KEY, JSON.stringify(p));
}

/** What goes to the cloud: everything except the sign-in secret. */
export function cloudData(p: Profile): string {
  const { net: _net, cloudRev: _c, cloudAt: _a, ...rest } = p;
  return JSON.stringify(rest);
}

/**
 * Replaces this phone's profile with a cloud copy (after moving an account):
 * keeps the given sign-in and marks it as in sync.
 */
export function adoptCloud(data: string, rev: number, net: { id: string; token: string }): boolean {
  try {
    const p = JSON.parse(data) as Profile;
    if (!p || p.v !== 2) return false;
    p.net = net;
    p.rev = rev;
    p.cloudRev = rev;
    p.cloudAt = Date.now();
    sys.localStorage.setItem(KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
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
  const stadiumBefore = stadiumFor(p.trophies, p.level);
  p.coins += r.coins;
  p.trophies = Math.max(0, p.trophies + r.trophies);
  p.xp += r.xp;
  let levelUp = false;
  while (p.xp >= xpForLevel(p.level)) {
    p.xp -= xpForLevel(p.level);
    p.level++;
    levelUp = true;
    // Level-up gift: coins every level, gems on every fifth.
    addInbox(p, 'inbox.level', { coins: 100 + p.level * 25, gems: p.level % 5 === 0 ? 25 : undefined }, p.level);
    // New accessory group: one item of it as a gift.
    if ((LEVEL_GATES as readonly number[]).includes(p.level)) {
      const gift = ACCESSORIES.find((a) => a.gate === p.level && !accs(p)[a.id]);
      if (gift) {
        addAccCards(p, gift.id, 1);
        addInbox(p, 'inbox.accGate', { coins: 200 }, p.level);
      }
    }
  }
  if (mode !== 'local') {
    if (won) p.wins++;
    else p.losses++;
    p.form = ((p.form ?? '') + (won ? 'W' : 'L')).slice(-5);
  }
  saveProfile(p);
  // A grander stadium opened (by trophies or level): tell the player, with a small gift.
  const stadiumNow = stadiumFor(p.trophies, p.level);
  if (stadiumNow > stadiumBefore) addInbox(p, `inbox.stadium${stadiumNow}`, { gems: 10 * stadiumNow });
  return { ...r, levelUp };
}

/** Random lower-case hex (ranking credentials; Math.random is enough for a game id). */
function hexId(len: number): string {
  let s = '';
  while (s.length < len) s += Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, '0');
  return s.slice(0, len);
}

/** This phone's ranking identity (created on first use). */
export function identity(p: Profile): { id: string; token: string } {
  if (!p.net) {
    p.net = { id: hexId(24), token: hexId(48) };
    saveProfile(p);
  }
  return p.net;
}

/** The player's country (detected once, then kept). */
export function country(p: Profile, detect: () => string): string {
  if (!p.cc) {
    p.cc = detect();
    saveProfile(p);
  }
  return p.cc;
}
