import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACCESSORIES, ACC_BONUS_MAX, ACC_CATEGORIES, LEVEL_GATES, accBonus, accBonuses, accCards, unlockedAccs } from '../client/assets/scripts/meta/accessories';

test('ids are unique; every category has items at level 1', () => {
  assert.equal(new Set(ACCESSORIES.map((a) => a.id)).size, ACCESSORIES.length);
  for (const c of ACC_CATEGORIES) assert.ok(ACCESSORIES.some((a) => a.cat === c && a.gate === 1), c);
  for (const a of ACCESSORIES) assert.ok((LEVEL_GATES as readonly number[]).includes(a.gate));
});

test('level gates open more items as the player levels up', () => {
  assert.ok(unlockedAccs(10).length > unlockedAccs(1).length);
  assert.equal(unlockedAccs(40).length, ACCESSORIES.length);
});

test('within a category the best owned item counts; categories add up', () => {
  const b = accBonuses({ 'glasses.1': { lvl: 1, cards: 0 }, 'glasses.9': { lvl: 2, cards: 0 }, 'trail.1': { lvl: 1, cards: 0 } });
  const best = accBonus(ACCESSORIES.find((a) => a.id === 'glasses.9')!, 2);
  assert.equal(b.pwr, best);
  assert.ok(b.jmp > 0);
  assert.equal(b.spd, 0);
  assert.ok(best <= ACC_BONUS_MAX);
});

test('upgrade costs grow', () => {
  for (let l = 1; l < 4; l++) assert.ok(accCards(l + 1) > accCards(l));
});
