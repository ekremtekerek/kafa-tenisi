import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bot, BotLevels } from '../client/assets/scripts/sim/bot';
import { FIELD_W_2V2, FP, HEAD_R, NET_HALF } from '../client/assets/scripts/sim/constants';
import { resetMatch, step } from '../client/assets/scripts/sim/match';
import { BASE_STATS } from '../client/assets/scripts/sim/roster';
import {
  B_X,
  Ev,
  P_X,
  Phase,
  S_BALL,
  S_EVENTS,
  S_LAST_TOUCHER,
  S_PHASE,
  S_SCORE_A,
  S_SCORE_B,
  S_TOUCHES,
  S_WINNER,
  createState,
  fieldW,
  hashState,
  netX,
  playerBase,
  playerCount,
  team,
} from '../client/assets/scripts/sim/state';

const MATES = { stats: [BASE_STATS, BASE_STATS], loads: [[0, 0], [0, 0]] } as const;

function play2v2(seeds: [number, number, number, number], maxTicks = 30000) {
  const s = createState();
  resetMatch(s, BASE_STATS, BASE_STATS, [0, 0], [0, 0], undefined, MATES);
  const bots = seeds.map((seed, p) => new Bot(p, BotLevels.hard, seed));
  const touchers = new Set<number>();
  let passes = 0;
  let lastTouch = -1;
  let t = 0;
  for (; t < maxTicks && s[S_PHASE] !== Phase.END; t++) {
    const before = s[S_TOUCHES];
    step(s, bots[0].think(s), bots[1].think(s), bots[2].think(s), bots[3].think(s));
    const who = s[S_LAST_TOUCHER];
    if (who >= 0 && s[S_TOUCHES] > before) {
      touchers.add(who);
      // A pass: two different players of the same team touch in one possession.
      if (s[S_TOUCHES] >= 2 && lastTouch >= 0 && lastTouch !== who && team(lastTouch) === team(who)) passes++;
      lastTouch = who;
    }
    for (let p = 0; p < 4; p++) {
      const x = s[playerBase(p) + P_X];
      const maxX = netX(s) - NET_HALF - HEAD_R;
      if (team(p) === 0) assert.ok(x <= maxX, `player ${p} crossed the net`);
      else assert.ok(x >= fieldW(s) - maxX, `player ${p} crossed the net`);
    }
  }
  return { s, t, touchers, passes };
}

test('2v2 sets up four players on the wide court', () => {
  const s = createState();
  resetMatch(s, BASE_STATS, BASE_STATS, [0, 0], [0, 0], undefined, MATES);
  assert.equal(playerCount(s), 4);
  assert.equal(fieldW(s), FIELD_W_2V2);
  // Back and front player per side, mirrored.
  assert.ok(s[playerBase(0) + P_X] < s[playerBase(2) + P_X]);
  assert.ok(s[playerBase(1) + P_X] > s[playerBase(3) + P_X]);
  assert.equal(s[playerBase(0) + P_X] + s[playerBase(1) + P_X], FIELD_W_2V2);
  // 1v1 is unchanged.
  resetMatch(s);
  assert.equal(playerCount(s), 2);
});

test('a full 2v2 bot match ends, every player plays the ball', () => {
  const r = play2v2([11, 22, 33, 44]);
  assert.equal(r.s[S_PHASE], Phase.END);
  assert.ok(r.s[S_WINNER] === 0 || r.s[S_WINNER] === 1);
  // Hard bots defend well in 2v2 (the wide court): a few points decide it.
  assert.ok(r.s[S_SCORE_A] + r.s[S_SCORE_B] > 0);
  assert.equal(r.touchers.size, 4, `touchers ${[...r.touchers]}`);
});

test('mates pass to each other (touches are shared by the team)', () => {
  let passes = 0;
  for (const seed of [1, 2, 3]) passes += play2v2([seed, seed + 10, seed + 20, seed + 30], 12000).passes;
  assert.ok(passes > 0, 'no team passes');
});

test('2v2 is deterministic', () => {
  const a = play2v2([5, 6, 7, 8], 4000);
  const b = play2v2([5, 6, 7, 8], 4000);
  assert.equal(hashState(a.s), hashState(b.s));
});

test('the ball crosses the wide court and bounces off the far wall', () => {
  const s = createState();
  resetMatch(s, BASE_STATS, BASE_STATS, [0, 0], [0, 0], undefined, MATES);
  s[S_PHASE] = Phase.PLAY;
  s[S_BALL + B_X] = FIELD_W_2V2 - 40 * FP;
  s[S_BALL + 2] = 3000; // vx towards the right wall
  s[S_BALL + 1] = 300 * FP;
  let wall = false;
  for (let i = 0; i < 10 && !wall; i++) {
    step(s, 0, 0, 0, 0);
    wall = (s[S_EVENTS] & Ev.WALL) !== 0;
  }
  assert.ok(wall);
  assert.ok(s[S_BALL + B_X] < FIELD_W_2V2);
});
