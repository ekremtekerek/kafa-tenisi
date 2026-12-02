import {
  BALL_DRAG_DIV,
  BALL_E_GROUND_D,
  BALL_E_GROUND_N,
  BALL_E_NET_D,
  BALL_E_NET_N,
  BALL_E_WALL_D,
  BALL_E_WALL_N,
  BALL_GROUND_FRICTION_DIV,
  BALL_MAX_V,
  BALL_R,
  BALL_STOP_V,
  CEIL_Y,
  FIELD_W,
  G_BALL,
  NET_H,
  NET_HALF,
} from './constants';
import { NORM, clamp, idiv, isqrt, scale } from './fixed';
import { B_GROUNDED, B_VX, B_VY, B_X, B_Y, Ev } from './state';

/**
 * Pushes the ball out of a circle (cx, cy, r) moving with (cvx, cvy) and
 * reflects the relative velocity with restitution eN/eD.
 * Returns true when the two overlapped.
 */
export function collideBallCircle(
  b: Int32Array,
  o: number,
  cx: number,
  cy: number,
  r: number,
  cvx: number,
  cvy: number,
  eN: number,
  eD: number,
): boolean {
  const dx = b[o + B_X] - cx;
  const dy = b[o + B_Y] - cy;
  const rr = r + BALL_R;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return false;

  const d = isqrt(d2);
  let nx = 0;
  let ny = NORM;
  if (d > 0) {
    nx = idiv(dx * NORM, d);
    ny = idiv(dy * NORM, d);
  }
  const pen = rr - d;
  b[o + B_X] += idiv(nx * pen, NORM);
  b[o + B_Y] += idiv(ny * pen, NORM);

  const rvx = b[o + B_VX] - cvx;
  const rvy = b[o + B_VY] - cvy;
  const vn = idiv(rvx * nx + rvy * ny, NORM);
  if (vn < 0) {
    const j = idiv(-vn * (eD + eN), eD);
    b[o + B_VX] += idiv(j * nx, NORM);
    b[o + B_VY] += idiv(j * ny, NORM);
  }
  return true;
}

export function clampBallSpeed(b: Int32Array, o: number, maxV: number = BALL_MAX_V): void {
  b[o + B_VX] = clamp(b[o + B_VX], -maxV, maxV);
  b[o + B_VY] = clamp(b[o + B_VY], -maxV, maxV);
}

/**
 * Integrates the ball for one tick against the static world (ground, walls,
 * ceiling, net). Works on any buffer + offset so the bot can run predictions
 * on a scratch copy. Returns the raised Ev bits.
 */
/**
 * `w` = court width (FIELD_W, or FIELD_W_2V2 in 2v2); the net stands in the middle.
 * `maxV` = speed cap (FIRE_MAX_V while a fire shot flies).
 */
export function stepBall(b: Int32Array, o: number, w: number = FIELD_W, maxV: number = BALL_MAX_V): number {
  let ev = 0;
  let vx = b[o + B_VX];
  let vy = b[o + B_VY] - G_BALL;
  vx -= idiv(vx, BALL_DRAG_DIV);
  vy -= idiv(vy, BALL_DRAG_DIV);
  vx = clamp(vx, -maxV, maxV);
  vy = clamp(vy, -maxV, maxV);
  let x = b[o + B_X] + vx;
  let y = b[o + B_Y] + vy;
  let grounded = 0;

  // Ground: a bounce event fires only on the landing tick, not while rolling.
  if (y < BALL_R) {
    y = BALL_R;
    if (vy < 0) {
      vy = scale(-vy, BALL_E_GROUND_N, BALL_E_GROUND_D);
      if (vy < BALL_STOP_V) vy = 0;
      vx -= idiv(vx, BALL_GROUND_FRICTION_DIV);
    }
    grounded = 1;
    if (b[o + B_GROUNDED] === 0) ev |= Ev.GROUND;
  }

  if (y > CEIL_Y - BALL_R) {
    y = CEIL_Y - BALL_R;
    if (vy > 0) vy = -scale(vy, BALL_E_WALL_N, BALL_E_WALL_D);
    ev |= Ev.WALL;
  }
  if (x < BALL_R) {
    x = BALL_R;
    if (vx < 0) vx = -scale(vx, BALL_E_WALL_N, BALL_E_WALL_D);
    ev |= Ev.WALL;
  } else if (x > w - BALL_R) {
    x = w - BALL_R;
    if (vx > 0) vx = -scale(vx, BALL_E_WALL_N, BALL_E_WALL_D);
    ev |= Ev.WALL;
  }

  b[o + B_X] = x;
  b[o + B_Y] = y;
  b[o + B_VX] = vx;
  b[o + B_VY] = vy;
  b[o + B_GROUNDED] = grounded;

  // Net: a vertical capsule from (NET_X, 0) to (NET_X, NET_H).
  const cy = clamp(y, 0, NET_H);
  if (collideBallCircle(b, o, w >> 1, cy, NET_HALF, 0, 0, BALL_E_NET_N, BALL_E_NET_D)) {
    ev |= Ev.NET;
  }
  return ev;
}

/**
 * Keeps the ball inside the field after player contacts (a player standing at a
 * wall could otherwise push the ball through it). Returns the raised Ev bits.
 */
export function confineBall(b: Int32Array, o: number, w: number = FIELD_W): number {
  let ev = 0;
  if (b[o + B_X] < BALL_R) {
    b[o + B_X] = BALL_R;
    if (b[o + B_VX] < 0) b[o + B_VX] = -scale(b[o + B_VX], BALL_E_WALL_N, BALL_E_WALL_D);
    ev |= Ev.WALL;
  } else if (b[o + B_X] > w - BALL_R) {
    b[o + B_X] = w - BALL_R;
    if (b[o + B_VX] > 0) b[o + B_VX] = -scale(b[o + B_VX], BALL_E_WALL_N, BALL_E_WALL_D);
    ev |= Ev.WALL;
  }
  if (b[o + B_Y] < BALL_R) {
    b[o + B_Y] = BALL_R;
    if (b[o + B_VY] < 0) b[o + B_VY] = 0;
  } else if (b[o + B_Y] > CEIL_Y - BALL_R) {
    b[o + B_Y] = CEIL_Y - BALL_R;
    if (b[o + B_VY] > 0) b[o + B_VY] = 0;
  }
  return ev;
}
