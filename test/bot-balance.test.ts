import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bot, type BotLevel } from '../client/assets/scripts/sim/bot';
import { FP } from '../client/assets/scripts/sim/constants';
import { resetMatch } from '../client/assets/scripts/sim/match';
import { Phase, S_PHASE, S_SCORE_A, S_SCORE_B, createState } from '../client/assets/scripts/sim/state';
import { GhostSession, easeOffChance } from '../client/assets/scripts/net/ghost';
import { fillerSkill } from '../server/src/lobby';

/** Someone who barely knows the controls yet (the live data: losing even the first matches). */
const CLUELESS: BotLevel = { replanTicks: 50, aimError: 150 * FP, kickChance: 40, lookahead: 15, smashChance: 0 };
/** A weak human: slow to react, often in the wrong spot, rarely kicks. */
const BEGINNER: BotLevel = { replanTicks: 34, aimError: 95 * FP, kickChance: 110, lookahead: 25, smashChance: 0 };

function winRate(human: BotLevel, skill: number, n: number): { rate: number; worst: number } {
  let won = 0;
  let worst = 0;
  for (let m = 0; m < n; m++) {
    const s = createState();
    resetMatch(s);
    const me = new Bot(0, human, 77 + m * 13);
    const g = new GhostSession(s, { seat: 0, players: 2, skill, seed: 991 + m * 7, emote() {} });
    for (let t = 0; s[S_PHASE] !== Phase.END && t < 60 * 60 * 15; t++) g.advance(me.think(s));
    g.close();
    if (s[S_SCORE_A] > s[S_SCORE_B]) won++;
    worst = Math.min(worst, s[S_SCORE_A] - s[S_SCORE_B]);
  }
  return { rate: won / n, worst };
}

test('a beginner wins most of the first matches and about half at a low skill', () => {
  const Math_random = Math.random;
  let x = 12345;
  Math.random = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
  try {
    assert.ok(winRate(BEGINNER, 0, 30).rate >= 0.9, 'first matches');
    // First 5 matches use skill 0..2: even a player who barely kicks wins most.
    for (const sk of [0, 1, 2]) assert.ok(winRate(CLUELESS, sk, 30).rate >= 0.6, `clueless at ${sk}`);
    const low = winRate(BEGINNER, 8, 30).rate;
    assert.ok(low >= 0.3 && low <= 0.8, `skill 8: ${low}`);
  } finally {
    Math.random = Math_random;
  }
});

test('filler opponents ease off when ahead, less with skill, never for the best', () => {
  assert.ok(easeOffChance(30, 2, 3) > easeOffChance(60, 2, 3));
  assert.equal(easeOffChance(90, 3, 6), 0);
  assert.equal(easeOffChance(40, 0, 3), 0, 'a level game is a real fight');
  assert.equal(easeOffChance(40, -1, 3), 0);
});

test('filler skill follows the player: losing records and runs get gentle opponents', () => {
  const mid = 0.5;
  // The live case: 11 matches, 2 wins, 0 trophies, two losses in a row.
  assert.ok(fillerSkill(0, { games: 11, wins: 2 }, 'WLL', mid) <= 5);
  // Right after the newbie matches: a ramp, not a jump.
  assert.ok(fillerSkill(105, { games: 5, wins: 4 }, 'WWWLW', 1) <= 20);
  // A strong regular meets strong bots.
  assert.ok(fillerSkill(1500, { games: 200, wins: 130 }, 'WLWWW', mid) >= 70);
  // Losing runs lower it.
  const base = fillerSkill(600, { games: 60, wins: 30 }, 'WLW', mid);
  assert.ok(fillerSkill(600, { games: 60, wins: 30 }, 'WLLL', mid) < base - 10);
  for (const r of [0, 1]) {
    const v = fillerSkill(5000, { games: 10, wins: 50 }, 'WWWWW', r);
    assert.ok(v >= 0 && v <= 92);
  }
});
