/**
 * Economy rules (no engine imports: shared by the client, tests and later the
 * server). Card packs, gem -> coin bundles and their drop tables.
 *
 * Opening a pack is pure: openPack(rng, packId) -> drops. The caller applies
 * the drops to the profile. Online, the server will own the rng (step 4).
 */
import { POWER_IDS } from '../sim/powers';
import { ROSTER, Rarity } from '../sim/roster';

export type Currency = 'coins' | 'gems';

export interface PackDef {
  readonly id: number;
  readonly price: number;
  readonly currency: Currency;
  /** Number of character-card drops. */
  readonly drops: number;
  /** Weights for COMMON, RARE, EPIC, LEGENDARY. */
  readonly weights: readonly [number, number, number, number];
  /** At least one drop of this rarity or better. */
  readonly guarantee: Rarity;
  readonly coins: readonly [number, number];
}

export const PACKS: readonly PackDef[] = [
  { id: 0, price: 1000, currency: 'coins', drops: 3, weights: [80, 18, 2, 0], guarantee: Rarity.COMMON, coins: [100, 200] },
  { id: 1, price: 50, currency: 'gems', drops: 4, weights: [55, 35, 9, 1], guarantee: Rarity.RARE, coins: [200, 400] },
  { id: 2, price: 150, currency: 'gems', drops: 5, weights: [30, 45, 20, 5], guarantee: Rarity.EPIC, coins: [400, 800] },
  { id: 3, price: 400, currency: 'gems', drops: 6, weights: [10, 40, 35, 15], guarantee: Rarity.LEGENDARY, coins: [1000, 2000] },
];

/** Published drop odds of a pack (store rule: shown before buying). */
export interface PackOdds {
  /** Chance per card for COMMON, RARE, EPIC, LEGENDARY (0..1), before the guarantee. */
  perCard: number[];
  /** Chance that the pack holds at least one LEGENDARY card (0..1). */
  legendary: number;
}

export function packOdds(p: PackDef): PackOdds {
  const total = p.weights.reduce((a, b) => a + b, 0);
  const perCard = p.weights.map((w) => w / total);
  // The guarantee only lifts a drop up to p.guarantee, so it adds legendaries only when it is LEGENDARY.
  const legendary = p.guarantee === Rarity.LEGENDARY ? 1 : 1 - (1 - perCard[Rarity.LEGENDARY]) ** p.drops;
  return { perCard, legendary };
}

/** "12%", "2.5%", "<0.1%": short percentages for the odds table. */
export function pct(x: number): string {
  if (x <= 0) return '0%';
  if (x < 0.001) return '<0.1%';
  const v = x * 100;
  return `${v >= 10 || Number.isInteger(v) ? Math.round(v) : Math.round(v * 10) / 10}%`;
}

/** Gems -> coins bundles in the shop. */
export const COIN_BUNDLES: readonly { gems: number; coins: number }[] = [
  { gems: 20, coins: 1000 },
  { gems: 100, coins: 6000 },
  { gems: 400, coins: 30000 },
];

/** Cards per drop by rarity (min, max). */
const CARDS_PER_DROP: readonly [number, number][] = [
  [3, 6],
  [2, 4],
  [1, 2],
  [1, 1],
];

export interface Drop {
  look: number;
  cards: number;
}

export interface PackResult {
  drops: Drop[];
  /** Super power copies. */
  powers: { id: number; n: number }[];
  coins: number;
}

/** Character cards for coins, by rarity: a bundle in the shop, or per card to finish a level. */
export const CARD_SHOP: readonly { cards: number; price: number }[] = [
  { cards: 5, price: 500 },
  { cards: 3, price: 900 },
  { cards: 2, price: 1800 },
  { cards: 1, price: 3000 },
];

export function cardPrice(rarity: number): number {
  const c = CARD_SHOP[rarity] ?? CARD_SHOP[0];
  return Math.ceil(c.price / c.cards);
}

/**
 * Shop: copies of one power for coins. Copies are stock: one is used up each
 * match the power is fired in (each power fires at most once per match).
 * Bigger bundles are cheaper per copy.
 */
export const POWER_BUNDLES: readonly { n: number; price: number }[] = [
  { n: 1, price: 150 },
  { n: 5, price: 600 },
  { n: 15, price: 1500 },
];
/** New players start with these powers (5 each) equipped. */
export const STARTER_POWERS: readonly number[] = [POWER_IDS[0], POWER_IDS[2]];

/** Small deterministic PRNG (mulberry32): same seed, same pack. */
export function rngFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function between(rng: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function rollRarity(rng: () => number, w: readonly number[]): Rarity {
  const total = w.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r < 0) return i as Rarity;
  }
  return Rarity.COMMON;
}

function lookOf(rng: () => number, rarity: Rarity): number {
  const pool = ROSTER.map((c, i) => (c.rarity === rarity ? i : -1)).filter((i) => i >= 0);
  // Fall back downwards when a rarity has no characters yet.
  if (pool.length === 0) return rarity > 0 ? lookOf(rng, (rarity - 1) as Rarity) : 0;
  return pool[Math.floor(rng() * pool.length)];
}

/** Opens a pack. Drops of the same character are merged; best rarity first. */
export function openPack(rng: () => number, packId: number): PackResult {
  const p = PACKS[packId] ?? PACKS[0];
  const rar: Rarity[] = [];
  for (let i = 0; i < p.drops; i++) rar.push(rollRarity(rng, p.weights));
  // Guarantee: upgrade the worst drop if nothing reached the floor.
  if (!rar.some((r) => r >= p.guarantee)) {
    const worst = rar.indexOf(Math.min(...rar) as Rarity);
    rar[worst] = p.guarantee;
  }
  const byLook = new Map<number, number>();
  for (const r of rar) {
    const look = lookOf(rng, r);
    const [lo, hi] = CARDS_PER_DROP[ROSTER[look].rarity];
    byLook.set(look, (byLook.get(look) ?? 0) + between(rng, lo, hi));
  }
  // Array.from, not [...it]: the Cocos build compiles iterator spread loosely (yields empty items).
  const drops = Array.from(byLook.entries())
    .map(([look, cards]) => ({ look, cards }))
    .sort((a, b) => ROSTER[b.look].rarity - ROSTER[a.look].rarity || a.look - b.look);
  // Power copies: better packs give more kinds and more copies.
  const kinds = 1 + (p.id >> 1);
  const pool = POWER_IDS.slice();
  const powers: { id: number; n: number }[] = [];
  for (let i = 0; i < kinds; i++) {
    const j = Math.floor(rng() * pool.length);
    powers.push({ id: pool[j], n: between(rng, 2, 4) + p.id });
    pool.splice(j, 1);
  }
  return { drops, powers, coins: between(rng, p.coins[0], p.coins[1]) };
}
