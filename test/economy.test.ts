import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COIN_BUNDLES, PACKS, openPack, rngFrom } from '../client/assets/scripts/meta/economy';
import { ROSTER } from '../client/assets/scripts/sim/roster';

test('same seed opens the same pack', () => {
  for (const p of PACKS) assert.deepEqual(openPack(rngFrom(42), p.id), openPack(rngFrom(42), p.id));
});

test('every pack honours its guarantee, valid looks, positive cards and coins in range', () => {
  for (const p of PACKS) {
    for (let seed = 1; seed <= 400; seed++) {
      const r = openPack(rngFrom(seed), p.id);
      assert.ok(r.drops.length >= 1 && r.drops.length <= p.drops);
      assert.ok(r.drops.some((d) => ROSTER[d.look].rarity >= p.guarantee), `pack ${p.id} seed ${seed}`);
      for (const d of r.drops) {
        assert.ok(d.look >= 0 && d.look < ROSTER.length);
        assert.ok(d.cards >= 1);
      }
      assert.ok(r.coins >= p.coins[0] && r.coins <= p.coins[1]);
    }
  }
});

test('better packs give rarer cards on average', () => {
  const avg = (id: number) => {
    let sum = 0;
    let n = 0;
    for (let seed = 1; seed <= 500; seed++)
      for (const d of openPack(rngFrom(seed), id).drops) {
        sum += ROSTER[d.look].rarity;
        n++;
      }
    return sum / n;
  };
  assert.ok(avg(1) > avg(0));
  assert.ok(avg(2) > avg(1));
  assert.ok(avg(3) > avg(2));
});

test('bigger coin bundles are better value', () => {
  for (let i = 1; i < COIN_BUNDLES.length; i++)
    assert.ok(COIN_BUNDLES[i].coins / COIN_BUNDLES[i].gems > COIN_BUNDLES[i - 1].coins / COIN_BUNDLES[i - 1].gems);
});
