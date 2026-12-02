import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FP, HEAD_OY } from '../client/assets/scripts/sim/constants';
import { In } from '../client/assets/scripts/sim/input';
import { resetMatch, step } from '../client/assets/scripts/sim/match';
import { B_VX, B_VY, B_X, B_Y, Ev, P_X, Phase, S_BALL, S_EVENTS, S_PHASE, createState, netX, playerBase } from '../client/assets/scripts/sim/state';

/** Drops the ball onto player 0's head; presses `button` `lead` ticks before it arrives. Returns where it went. */
function header(x: number, dx: number, drop: number, button: number, lead: number): 'over' | 'back' {
  const s = createState();
  resetMatch(s);
  s[S_PHASE] = Phase.PLAY;
  s[playerBase(0) + P_X] = x * FP;
  s[playerBase(1) + P_X] = 1200 * FP;
  s[S_BALL + B_X] = (x + dx) * FP;
  s[S_BALL + B_Y] = HEAD_OY + (40 + drop) * FP;
  s[S_BALL + B_VX] = 0;
  s[S_BALL + B_VY] = 0;
  let pressAt = -1;
  for (let t = 0; t < 400; t++) {
    if (pressAt < 0 && s[S_BALL + B_Y] + s[S_BALL + B_VY] * lead <= HEAD_OY + 62 * FP) pressAt = t;
    step(s, t === pressAt ? button : 0, 0);
    if (s[S_BALL + B_X] > netX(s) + 30 * FP) return 'over';
    if (s[S_EVENTS] & Ev.POINT) return 'back';
  }
  return 'back';
}

test('the shot button on a ball dropping onto the head aims the header over the net', () => {
  for (const button of [In.KICK, In.LOB]) {
    for (let x = 80; x <= 580; x += 100) {
      for (const dx of [-20, 0, 20]) {
        for (const drop of [80, 200]) {
          const ok = [2, 4, 6, 8, 10].some((lead) => header(x, dx, drop, button, lead) === 'over');
          assert.ok(ok, `x ${x} dx ${dx} drop ${drop} button ${button}`);
        }
      }
    }
  }
});

test('the aimed header forgives timing: several press moments work', () => {
  let good = 0;
  for (let lead = 0; lead <= 14; lead++) if (header(300, 0, 200, In.KICK, lead) === 'over') good++;
  assert.ok(good >= 4, `only ${good} press ticks work`);
});

/** Drops the ball onto player 0's head and presses the shot button `late` ticks AFTER it touched. */
function lateHeader(late: number): { over: boolean; aimed: boolean } {
  const s = createState();
  resetMatch(s);
  s[S_PHASE] = Phase.PLAY;
  s[playerBase(0) + P_X] = 300 * FP;
  s[playerBase(1) + P_X] = 1200 * FP;
  s[S_BALL + B_X] = 300 * FP;
  s[S_BALL + B_Y] = HEAD_OY + 240 * FP;
  let touched = -1;
  let aimed = false;
  for (let t = 0; t < 400; t++) {
    step(s, touched >= 0 && t === touched + late ? In.KICK : 0, 0);
    if (touched < 0 && s[S_EVENTS] & Ev.HEAD) touched = t;
    if (s[S_EVENTS] & Ev.HEAD_SHOT) aimed = true;
    if (s[S_BALL + B_X] > netX(s) + 30 * FP) return { over: true, aimed };
    if (s[S_EVENTS] & Ev.POINT) break;
  }
  return { over: false, aimed };
}

test('a shot press just after the ball met the head still makes an aimed header', () => {
  for (const late of [1, 2, 3, 4]) {
    const r = lateHeader(late);
    assert.ok(r.aimed && r.over, `pressed ${late} ticks late: aimed ${r.aimed}, over ${r.over}`);
  }
});

test('a press long after the header does nothing to the ball', () => {
  assert.equal(lateHeader(40).aimed, false);
});

test('a ball that meets the chest during a swing is volleyed, not dropped', () => {
  let volleys = 0;
  for (let press = 0; press < 40; press++) {
    const s = createState();
    resetMatch(s);
    s[S_PHASE] = Phase.PLAY;
    s[playerBase(0) + P_X] = 300 * FP;
    s[playerBase(1) + P_X] = 1200 * FP;
    // Flat ball at chest height coming straight at player 0.
    s[S_BALL + B_X] = 420 * FP;
    s[S_BALL + B_Y] = 60 * FP;
    s[S_BALL + B_VX] = -1400;
    s[S_BALL + B_VY] = 600;
    for (let t = 0; t < 60; t++) {
      step(s, t === press ? In.KICK : 0, 0);
      if (s[S_EVENTS] & Ev.KICK_HIT) {
        volleys++;
        break;
      }
    }
  }
  assert.ok(volleys >= 4, `only ${volleys} press moments volley the chest ball`);
});
