import { BALL_DRAG_DIV, BALL_MAX_V, BALL_R, FIRE_MAX_V, FP, G_BALL, NET_H, NET_HALF } from './constants';
import { clamp, idiv, isqrt } from './fixed';
import { B_VX, B_VY, B_X, B_Y, Ev, S_BALL, S_EVENTS, S_FIRE, netX } from './state';

/**
 * Assisted shots: the player chooses the KIND of shot, the game solves the
 * trajectory so it clears the net. Comfortable on a touch screen, and skill
 * stays in timing, position and shot choice. Integer math only (deterministic).
 */

export const Shot = {
  /** Hard flat drive; a smash when hit in the air above the net. */
  DRIVE: 0,
  /** High deep lob; a short drop shot when close to the net. */
  LOB: 1,
} as const;

export const DRIVE_VX = 4300;
/** A drive never climbs steeper than this: close to the net it trades speed for arc. */
export const DRIVE_MAX_VY = 3700;
export const DRIVE_MIN_VX = 1800;
export const SMASH_VX = 5300;
export const SMASH_VY = -1700;
/** A drive becomes a smash when hit airborne with the ball this high. */
export const SMASH_MIN_Y = NET_H + 36 * FP;
/** ...and this close to the net (horizontal distance). */
export const SMASH_MAX_DIST = 300 * FP;
export const LOB_LAND_DEPTH = 430 * FP;
export const LOB_MIN_APEX = 360 * FP;
/** Lob pressed this close to the net becomes a drop shot. */
export const DROP_ZONE = 230 * FP;
export const DROP_LAND_DEPTH = 120 * FP;
export const DROP_APEX = NET_H + 95 * FP;

/** Ticks for the ball to cover `dist` at `speed` (>= 1). */
function ticksFor(dist: number, speed: number): number {
  return Math.max(1, idiv(dist, speed));
}

/** Ball centre must stay this far from the net-top point to pass without touching. */
const CAP = BALL_R + NET_HALF;
/** Ball centre height that passes over the net top with a safety margin (covers drag). */
const CAP_CLEAR_Y = NET_H + CAP + 14 * FP;

/** Height after n ticks with the integrator's discrete gravity (no drag). */
function heightAt(fromY: number, vy: number, n: number): number {
  return fromY + n * vy - idiv(G_BALL * n * (n + 1), 2);
}

/** Upward speed so that after t ticks the ball is at targetY (discrete gravity, no drag). */
function vyToReach(fromY: number, targetY: number, t: number): number {
  return idiv(targetY - fromY, t) + idiv(G_BALL * (t + 1), 2);
}

/**
 * Minimal upward speed so the ball is above CAP_CLEAR_Y both when it enters
 * and when it leaves the zone around the net top. A parabola cannot dip
 * between two points that are both above the line, so the whole pass is clear.
 */
function vyToClearNet(by: number, toNet: number, vx: number): number {
  const t1 = ticksFor(Math.max(FP, toNet - CAP), vx);
  const t2 = ticksFor(toNet + CAP, vx);
  return Math.max(vyToReach(by, CAP_CLEAR_Y, t1), vyToReach(by, CAP_CLEAR_Y, t2));
}

/** Compensates horizontal air drag over a flight of t ticks (first-order). */
function dragComp(v: number, t: number): number {
  const keep = Math.max(BALL_DRAG_DIV, 2 * BALL_DRAG_DIV - t);
  return idiv(v * 2 * BALL_DRAG_DIV, keep);
}

/**
 * Sets the ball velocity for a shot by the player facing f (+1 left player,
 * -1 right player). `airborne` is the shooter's state at contact.
 */
/**
 * `pwr` = shooter power stat in percent: scales drive/smash pace (arcs still clear the net).
 * `fire` = a fire shot: always a drive/smash, and its pace may go up to FIRE_MAX_V.
 */
export function applyShot(s: Int32Array, kindIn: number, f: number, airborne: boolean, playerVx: number, pwr = 100, fire = false): void {
  let kind = fire ? Shot.DRIVE : kindIn;
  const maxV = fire ? FIRE_MAX_V : BALL_MAX_V;
  const bx = s[S_BALL + B_X];
  const by = s[S_BALL + B_Y];
  // Distance to the net along the shot direction (>0 on the shooter's side).
  const toNet = Math.max(BALL_R, (netX(s) - bx) * f);
  let vx = 0;
  let vy = 0;

  if (kind === Shot.DRIVE) {
    if (airborne && by >= SMASH_MIN_Y && toNet <= SMASH_MAX_DIST) {
      // Smash: as steep as possible while still clearing the net.
      vx = idiv(SMASH_VX * pwr, 100);
      vy = Math.max(SMASH_VY, vyToClearNet(by, toNet, vx));
      s[S_EVENTS] |= Ev.SMASH;
    } else {
      // Drive: the flattest arc that clears the net, a little faster when running into it.
      const run = playerVx * f > 0 ? idiv(playerVx * f, 4) : 0;
      vx = idiv(DRIVE_VX * pwr, 100) + run;
      vy = vyToClearNet(by, toNet, vx);
      while (vy > DRIVE_MAX_VY && vx > DRIVE_MIN_VX) {
        vx -= 250;
        vy = vyToClearNet(by, toNet, vx);
      }
      // A low ball right at the net cannot be driven over: it becomes a drop shot.
      if (vy > DRIVE_MAX_VY) kind = Shot.LOB;
    }
  }
  if (kind === Shot.LOB) {
    const drop = toNet <= DROP_ZONE;
    const landX = drop ? DROP_LAND_DEPTH : LOB_LAND_DEPTH;
    let apex = drop ? Math.max(DROP_APEX, by + 30 * FP) : Math.max(LOB_MIN_APEX, by + 80 * FP);
    vx = 0;
    vy = 0;
    // Raise the arc until the ball passes over the net top (deterministic, bounded).
    for (let i = 0; i < 12; i++) {
      vy = isqrt(2 * G_BALL * (apex - by));
      const tUp = idiv(vy, G_BALL);
      const tDown = isqrt(idiv(2 * (apex - BALL_R), G_BALL));
      const t = Math.max(1, tUp + tDown);
      vx = dragComp(idiv(toNet + landX, t), t);
      const t1 = vx > 0 ? idiv(Math.max(0, toNet - CAP), vx) : 0;
      const t2 = vx > 0 ? idiv(toNet + CAP, vx) : 0;
      if (heightAt(by, vy, t1) >= CAP_CLEAR_Y && heightAt(by, vy, t2) >= CAP_CLEAR_Y) break;
      apex += 20 * FP;
    }
  }

  s[S_BALL + B_VX] = f * clamp(vx, 0, maxV);
  s[S_BALL + B_VY] = clamp(vy, -maxV, maxV);
  s[S_FIRE] = fire ? 1 : 0;
  s[S_EVENTS] |= Ev.KICK_HIT;
}
