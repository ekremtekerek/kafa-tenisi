/**
 * Accessories (engine-free, tested). Genre rules, tennis-adapted:
 * - categories: glasses (worn on the face), ball trail, shoe effect, celebration;
 * - each item has a rarity and a PLAYER LEVEL gate (groups at 1/10/20/30/40);
 * - items level up with cards (+coins), like characters;
 * - a category's stat bonus = the best item you OWN in it (what you wear is
 *   only the look), so collecting is never wasted.
 * Progress comes from playing (match cards, level gifts); buying only speeds it up.
 */
import type { Stats } from '../sim/roster';

export type AccCategory = 'glasses' | 'kit' | 'trail' | 'shoefx' | 'celebrate';
export const ACC_CATEGORIES: readonly AccCategory[] = ['glasses', 'kit', 'trail', 'shoefx', 'celebrate'];

/** Which stat each category improves. */
export const ACC_STAT: Record<AccCategory, keyof Stats> = { glasses: 'pwr', kit: 'spd', trail: 'jmp', shoefx: 'spd', celebrate: 'size' };

/** Kit colours (shoe + collar recolour), variant n = 1..6. */
export const KIT_COLORS = ['#3C7BFF', '#FFC21A', '#3A3A48', '#2EC46B', '#9B4DFF', '#FF3B30'];

export const LEVEL_GATES = [1, 10, 20, 30, 40] as const;
export const ACC_MAX_LEVEL = 5;

export interface AccDef {
  /** Unique id, e.g. "glasses.3". */
  id: string;
  cat: AccCategory;
  /** 1-based variant (art file / effect style). */
  n: number;
  rarity: 0 | 1 | 2 | 3;
  gate: (typeof LEVEL_GATES)[number];
}

const g = (n: number, rarity: AccDef['rarity'], gate: AccDef['gate']): AccDef => ({ id: `glasses.${n}`, cat: 'glasses', n, rarity, gate });
const fx = (cat: AccCategory, n: number, rarity: AccDef['rarity'], gate: AccDef['gate']): AccDef => ({ id: `${cat}.${n}`, cat, n, rarity, gate });

export const ACCESSORIES: readonly AccDef[] = [
  g(1, 0, 1),
  g(2, 0, 1),
  g(3, 1, 1),
  g(5, 0, 10),
  g(10, 0, 10),
  g(4, 1, 10),
  g(11, 1, 20),
  g(6, 2, 20),
  g(7, 2, 20),
  g(8, 1, 30),
  g(12, 2, 30),
  g(9, 3, 40),
  ...([
    [1, 0, 1],
    [2, 0, 1],
    [3, 1, 10],
    [4, 1, 20],
    [5, 2, 30],
    [6, 3, 40],
  ] as const).flatMap(([n, r, gate]) => [fx('kit', n, r, gate), fx('trail', n, r, gate), fx('shoefx', n, r, gate), fx('celebrate', n, r, gate)]),
];

export function accDef(id: string): AccDef | undefined {
  return ACCESSORIES.find((a) => a.id === id);
}

/** Stat bonus (percent points) of an item at a level: rarity sets the base. */
export function accBonus(def: AccDef, level: number): number {
  return [2, 3, 4, 6][def.rarity] + Math.max(0, Math.min(ACC_MAX_LEVEL, level) - 1);
}

/** Cards needed for the next level of an item. */
export function accCards(level: number): number {
  return [0, 3, 6, 12, 25][level] ?? 0;
}

export function accCoins(level: number): number {
  return [0, 100, 300, 800, 2000][level] ?? 0;
}

export interface OwnedAcc {
  lvl: number;
  cards: number;
}

/** Bonuses from what you own: the best item of each category, added up per stat. */
export function accBonuses(owned: Record<string, OwnedAcc>): Stats {
  const best: Partial<Record<AccCategory, number>> = {};
  for (const [id, o] of Object.entries(owned)) {
    const def = accDef(id);
    if (!def) continue;
    best[def.cat] = Math.max(best[def.cat] ?? 0, accBonus(def, o.lvl));
  }
  const out: Stats = { spd: 0, jmp: 0, pwr: 0, size: 0 };
  for (const cat of ACC_CATEGORIES) out[ACC_STAT[cat]] += best[cat] ?? 0;
  return out;
}

/** Items whose level gate the player has reached. */
export function unlockedAccs(playerLevel: number): AccDef[] {
  return ACCESSORIES.filter((a) => playerLevel >= a.gate);
}

/** Highest bonus a single category can give (for validation online). */
export const ACC_BONUS_MAX = accBonus({ id: '', cat: 'glasses', n: 0, rarity: 3, gate: 40 }, ACC_MAX_LEVEL);
