import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KICKOFF_TICKS } from '../client/assets/scripts/sim/constants';
import { In } from '../client/assets/scripts/sim/input';
import { resetMatch, step } from '../client/assets/scripts/sim/match';
import { MAX_LEVEL, ROSTER, cardsToUpgrade, coinsToUpgrade, powerOf, statsFor } from '../client/assets/scripts/sim/roster';
import { P_SIZE, P_X, P_Y, createState, hashState, playerBase } from '../client/assets/scripts/sim/state';

// Ticks to get past the kick-off countdown.
const READY = KICKOFF_TICKS + 2;

function run(statsA = statsFor(0, 1), statsB = statsFor(0, 1), inputA = 0, ticks = 60): Int32Array {
  const s = createState();
  resetMatch(s, statsA, statsB);
  for (let i = 0; i < ticks; i++) step(s, inputA, 0);
  return s;
}

test('roster ids are unique and every character is within the stat bounds at every level', () => {
  assert.equal(new Set(ROSTER.map((c) => c.id)).size, ROSTER.length);
  for (let look = 0; look < ROSTER.length; look++) {
    for (let lv = 1; lv <= MAX_LEVEL; lv++) {
      const s = statsFor(look, lv);
      for (const v of Object.values(s)) assert.ok(v >= 85 && v <= 125, `${ROSTER[look].id} L${lv}`);
    }
    assert.ok(powerOf(statsFor(look, MAX_LEVEL)) > powerOf(statsFor(look, 1)));
  }
});

test('upgrade costs grow with level', () => {
  for (let lv = 1; lv < MAX_LEVEL - 1; lv++) {
    assert.ok(cardsToUpgrade(lv + 1) > cardsToUpgrade(lv));
    assert.ok(coinsToUpgrade(lv + 1) > coinsToUpgrade(lv));
  }
});

test('stats are part of the state: different stats, different hash; same stats, same hash', () => {
  const a = run(statsFor(0, 1));
  const b = run(statsFor(0, 1));
  const c = run(statsFor(7, 5));
  assert.equal(hashState(a), hashState(b));
  assert.notEqual(hashState(a), hashState(c));
  assert.equal(a[playerBase(0) + P_SIZE], 100);
});

test('speed stat: a faster character covers more ground', () => {
  const ticks = 20; // before either reaches the net
  const slow = run({ spd: 90, jmp: 100, pwr: 100, size: 100 }, undefined, In.RIGHT, ticks);
  const fast = run({ spd: 110, jmp: 100, pwr: 100, size: 100 }, undefined, In.RIGHT, ticks);
  assert.ok(fast[playerBase(0) + P_X] > slow[playerBase(0) + P_X]);
});

test('jump stat: a higher jump stat reaches a higher apex', () => {
  const apex = (jmp: number) => {
    const s = createState();
    resetMatch(s, { spd: 100, jmp, pwr: 100, size: 100 });
    let best = 0;
    for (let i = 0; i < READY + 80; i++) {
      step(s, i >= READY ? In.JUMP : 0, 0);
      best = Math.max(best, s[playerBase(0) + P_Y]);
    }
    return best;
  };
  assert.ok(apex(110) > apex(100));
  assert.ok(apex(100) > apex(90));
});
