import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEAD_OY, HEAD_R, KICKOFF_TICKS } from '../client/assets/scripts/sim/constants';
import { In } from '../client/assets/scripts/sim/input';
import { headCenterY, headRadius, resetMatch, step } from '../client/assets/scripts/sim/match';
import { METER_MAX, METER_START, Power } from '../client/assets/scripts/sim/powers';
import { BASE_STATS } from '../client/assets/scripts/sim/roster';
import { Ev, P_METER, P_T_FREEZE, P_T_SHRINK, P_USES, P_USES2, P_X, createState, hashState, playerBase } from '../client/assets/scripts/sim/state';

function match(loadA: [number, number], loadB: [number, number] = [0, 0]): Int32Array {
  const s = createState();
  resetMatch(s, BASE_STATS, BASE_STATS, loadA, loadB);
  return s;
}

/** Runs until player 0's meter is full (inputs: nothing). */
function fill(s: Int32Array): void {
  // The meter only fills during play (not between points), so allow plenty of ticks.
  for (let i = 0; i < 20_000 && s[playerBase(0) + P_METER] < METER_MAX; i++) step(s, 0, 0);
}

test('meter starts half full only with powers equipped, and fills during play', () => {
  assert.equal(match([0, 0])[playerBase(0) + P_METER], 0);
  const s = match([Power.FREEZE, 0]);
  assert.equal(s[playerBase(0) + P_METER], METER_START);
  fill(s);
  assert.equal(s[playerBase(0) + P_METER], METER_MAX);
});

test('a power fires only with a full meter, empties it and counts the use', () => {
  const s = match([Power.FREEZE, 0]);
  for (let i = 0; i < KICKOFF_TICKS + 5; i++) step(s, 0, 0);
  step(s, In.POWER1, 0);
  assert.equal(s[playerBase(1) + P_T_FREEZE], 0, 'not full yet');
  fill(s);
  step(s, 0, 0);
  step(s, In.POWER1, 0);
  assert.ok(s[playerBase(1) + P_T_FREEZE] > 0);
  assert.equal(s[playerBase(0) + P_METER], 0);
  assert.equal(s[playerBase(0) + P_USES], 1);
});

test('freeze stops the opponent; big head grows the hit circle', () => {
  const s = match([Power.FREEZE, Power.BIG_HEAD]);
  fill(s);
  const x0 = s[playerBase(1) + P_X];
  step(s, In.POWER1, In.LEFT);
  for (let i = 0; i < 30; i++) step(s, 0, In.LEFT);
  assert.equal(s[playerBase(1) + P_X], x0, 'frozen player did not move');

  const b = match([Power.BIG_HEAD, 0]);
  fill(b);
  assert.equal(headRadius(b, 0), HEAD_R);
  let ev = 0;
  step(b, In.POWER1, 0);
  ev = b[9];
  assert.ok(ev & Ev.POWER);
  assert.ok(headRadius(b, 0) > HEAD_R);
});

test('powers are deterministic (same inputs, same hash)', () => {
  const run = () => {
    const s = match([Power.SLOW, Power.FIRE], [Power.SHRINK, Power.SUPER_JUMP]);
    for (let i = 0; i < 2000; i++) step(s, i % 97 === 0 ? In.POWER1 : i % 13 < 6 ? In.RIGHT : In.JUMP, i % 89 === 0 ? In.POWER2 : In.LEFT);
    return hashState(s);
  };
  assert.equal(run(), run());
});

test('each power fires once per match; the meter stops when both are spent', () => {
  const s = match([Power.FREEZE, Power.SLOW]);
  const o = playerBase(0);
  for (let i = 0; i < KICKOFF_TICKS + 5; i++) step(s, 0, 0);
  const fire = (bit: number) => {
    s[o + P_METER] = METER_MAX;
    step(s, 0, 0);
    step(s, bit, 0);
  };
  fire(In.POWER1);
  assert.equal(s[o + P_USES], 1);
  // The same power again: ignored, the meter stays full.
  fire(In.POWER1);
  assert.equal(s[o + P_USES], 1);
  assert.equal(s[o + P_METER], METER_MAX);
  fire(In.POWER2);
  assert.equal(s[o + P_USES2], 1);
  for (let i = 0; i < 600; i++) step(s, 0, 0);
  assert.equal(s[o + P_METER], 0, 'no meter once both powers are used');
});

test('shrink lowers the head with the body (the figure stays on its feet)', () => {
  const s = match([0, 0], [Power.SHRINK, 0]);
  const before = headCenterY(s, 1);
  s[playerBase(1) + P_T_SHRINK] = 100;
  assert.ok(headCenterY(s, 1) < before);
  // Same scale for the height and the hit circle (integer rounding aside).
  assert.ok(Math.abs(headCenterY(s, 1) / HEAD_OY - headRadius(s, 1) / HEAD_R) < 0.01);
});

test('a fire shot flies clearly faster than the same shot without fire, and is spent', async () => {
  const { applyShot, Shot } = await import('../client/assets/scripts/sim/shots');
  const { BALL_MAX_V, BALL_R, FIRE_MAX_V, FP: fp, NET_HALF, NET_H } = await import('../client/assets/scripts/sim/constants');
  const { B_VX, B_X, B_Y, S_BALL, S_FIRE, createState: cs } = await import('../client/assets/scripts/sim/state');
  const speed = (fire: boolean) => {
    const s = cs();
    s[S_BALL + B_X] = 500 * fp;
    s[S_BALL + B_Y] = NET_H + 80 * fp;
    applyShot(s, Shot.DRIVE, 1, true, 0, fire ? 160 : 100, fire);
    return { vx: s[S_BALL + B_VX], fire: s[S_FIRE] };
  };
  const plain = speed(false);
  const hot = speed(true);
  assert.ok(hot.vx >= plain.vx * 1.25, `fire smash ${hot.vx} vs ${plain.vx}`);
  assert.ok(hot.vx > BALL_MAX_V, 'fire may beat the normal speed cap');
  assert.equal(hot.fire, 1);
  assert.equal(plain.fire, 0);
  // Fast but never fast enough to step through the net in one tick.
  assert.ok(FIRE_MAX_V < NET_HALF + BALL_R);
  // A lob with fire is turned into a power shot instead of wasting the fire.
  const s = cs();
  s[S_BALL + B_X] = 300 * fp;
  s[S_BALL + B_Y] = 60 * fp;
  applyShot(s, Shot.LOB, 1, false, 0, 160, true);
  assert.ok(s[S_BALL + B_VX] > BALL_MAX_V * 0.9, 'fire lob became a drive');
});
