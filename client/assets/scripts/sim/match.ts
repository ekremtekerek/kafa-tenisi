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
  G_PLAYER_HOLD,
  HEAD_BONUS_FWD,
  HEAD_BONUS_UP,
  HEAD_E_D,
  HEAD_E_N,
  HEAD_OY,
  HEAD_R,
  JUMP_BUFFER_TICKS,
  JUMP_CUT_D,
  JUMP_CUT_N,
  JUMP_V,
  KICK_AIR_LIFT,
  KICK_AIR_REACH,
  KICK_BUFFER_TICKS,
  KICK_ACTIVE_FROM,
  KICK_ACTIVE_TO,
  KICK_PATH_X,
  KICK_PATH_Y,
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
  KICKOFF_TICKS,
  SERVE_OFFSET_X,
  SERVE_Y,
  START_X_A,
  START_X_B,
  TOUCH_GAP_TICKS,
} from './constants';
import { clamp, idiv } from './fixed';
import { Shot, applyShot } from './shots';
import { In } from './input';
import { BASE_STATS, type Stats } from './roster';
import {
  B_GROUNDED,
  B_VX,
  B_VY,
  B_X,
  B_Y,
  Ev,
  P_GROUNDED,
  P_JUMP_BUF,
  P_JUMP_CUT,
  P_KICK_BUF,
  P_KICK_BUF_KIND,
  P_KICK_HIT,
  P_KICK_TIMER,
  P_PREV_INPUT,
  P_SWING_AIR,
  P_JMP,
  P_PWR,
  P_SIZE,
  P_SPD,
  P_SWING_KIND,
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

/**
 * Clears s and sets up a fresh match. Player 0 serves first. Stats are part
 * of the state, so rollback and desync hashing cover them too.
 */
export function resetMatch(s: Int32Array, statsA: Stats = BASE_STATS, statsB: Stats = BASE_STATS): void {
  s.fill(0);
  for (const [p, st] of [
    [0, statsA],
    [1, statsB],
  ] as const) {
    const o = playerBase(p);
    s[o + P_SPD] = st.spd;
    s[o + P_JMP] = st.jmp;
    s[o + P_PWR] = st.pwr;
    s[o + P_SIZE] = st.size;
  }
  s[S_TIME_LEFT] = MATCH_TICKS;
  s[S_WINNER] = -1;
  s[S_LAST_TOUCHER] = -1;
  s[S_POINT_WINNER] = -1;
  s[S_SERVER] = 0;
  resetRally(s);
  s[S_PHASE_TIMER] = KICKOFF_TICKS;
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
  const pressed = input & ~prev;
  const dir = (input & In.RIGHT ? 1 : 0) - (input & In.LEFT ? 1 : 0);
  s[o + P_VX] = idiv(dir * MOVE_V * s[o + P_SPD], 100);

  // Jump: a press is remembered for a few ticks (jump buffer), so pressing
  // just before landing still jumps. Releasing while rising cuts the jump short.
  if (pressed & In.JUMP) s[o + P_JUMP_BUF] = JUMP_BUFFER_TICKS;
  else if (s[o + P_JUMP_BUF] > 0) s[o + P_JUMP_BUF]--;
  if (s[o + P_GROUNDED] === 1 && s[o + P_JUMP_BUF] > 0) {
    s[o + P_VY] = idiv(JUMP_V * s[o + P_JMP], 100);
    s[o + P_GROUNDED] = 0;
    s[o + P_JUMP_BUF] = 0;
    s[o + P_JUMP_CUT] = 0;
    s[S_EVENTS] |= Ev.JUMP;
  } else if (s[o + P_GROUNDED] === 0 && !(input & In.JUMP) && s[o + P_VY] > 0 && s[o + P_JUMP_CUT] === 0) {
    s[o + P_VY] = idiv(s[o + P_VY] * JUMP_CUT_N, JUMP_CUT_D);
    s[o + P_JUMP_CUT] = 1;
  }
  if (s[o + P_GROUNDED] === 0) {
    // Variable jump: holding the button while rising floats higher (tap = hop).
    const holding = (input & In.JUMP) !== 0 && s[o + P_VY] > 0 && s[o + P_JUMP_CUT] === 0;
    s[o + P_VY] -= holding ? G_PLAYER_HOLD : G_PLAYER;
  }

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

  // Shots: a press during the previous swing is buffered and fires as soon as it ends.
  if (s[o + P_KICK_TIMER] > 0) s[o + P_KICK_TIMER]--;
  if (pressed & (In.KICK | In.LOB)) {
    s[o + P_KICK_BUF] = KICK_BUFFER_TICKS;
    s[o + P_KICK_BUF_KIND] = pressed & In.LOB ? Shot.LOB : Shot.DRIVE;
  } else if (s[o + P_KICK_BUF] > 0) {
    s[o + P_KICK_BUF]--;
  }
  if (s[o + P_KICK_BUF] > 0 && s[o + P_KICK_TIMER] === 0) {
    s[o + P_KICK_TIMER] = KICK_TOTAL;
    s[o + P_KICK_HIT] = 0;
    s[o + P_SWING_KIND] = s[o + P_KICK_BUF_KIND];
    s[o + P_SWING_AIR] = s[o + P_GROUNDED] === 1 ? 0 : 1;
    s[o + P_KICK_BUF] = 0;
    s[S_EVENTS] |= Ev.KICK_SWING;
  }
  s[o + P_PREV_INPUT] = input;
}

/** Foot offset (x for a player facing +x, y) of the current swing frame k. */
export function swingFootX(s: Int32Array, p: number, k: number): number {
  return KICK_PATH_X[k] + (s[playerBase(p) + P_SWING_AIR] ? KICK_AIR_REACH : 0);
}

export function swingFootY(s: Int32Array, p: number, k: number): number {
  return KICK_PATH_Y[k] + (s[playerBase(p) + P_SWING_AIR] ? KICK_AIR_LIFT : 0);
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
    const fx = px + f * swingFootX(s, p, k);
    const fy = py + swingFootY(s, p, k);
    if (k >= KICK_ACTIVE_FROM && k <= KICK_ACTIVE_TO && s[o + P_KICK_HIT] === 0) {
      if (collideBallCircle(s, S_BALL, fx, fy, FOOT_KICK_R, pvx, pvy, BODY_E_N, BODY_E_D)) {
        applyShot(s, s[o + P_SWING_KIND], f, s[o + P_GROUNDED] === 0, pvx, s[o + P_PWR]);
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
  if (collideBallCircle(s, S_BALL, px, py + HEAD_OY, idiv(HEAD_R * s[o + P_SIZE], 100), pvx, pvy, HEAD_E_N, HEAD_E_D)) {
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
