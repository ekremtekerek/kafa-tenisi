import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepBall } from '../client/assets/scripts/sim/ball';
import { BALL_R, FIELD_W, FP, NET_H, NET_X } from '../client/assets/scripts/sim/constants';
import { DROP_ZONE, Shot, applyShot } from '../client/assets/scripts/sim/shots';
import { B_X, B_Y, Ev, S_BALL, createState, facing } from '../client/assets/scripts/sim/state';

interface Flight {
  clearedNet: boolean;
  hitNet: boolean;
  /** x of the first landing on the far side, or -1. */
  landX: number;
  firstVy: number;
}

/** Shoots from (x, y) for player p and follows the ball until it lands or stalls. */
function fly(p: number, x: number, y: number, kind: number, airborne: boolean): Flight {
  const s = createState();
  s[S_BALL + B_X] = x;
  s[S_BALL + B_Y] = y;
  applyShot(s, kind, facing(p), airborne, 0);
  const firstVy = s[S_BALL + 3];
  let clearedNet = false;
  let hitNet = false;
  for (let t = 0; t < 400; t++) {
    const before = s[S_BALL + B_X];
    const ev = stepBall(s, S_BALL);
    const after = s[S_BALL + B_X];
    if (ev & Ev.NET) hitNet = true;
    if ((before - NET_X) * (after - NET_X) <= 0 && before !== after) clearedNet = true;
    if (ev & Ev.GROUND) {
      const far = p === 0 ? after > NET_X : after < NET_X;
      return { clearedNet, hitNet, landX: far ? after : -1, firstVy };
    }
  }
  return { clearedNet, hitNet, landX: -1, firstVy };
}

/** Player-0-side ball positions; mirrored for player 1. */
function positions(minX: number, maxX: number, minY: number, maxY: number): [number, number][] {
  const out: [number, number][] = [];
  for (let x = minX; x <= maxX; x += 20 * FP) for (let y = minY; y <= maxY; y += 20 * FP) out.push([x, y]);
  return out;
}

const mirror = (p: number, x: number) => (p === 0 ? x : FIELD_W - x);
const pastNet = (p: number, x: number) => (x - NET_X) * facing(p);

test('a drive from anywhere on your half clears the net and lands in the other court', () => {
  for (const p of [0, 1]) {
    for (const [x, y] of positions(60 * FP, 560 * FP, BALL_R, 220 * FP)) {
      const bx = mirror(p, x);
      const f = fly(p, bx, y, Shot.DRIVE, false);
      assert.ok(f.clearedNet && !f.hitNet, `p${p} drive from (${x / FP}, ${y / FP}) hit the net`);
      assert.ok(f.landX >= 0, `p${p} drive from (${x / FP}, ${y / FP}) did not land beyond the net`);
    }
  }
});

test('a smash goes downward when possible and still clears the net', () => {
  let downward = 0;
  for (const p of [0, 1]) {
    for (const [x, y] of positions(NET_X - 280 * FP, NET_X - 60 * FP, NET_H + 40 * FP, NET_H + 200 * FP)) {
      const f = fly(p, mirror(p, x), y, Shot.DRIVE, true);
      assert.ok(f.clearedNet && !f.hitNet, `p${p} smash from (${x / FP}, ${y / FP}) hit the net`);
      if (f.firstVy < 0) downward++;
    }
  }
  assert.ok(downward > 20, `only ${downward} smashes went downward`);
});

test('a lob from the back lands deep in the other court', () => {
  for (const p of [0, 1]) {
    for (const [x, y] of positions(60 * FP, NET_X - DROP_ZONE - 20 * FP, BALL_R, 200 * FP)) {
      const f = fly(p, mirror(p, x), y, Shot.LOB, false);
      assert.ok(f.clearedNet && !f.hitNet, `p${p} lob from (${x / FP}, ${y / FP}) hit the net`);
      const d = pastNet(p, f.landX);
      assert.ok(f.landX >= 0 && d >= 250 * FP, `p${p} lob from (${x / FP}, ${y / FP}) landed ${d / FP}px past the net`);
    }
  }
});

test('a lob near the net is a drop shot just behind the net', () => {
  for (const p of [0, 1]) {
    for (const [x, y] of positions(NET_X - DROP_ZONE + 10 * FP, NET_X - 50 * FP, BALL_R, 140 * FP)) {
      const f = fly(p, mirror(p, x), y, Shot.LOB, false);
      assert.ok(f.clearedNet && !f.hitNet, `p${p} drop from (${x / FP}, ${y / FP}) hit the net`);
      const d = pastNet(p, f.landX);
      assert.ok(f.landX >= 0 && d > 0 && d <= 260 * FP, `p${p} drop from (${x / FP}, ${y / FP}) landed ${d / FP}px past the net`);
    }
  }
});

test('a drive pressed on a low ball right at the net becomes a drop shot instead of hitting the net', () => {
  for (const y of [30, 60, 90]) {
    const f = fly(0, NET_X - 40 * FP, y * FP, Shot.DRIVE, false);
    assert.ok(f.clearedNet && !f.hitNet, `low ball at the net, height ${y}`);
  }
});
