import { clampBallSpeed, collideBallCircle, confineBall, stepBall } from './ball';
import {
  BODY_E_D,
  BODY_E_N,
  BODY_OY,
  BODY_R,
  FIELD_W,
  FOOT_KICK_R,
  FOOT_REST_OX,
  FOOT_REST_OY,
  FOOT_REST_R,
  G_PLAYER,
  HEAD_BONUS_FWD,
  HEAD_BONUS_UP,
  HEAD_E_D,
  HEAD_E_N,
  HEAD_OY,
  HEAD_R,
  JUMP_V,
  KICK_ACTIVE_FROM,
  KICK_ACTIVE_TO,
  KICK_DRIVE_X,
  KICK_DRIVE_Y,
  KICK_LOB_BELOW_Y,
  KICK_LOB_X,
  KICK_LOB_Y,
  KICK_PATH_X,
  KICK_PATH_Y,
  KICK_SMASH_ABOVE_Y,
  KICK_SMASH_X,
  KICK_SMASH_Y,
  KICK_TOTAL,
  MATCH_TICKS,
  MAX_BOUNCES,
  MAX_TOUCHES,
  MOVE_V,
  NET_X,
  PLAYER_MAX_X,
  PLAYER_MIN_X,
  POINTS_TO_WIN,
  POINT_PAUSE_TICKS,
  READY_TICKS,
  SERVE_OFFSET_X,
  SERVE_Y,
  START_X_A,
  START_X_B,
  TOUCH_GAP_TICKS,
  BALL_R,
} from './constants';
import { clamp, idiv } from './fixed';
import { In } from './input';
import {
  B_GROUNDED,
  B_VX,
  B_VY,
  B_X,
  B_Y,
  Ev,
  P_GROUNDED,
  P_KICK_HIT,
  P_KICK_TIMER,
  P_PREV_INPUT,
  P_TOUCH_GAP,
  P_VX,
  P_VY,
  P_X,
  P_Y,
  Phase,
  Reason,
  S_BALL,
  S_BALL_SIDE,
  S_BOUNCES,
  S_EVENTS,
  S_GOLDEN,
  S_LAST_TOUCHER,
  S_PHASE,
  S_PHASE_TIMER,
  S_POINT_REASON,
  S_POINT_WINNER,
  S_SCORE_A,
  S_SCORE_B,
  S_SERVER,
  S_TICK,
  S_TIME_LEFT,
  S_TOUCHES,
  S_WINNER,
  facing,
  playerBase,
} from './state';

const TOUCH_GAP_MAX = 1 << 20;

/** Clears s and sets up a fresh match. Player 0 serves first. */
export function resetMatch(s: Int32Array): void {
  s.fill(0);
  s[S_TIME_LEFT] = MATCH_TICKS;
  s[S_WINNER] = -1;
  s[S_LAST_TOUCHER] = -1;
  s[S_POINT_WINNER] = -1;
  s[S_SERVER] = 0;
  resetRally(s);
}

function resetRally(s: Int32Array): void {
  for (let p = 0; p < 2; p++) {
    const o = playerBase(p);
    s[o + P_X] = p === 0 ? START_X_A : START_X_B;
    s[o + P_Y] = 0;
    s[o + P_VX] = 0;
    s[o + P_VY] = 0;
    s[o + P_GROUNDED] = 1;
    s[o + P_KICK_TIMER] = 0;
    s[o + P_KICK_HIT] = 0;
    s[o + P_TOUCH_GAP] = TOUCH_GAP_MAX;
  }
  // The serve drops in front of the server, ready to be kicked or headed over.
  const server = s[S_SERVER];
  s[S_BALL + B_X] = (server === 0 ? START_X_A : START_X_B) + facing(server) * SERVE_OFFSET_X;
  s[S_BALL + B_Y] = SERVE_Y;
  s[S_BALL + B_VX] = 0;
  s[S_BALL + B_VY] = 0;
  s[S_BALL + B_GROUNDED] = 0;
  s[S_BALL_SIDE] = s[S_SERVER];
  s[S_BOUNCES] = 0;
  s[S_TOUCHES] = 0;
  s[S_LAST_TOUCHER] = -1;
  s[S_PHASE] = Phase.READY;
  s[S_PHASE_TIMER] = READY_TICKS;
}

/** Advances the match by exactly one tick. Allocation-free and deterministic. */
export function step(s: Int32Array, inputA: number, inputB: number): void {
  s[S_TICK]++;
  s[S_EVENTS] = 0;
  const phase = s[S_PHASE];
  if (phase === Phase.END) return;

  stepPlayer(s, 0, inputA);
  stepPlayer(s, 1, inputB);

  if (phase === Phase.READY) {
    // The ball hovers at the serve spot; players may already move.
    if (--s[S_PHASE_TIMER] <= 0) s[S_PHASE] = Phase.PLAY;
    return;
  }

  s[S_EVENTS] |= stepBall(s, S_BALL);
  interact(s, 0);
  interact(s, 1);
  clampBallSpeed(s, S_BALL);
  s[S_EVENTS] |= confineBall(s, S_BALL);

  if (phase === Phase.POINT) {
    if (--s[S_PHASE_TIMER] <= 0) resetRally(s);
    return;
  }
  applyRules(s);
}

function stepPlayer(s: Int32Array, p: number, input: number): void {
  const o = playerBase(p);
  const prev = s[o + P_PREV_INPUT];
  const dir = (input & In.RIGHT ? 1 : 0) - (input & In.LEFT ? 1 : 0);
  s[o + P_VX] = dir * MOVE_V;

  if (s[o + P_GROUNDED] === 1) {
    if (input & In.JUMP) {
      s[o + P_VY] = JUMP_V;
      s[o + P_GROUNDED] = 0;
      s[S_EVENTS] |= Ev.JUMP;
    }
  }
  if (s[o + P_GROUNDED] === 0) s[o + P_VY] -= G_PLAYER;

  let x = s[o + P_X] + s[o + P_VX];
  let y = s[o + P_Y] + s[o + P_VY];
  if (y <= 0) {
    y = 0;
    s[o + P_VY] = 0;
    s[o + P_GROUNDED] = 1;
  }
  x = p === 0 ? clamp(x, PLAYER_MIN_X, PLAYER_MAX_X) : clamp(x, FIELD_W - PLAYER_MAX_X, FIELD_W - PLAYER_MIN_X);
  s[o + P_X] = x;
  s[o + P_Y] = y;

  if (s[o + P_KICK_TIMER] > 0) s[o + P_KICK_TIMER]--;
  if (input & In.KICK && !(prev & In.KICK) && s[o + P_KICK_TIMER] === 0) {
    s[o + P_KICK_TIMER] = KICK_TOTAL;
    s[o + P_KICK_HIT] = 0;
    s[S_EVENTS] |= Ev.KICK_SWING;
  }
  s[o + P_PREV_INPUT] = input;
}

/** Index into KICK_PATH_* for the current swing, or -1 when not kicking. */
export function kickFrame(s: Int32Array, p: number): number {
  const t = s[playerBase(p) + P_KICK_TIMER];
  return t > 0 ? KICK_TOTAL - t : -1;
}

function interact(s: Int32Array, p: number): void {
  const o = playerBase(p);
  const f = facing(p);
  const px = s[o + P_X];
  const py = s[o + P_Y];
  const pvx = s[o + P_VX];
  const pvy = s[o + P_VY];
  let contact = false;

  const k = kickFrame(s, p);
  if (k >= 0) {
    const fx = px + f * KICK_PATH_X[k];
    const fy = py + KICK_PATH_Y[k];
    if (k >= KICK_ACTIVE_FROM && k <= KICK_ACTIVE_TO && s[o + P_KICK_HIT] === 0) {
      if (collideBallCircle(s, S_BALL, fx, fy, FOOT_KICK_R, pvx, pvy, BODY_E_N, BODY_E_D)) {
        applyKick(s, p, f, pvx);
        s[o + P_KICK_HIT] = 1;
        contact = true;
      }
    } else if (collideBallCircle(s, S_BALL, fx, fy, FOOT_KICK_R, pvx, pvy, BODY_E_N, BODY_E_D)) {
      contact = true;
    }
  } else if (collideBallCircle(s, S_BALL, px + f * FOOT_REST_OX, py + FOOT_REST_OY, FOOT_REST_R, pvx, pvy, BODY_E_N, BODY_E_D)) {
    s[S_EVENTS] |= Ev.BODY;
    contact = true;
  }

  if (collideBallCircle(s, S_BALL, px, py + BODY_OY, BODY_R, pvx, pvy, BODY_E_N, BODY_E_D)) {
    s[S_EVENTS] |= Ev.BODY;
    contact = true;
  }
  if (collideBallCircle(s, S_BALL, px, py + HEAD_OY, HEAD_R, pvx, pvy, HEAD_E_N, HEAD_E_D)) {
    // Only boost when the ball is above the head center: a real header.
    if (s[S_BALL + B_Y] > py + HEAD_OY) {
      s[S_BALL + B_VY] += HEAD_BONUS_UP;
      s[S_BALL + B_VX] += f * HEAD_BONUS_FWD;
    }
    s[S_EVENTS] |= Ev.HEAD;
    contact = true;
  }

  if (contact) {
    if (s[o + P_TOUCH_GAP] >= TOUCH_GAP_TICKS) registerTouch(s, p);
    s[o + P_TOUCH_GAP] = 0;
  } else if (s[o + P_TOUCH_GAP] < TOUCH_GAP_MAX) {
    s[o + P_TOUCH_GAP]++;
  }
}

function applyKick(s: Int32Array, p: number, f: number, pvx: number): void {
  const o = playerBase(p);
  const by = s[S_BALL + B_Y];
  let vx: number;
  let vy: number;
  if (s[o + P_GROUNDED] === 0 && by > KICK_SMASH_ABOVE_Y) {
    vx = KICK_SMASH_X;
    vy = KICK_SMASH_Y;
    s[S_EVENTS] |= Ev.SMASH;
  } else if (by < KICK_LOB_BELOW_Y + BALL_R) {
    vx = KICK_LOB_X;
    vy = KICK_LOB_Y;
  } else {
    vx = KICK_DRIVE_X;
    vy = KICK_DRIVE_Y;
  }
  s[S_BALL + B_VX] = f * vx + idiv(pvx, 2);
  s[S_BALL + B_VY] = vy;
  s[S_EVENTS] |= Ev.KICK_HIT;
}

function registerTouch(s: Int32Array, p: number): void {
  if (s[S_BALL_SIDE] !== p) return;
  s[S_TOUCHES]++;
  s[S_LAST_TOUCHER] = p;
}

function applyRules(s: Int32Array): void {
  const side = s[S_BALL + B_X] < NET_X ? 0 : 1;
  if (side !== s[S_BALL_SIDE]) {
    s[S_BALL_SIDE] = side;
    s[S_BOUNCES] = 0;
    s[S_TOUCHES] = 0;
  }
  if (s[S_EVENTS] & Ev.GROUND) s[S_BOUNCES]++;
  // A ball that stopped bouncing is dead: same as a second bounce.
  if (s[S_BALL + B_GROUNDED] === 1 && s[S_BALL + B_VY] === 0) s[S_BOUNCES] = MAX_BOUNCES + 1;

  if (s[S_BOUNCES] > MAX_BOUNCES) {
    awardPoint(s, 1 - side, Reason.BOUNCES);
    return;
  }
  if (s[S_TOUCHES] > MAX_TOUCHES) {
    awardPoint(s, 1 - side, Reason.TOUCHES);
    return;
  }

  if (--s[S_TIME_LEFT] <= 0 && s[S_GOLDEN] === 0) {
    s[S_TIME_LEFT] = 0;
    const a = s[S_SCORE_A];
    const b = s[S_SCORE_B];
    if (a === b) {
      s[S_GOLDEN] = 1;
    } else {
      endMatch(s, a > b ? 0 : 1, Reason.TIME);
    }
  }
  if (s[S_TIME_LEFT] < 0) s[S_TIME_LEFT] = 0;
}

function awardPoint(s: Int32Array, winner: number, reason: number): void {
  s[S_SCORE_A + winner]++;
  s[S_POINT_WINNER] = winner;
  s[S_POINT_REASON] = reason;
  s[S_SERVER] = 1 - winner;
  s[S_EVENTS] |= Ev.POINT;
  if (s[S_SCORE_A + winner] >= POINTS_TO_WIN || s[S_GOLDEN] === 1) {
    endMatch(s, winner, reason);
    return;
  }
  s[S_PHASE] = Phase.POINT;
  s[S_PHASE_TIMER] = POINT_PAUSE_TICKS;
}

function endMatch(s: Int32Array, winner: number, reason: number): void {
  s[S_WINNER] = winner;
  s[S_POINT_REASON] = reason;
  s[S_PHASE] = Phase.END;
  s[S_EVENTS] |= Ev.END;
}
