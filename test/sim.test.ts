import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BALL_R, FP, MATCH_TICKS, NET_X, POINTS_TO_WIN } from '../client/assets/scripts/sim/constants';
import { In } from '../client/assets/scripts/sim/input';
import { resetMatch, step } from '../client/assets/scripts/sim/match';
import {
  B_X,
  B_Y,
  Ev,
  Phase,
  Reason,
  S_BALL,
  S_EVENTS,
  S_PHASE,
  S_POINT_REASON,
  S_POINT_WINNER,
  S_SCORE_A,
  S_SCORE_B,
  S_WINNER,
  createState,
  hashState,
  playerBase,
  P_X,
} from '../client/assets/scripts/sim/state';
import { playBotMatch, replay } from './helpers';

function runUntil(s: Int32Array, pred: () => boolean, ia = 0, ib = 0, max = 2000): number {
  for (let t = 0; t < max; t++) {
    if (pred()) return t;
    step(s, ia, ib);
  }
  throw new Error('condition not reached');
}

test('untouched serve: second bounce gives the point to the receiver', () => {
  const s = createState();
  resetMatch(s);
  runUntil(s, () => (s[S_EVENTS] & Ev.POINT) !== 0);
  assert.equal(s[S_SCORE_A], 0);
  assert.equal(s[S_SCORE_B], 1);
  assert.equal(s[S_POINT_WINNER], 1);
  assert.equal(s[S_POINT_REASON], Reason.BOUNCES);
  assert.equal(s[S_PHASE], Phase.POINT);
});

test('the loser of a point serves the next rally', () => {
  const s = createState();
  resetMatch(s);
  runUntil(s, () => (s[S_EVENTS] & Ev.POINT) !== 0);
  runUntil(s, () => s[S_PHASE] === Phase.READY);
  assert.ok(s[S_BALL + B_X] < NET_X, 'ball should be on the left (player 0 serves again)');
});

test('first to POINTS_TO_WIN wins the match', () => {
  const s = createState();
  resetMatch(s);
  runUntil(s, () => s[S_PHASE] === Phase.END, 0, 0, 20000);
  assert.equal(s[S_SCORE_B], POINTS_TO_WIN);
  assert.equal(s[S_WINNER], 1);
});

test('players never cross the net', () => {
  const s = createState();
  resetMatch(s);
  for (let t = 0; t < 400; t++) step(s, In.RIGHT | In.JUMP, In.LEFT | In.JUMP);
  assert.ok(s[playerBase(0) + P_X] < NET_X);
  assert.ok(s[playerBase(1) + P_X] > NET_X);
});

test('ball never leaves the field or sinks into the ground', () => {
  const r = playBotMatch(11, 22, 'normal');
  const s = createState();
  resetMatch(s);
  for (let t = 0; t < r.inputsA.length; t++) {
    step(s, r.inputsA[t], r.inputsB[t]);
    assert.ok(s[S_BALL + B_Y] >= BALL_R, `tick ${t}: ball below ground`);
    assert.ok(s[S_BALL + B_X] >= BALL_R && s[S_BALL + B_X] <= 1280 * FP - BALL_R, `tick ${t}: ball outside walls`);
  }
});

test('determinism: replaying the same inputs gives a bit-identical state', () => {
  const r = playBotMatch(1234, 5678);
  const again = replay(r.inputsA, r.inputsB);
  assert.equal(hashState(again), hashState(r.state));
  const second = playBotMatch(1234, 5678);
  assert.deepEqual(second.hashes, r.hashes);
});

test('rollback: restore a snapshot and re-simulate reaches the same state', () => {
  const r = playBotMatch(42, 43);
  const s = createState();
  resetMatch(s);
  const snap = createState();
  const k = Math.floor(r.inputsA.length / 2);
  for (let t = 0; t < r.inputsA.length; t++) {
    if (t === k) snap.set(s);
    step(s, r.inputsA[t], r.inputsB[t]);
  }
  const final = hashState(s);
  s.set(snap);
  for (let t = k; t < r.inputsA.length; t++) step(s, r.inputsA[t], r.inputsB[t]);
  assert.equal(hashState(s), final);
});

test('bots actually rally: hard bots score by play, not only by idle serves', () => {
  const r = playBotMatch(7, 8, 'hard');
  assert.equal(r.state[S_PHASE], Phase.END);
  assert.ok(r.ticks <= MATCH_TICKS + 20 * 60 * 2, 'match should end in time');
  const total = r.state[S_SCORE_A] + r.state[S_SCORE_B];
  assert.ok(total >= 1);
  // A match with real rallies lasts much longer than 7 dropped serves (~3.5 s each).
  assert.ok(r.ticks > 7 * 260, `match too short (${r.ticks} ticks): bots are not returning the ball`);
});
