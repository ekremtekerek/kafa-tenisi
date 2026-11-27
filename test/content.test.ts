import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rngFrom } from '../client/assets/scripts/meta/economy';
import {
  ARENA_ROAD,
  COLLECTIONS,
  EVENT_STEPS,
  WHEEL,
  claimArena,
  claimEvent,
  rollArena,
  rollEvent,
  scratchPrize,
  spinWheel,
  weekEndsAt,
  weekOf,
} from '../client/assets/scripts/meta/content';
import { KICKOFF_TICKS, TICK_RATE } from '../client/assets/scripts/sim/constants';
import { resetMatch, step } from '../client/assets/scripts/sim/match';
import { BASE_STATS } from '../client/assets/scripts/sim/roster';
import { Phase, S_PHASE, S_TIME_LEFT, createState } from '../client/assets/scripts/sim/state';

test('wheel and scratch always land on a valid prize', () => {
  const rng = rngFrom(7);
  for (let i = 0; i < 500; i++) {
    const k = spinWheel(rng);
    assert.ok(k >= 0 && k < WHEEL.length);
    assert.ok(Object.keys(scratchPrize(rng)).length === 1);
  }
});

test('weekly event: resets with the week, claims in order', () => {
  const now = Date.UTC(2026, 10, 27, 12);
  const e = rollEvent(undefined, now);
  assert.equal(claimEvent(e), null);
  e.matches = EVENT_STEPS[1].matches;
  assert.ok(claimEvent(e));
  assert.ok(claimEvent(e));
  assert.equal(claimEvent(e), null);
  assert.equal(rollEvent(e, now), e);
  assert.equal(rollEvent(e, weekEndsAt(now) + 1000).matches, 0);
  assert.equal(weekOf(weekEndsAt(now) + 1000), weekOf(now) + 1);
});

test('arena: tickets reset daily, road claims follow tokens, season resets tokens', () => {
  const a = rollArena(undefined, 3, 'd1');
  a.ticketsUsed = 4;
  assert.equal(rollArena(a, 3, 'd2').ticketsUsed, 0);
  a.tokens = ARENA_ROAD[2].tokens;
  for (let i = 0; i < 3; i++) assert.ok(claimArena(a));
  assert.equal(claimArena(a), null);
  assert.equal(rollArena(a, 4, 'd2').tokens, 0);
});

test('custom rules: a 60 s / first-to-4 match ends by time', () => {
  const s = createState();
  resetMatch(s, BASE_STATS, BASE_STATS, [0, 0], [0, 0], { ticks: 60 * TICK_RATE, target: 4 });
  assert.equal(s[S_TIME_LEFT], 60 * TICK_RATE);
  for (let i = 0; i < KICKOFF_TICKS + 200 * TICK_RATE && s[S_PHASE] !== Phase.END; i++) step(s, 0, 0);
  assert.equal(s[S_PHASE], Phase.END);
});

test('collections reference real characters', () => {
  for (const c of COLLECTIONS) for (const l of c.looks) assert.ok(l >= 0 && l < 8);
});

test('stadiums open by league or by level, whichever comes first', async () => {
  const { stadiumFor, STADIUMS, LEAGUES } = await import('../client/assets/scripts/meta/progress');
  assert.equal(stadiumFor(0, 1), 0);
  assert.equal(stadiumFor(0, STADIUMS[1].level), 1, 'offline players get there by level');
  assert.equal(stadiumFor(LEAGUES[STADIUMS[3].league].min, 1), 3, 'online players by trophies');
  assert.equal(stadiumFor(1_000_000, 99), STADIUMS.length - 1);
});
