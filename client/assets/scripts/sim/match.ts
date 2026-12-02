import { clampBallSpeed, collideBallCircle, confineBall, stepBall } from './ball';
import {
  BALL_MAX_V,
  BALL_R,
  FIRE_MAX_V,
  HEADER_LATE_REACH,
  HEADER_LATE_TICKS,
  BODY_E_D,
  BODY_E_N,
  BODY_OY,
  BODY_R,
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
  NET_HALF,
  PLAYER_MIN_X,
  POINTS_TO_WIN,
  POINT_PAUSE_TICKS,
  READY_TICKS,
  KICKOFF_TICKS,
  SERVE_OFFSET_X,
  SERVE_Y,
  TOUCH_GAP_TICKS,
} from './constants';
import { clamp, idiv } from './fixed';
import { Shot, applyShot } from './shots';
import { In } from './input';
import { BASE_STATS, type Stats } from './roster';
import {
  BIG_HEAD_PCT,
  FIRE_PCT,
  METER_MAX,
  METER_START,
  METER_TOUCH,
  POWER_TICKS,
  Power,
  SHRINK_PCT,
  SLOW_PCT,
  SUPER_JUMP_PCT,
  targetsOpponent,
  validPower,
} from './powers';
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
  P_METER,
  P_PW1,
  P_PW2,
  P_T_BIG,
  P_T_FIRE,
  P_T_FREEZE,
  P_T_JUMP,
  P_T_SHRINK,
  P_T_SLOW,
  P_USES,
  P_USES2,
  P_HEAD_GAP,
  S_FIRE,
  S_POWER_EV,
  S_TARGET,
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
  S_NPLAYERS,
  fieldW,
  netX,
  playerCount,
  startX,
  team,
} from './state';

const TOUCH_GAP_MAX = 1 << 20;

/**
 * Clears s and sets up a fresh match. Player 0 serves first. Stats are part
 * of the state, so rollback and desync hashing cover them too.
 */
/** Two equipped super powers per player (ids from sim/powers.ts). */
export type Loadout = readonly [number, number];
/** Match rules (arena challenges use shorter, lower-target matches). */
export interface Rules {
  ticks: number;
  target: number;
}
const NO_POWERS: Loadout = [0, 0];

/** 2v2: the second player of each team (players 2 = left, 3 = right). */
export interface Mates {
  stats: readonly [Stats, Stats];
  loads: readonly [Loadout, Loadout];
}

export function resetMatch(s: Int32Array, statsA: Stats = BASE_STATS, statsB: Stats = BASE_STATS, loadA: Loadout = NO_POWERS, loadB: Loadout = NO_POWERS, rules?: Rules, mates?: Mates): void {
  s.fill(0);
  s[S_NPLAYERS] = mates ? 4 : 2;
  const all: [number, Stats, Loadout][] = [
    [0, statsA, loadA],
    [1, statsB, loadB],
  ];
  if (mates) all.push([2, mates.stats[0], mates.loads[0]], [3, mates.stats[1], mates.loads[1]]);
  for (const [p, st, ld] of all) {
    const o = playerBase(p);
    s[o + P_SPD] = st.spd;
    s[o + P_JMP] = st.jmp;
    s[o + P_PWR] = st.pwr;
    s[o + P_SIZE] = st.size;
    s[o + P_PW1] = validPower(ld[0]);
    s[o + P_PW2] = validPower(ld[1]);
    s[o + P_METER] = s[o + P_PW1] || s[o + P_PW2] ? METER_START : 0;
  }
  s[S_TIME_LEFT] = rules?.ticks ?? MATCH_TICKS;
  s[S_TARGET] = rules?.target ?? POINTS_TO_WIN;
  s[S_WINNER] = -1;
  s[S_LAST_TOUCHER] = -1;
  s[S_POINT_WINNER] = -1;
  s[S_SERVER] = 0;
  resetRally(s);
  s[S_PHASE_TIMER] = KICKOFF_TICKS;
}

function resetRally(s: Int32Array): void {
  const n = playerCount(s);
  for (let p = 0; p < n; p++) {
    const o = playerBase(p);
    s[o + P_X] = startX(s, p);
    s[o + P_Y] = 0;
    s[o + P_VX] = 0;
    s[o + P_VY] = 0;
    s[o + P_GROUNDED] = 1;
    s[o + P_KICK_TIMER] = 0;
    s[o + P_KICK_HIT] = 0;
    s[o + P_TOUCH_GAP] = TOUCH_GAP_MAX;
    s[o + P_HEAD_GAP] = TOUCH_GAP_MAX;
  }
  // The serve drops in front of the server, ready to be kicked or headed over.
  const server = s[S_SERVER];
  // The serving team's first player (0 or 1) serves.
  s[S_BALL + B_X] = startX(s, server) + facing(server) * SERVE_OFFSET_X;
  s[S_BALL + B_Y] = SERVE_Y;
  s[S_BALL + B_VX] = 0;
  s[S_BALL + B_VY] = 0;
  s[S_BALL + B_GROUNDED] = 0;
  s[S_FIRE] = 0;
  s[S_BALL_SIDE] = s[S_SERVER];
  s[S_BOUNCES] = 0;
  s[S_TOUCHES] = 0;
  s[S_LAST_TOUCHER] = -1;
  s[S_PHASE] = Phase.READY;
  s[S_PHASE_TIMER] = READY_TICKS;
}

const INPUTS = new Int32Array(4);

/**
 * Advances the match by exactly one tick. Allocation-free and deterministic.
 * Inputs are per player: A = 0 and B = 1 (the 1v1 pair), C = 2 and D = 3 (2v2 mates).
 */
export function step(s: Int32Array, inputA: number, inputB: number, inputC = 0, inputD = 0): void {
  s[S_TICK]++;
  s[S_EVENTS] = 0;
  s[S_POWER_EV] = 0;
  const phase = s[S_PHASE];
  if (phase === Phase.END) return;
  const n = playerCount(s);
  INPUTS[0] = inputA;
  INPUTS[1] = inputB;
  INPUTS[2] = inputC;
  INPUTS[3] = inputD;

  for (let p = 0; p < n; p++) stepPowers(s, p, INPUTS[p], phase);
  for (let p = 0; p < n; p++) stepPlayer(s, p, INPUTS[p]);

  if (phase === Phase.READY) {
    // The ball hovers at the serve spot; players may already move.
    if (--s[S_PHASE_TIMER] <= 0) s[S_PHASE] = Phase.PLAY;
    return;
  }

  const w = fieldW(s);
  const ballEv = stepBall(s, S_BALL, w, s[S_FIRE] ? FIRE_MAX_V : BALL_MAX_V);
  // A fire shot burns out on the ground or the net; a player touch puts it out too (interact).
  if (ballEv & (Ev.GROUND | Ev.NET)) s[S_FIRE] = 0;
  s[S_EVENTS] |= ballEv;
  for (let p = 0; p < n; p++) interact(s, p);
  clampBallSpeed(s, S_BALL, s[S_FIRE] ? FIRE_MAX_V : BALL_MAX_V);
  s[S_EVENTS] |= confineBall(s, S_BALL, w);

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
  const frozen = s[o + P_T_FREEZE] > 0;
  const dir = frozen ? 0 : (input & In.RIGHT ? 1 : 0) - (input & In.LEFT ? 1 : 0);
  const spd = s[o + P_T_SLOW] > 0 ? idiv(s[o + P_SPD] * SLOW_PCT, 100) : s[o + P_SPD];
  s[o + P_VX] = idiv(dir * MOVE_V * spd, 100);

  // Jump: a press is remembered for a few ticks (jump buffer), so pressing
  // just before landing still jumps. Releasing while rising cuts the jump short.
  if (pressed & In.JUMP && !frozen) s[o + P_JUMP_BUF] = JUMP_BUFFER_TICKS;
  else if (s[o + P_JUMP_BUF] > 0) s[o + P_JUMP_BUF]--;
  if (s[o + P_GROUNDED] === 1 && s[o + P_JUMP_BUF] > 0) {
    const jmp = s[o + P_T_JUMP] > 0 ? idiv(s[o + P_JMP] * SUPER_JUMP_PCT, 100) : s[o + P_JMP];
    s[o + P_VY] = idiv(JUMP_V * jmp, 100);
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
  // Each team stays on its half (teammates may overlap).
  const w = fieldW(s);
  const maxX = (w >> 1) - NET_HALF - HEAD_R;
  x = team(p) === 0 ? clamp(x, PLAYER_MIN_X, maxX) : clamp(x, w - maxX, w - PLAYER_MIN_X);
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

/** An aimed header needs the shot press within this many swing ticks. */
const HEADER_SHOT_TO = KICK_TOTAL - 4;

/**
 * The current swing connects: solve the shot (sim/shots.ts). A live fire power
 * makes it a fire shot and is spent.
 */
function shoot(s: Int32Array, o: number, f: number, pvx: number): void {
  const fire = s[o + P_T_FIRE] > 0;
  applyShot(s, s[o + P_SWING_KIND], f, s[o + P_GROUNDED] === 0, pvx, fire ? idiv(s[o + P_PWR] * FIRE_PCT, 100) : s[o + P_PWR], fire);
  if (fire) {
    // One fire shot per power.
    s[o + P_T_FIRE] = 0;
    s[S_EVENTS] |= Ev.FIRE_HIT;
  }
  s[o + P_KICK_HIT] = 1;
}

/** The ball centre is within `reach` of the circle (cx, cy, r) surface. */
function ballNear(s: Int32Array, cx: number, cy: number, r: number, reach: number): boolean {
  const dx = s[S_BALL + B_X] - cx;
  const dy = s[S_BALL + B_Y] - cy;
  const rr = r + BALL_R + reach;
  return dx * dx + dy * dy <= rr * rr;
}

function interact(s: Int32Array, p: number): void {
  const o = playerBase(p);
  const f = facing(p);
  const px = s[o + P_X];
  const py = s[o + P_Y];
  const pvx = s[o + P_VX];
  const pvy = s[o + P_VY];
  let contact = false;
  let shot = false;

  const k = kickFrame(s, p);
  // While the swing is live, any part the ball meets makes the shot: the button never does nothing.
  const live = k >= KICK_ACTIVE_FROM && k <= KICK_ACTIVE_TO && s[o + P_KICK_HIT] === 0;
  if (k >= 0) {
    const fx = px + f * swingFootX(s, p, k);
    const fy = py + swingFootY(s, p, k);
    if (collideBallCircle(s, S_BALL, fx, fy, FOOT_KICK_R, pvx, pvy, BODY_E_N, BODY_E_D)) {
      if (live) {
        shoot(s, o, f, pvx);
        shot = true;
      }
      contact = true;
    }
  } else if (collideBallCircle(s, S_BALL, px + f * FOOT_REST_OX, py + FOOT_REST_OY, FOOT_REST_R, pvx, pvy, BODY_E_N, BODY_E_D)) {
    s[S_EVENTS] |= Ev.BODY;
    contact = true;
  }

  if (collideBallCircle(s, S_BALL, px, py + BODY_OY, BODY_R, pvx, pvy, BODY_E_N, BODY_E_D)) {
    if (live && s[o + P_KICK_HIT] === 0) {
      // A ball that comes in at the chest during a swing is volleyed away, not dropped.
      shoot(s, o, f, pvx);
      shot = true;
    } else s[S_EVENTS] |= Ev.BODY;
    contact = true;
  }
  if (s[o + P_HEAD_GAP] < TOUCH_GAP_MAX) s[o + P_HEAD_GAP]++;
  const hy = py + headCenterY(s, p);
  const hr = headRadius(s, p);
  if (collideBallCircle(s, S_BALL, px, hy, hr, pvx, pvy, HEAD_E_N, HEAD_E_D)) {
    const k2 = kickFrame(s, p);
    if (s[o + P_KICK_HIT] === 0 && k2 >= 0 && k2 <= HEADER_SHOT_TO) {
      // Shot button pressed as the ball meets the head: an aimed header, like a
      // kick (drive or lob over the net).
      shoot(s, o, f, pvx);
      shot = true;
      // The head did it: no foot swing after the header (it could touch the ball again).
      s[o + P_KICK_TIMER] = 0;
      s[S_EVENTS] |= Ev.HEAD_SHOT;
    } else if (s[S_BALL + B_Y] > hy - (hr >> 2)) {
      // Plain header (no button): a forward, upward nod unless the ball only grazed the chin.
      s[S_BALL + B_VY] += HEAD_BONUS_UP;
      s[S_BALL + B_VX] += f * HEAD_BONUS_FWD;
    }
    s[o + P_HEAD_GAP] = 0;
    s[S_EVENTS] |= Ev.HEAD;
    contact = true;
  } else if (k === 0 && s[o + P_KICK_HIT] === 0 && s[o + P_HEAD_GAP] <= HEADER_LATE_TICKS && ballNear(s, px, hy, hr, HEADER_LATE_REACH)) {
    // The press came a moment after the ball met the head: still an aimed header.
    shoot(s, o, f, pvx);
    shot = true;
    s[o + P_KICK_TIMER] = 0;
    s[S_EVENTS] |= Ev.HEAD_SHOT | Ev.HEAD;
    contact = true;
  }
  // Any other touch puts a fire ball out (it may bounce off fast, but no faster than normal).
  if (contact && !shot) s[S_FIRE] = 0;

  if (contact) {
    if (s[o + P_TOUCH_GAP] >= TOUCH_GAP_TICKS) registerTouch(s, p);
    s[o + P_TOUCH_GAP] = 0;
  } else if (s[o + P_TOUCH_GAP] < TOUCH_GAP_MAX) {
    s[o + P_TOUCH_GAP]++;
  }
}

/** Head scale in percent: size stat and big-head / shrink effects. */
export function headPct(s: Int32Array, p: number): number {
  const o = playerBase(p);
  let pct = s[o + P_SIZE];
  if (s[o + P_T_BIG] > 0) pct = idiv(pct * BIG_HEAD_PCT, 100);
  else if (s[o + P_T_SHRINK] > 0) pct = idiv(pct * SHRINK_PCT, 100);
  return pct;
}

/** Head collision radius including the size stat and big-head / shrink effects. */
export function headRadius(s: Int32Array, p: number): number {
  return idiv(HEAD_R * headPct(s, p), 100);
}

/**
 * Head centre height above the feet. The whole figure scales from the feet
 * (it stays on the ground), so a smaller head also sits lower.
 */
export function headCenterY(s: Int32Array, p: number): number {
  return idiv(HEAD_OY * headPct(s, p), 100);
}

const EFFECT_SLOTS = [P_T_FREEZE, P_T_SLOW, P_T_SHRINK, P_T_BIG, P_T_JUMP, P_T_FIRE];

/** Effect timers, meter fill and firing (a full meter fires one power). */
function stepPowers(s: Int32Array, p: number, input: number, phase: number): void {
  const o = playerBase(p);
  for (let i = 0; i < EFFECT_SLOTS.length; i++) if (s[o + EFFECT_SLOTS[i]] > 0) s[o + EFFECT_SLOTS[i]]--;
  // Each equipped power can be fired once per match; the meter stops once both are spent.
  if (!powersLeft(s, p)) {
    s[o + P_METER] = 0;
    return;
  }
  if (phase === Phase.PLAY && s[o + P_METER] < METER_MAX) s[o + P_METER]++;
  const pressed = input & ~s[o + P_PREV_INPUT];
  const id = pressed & In.POWER1 && s[o + P_USES] === 0 ? s[o + P_PW1] : pressed & In.POWER2 && s[o + P_USES2] === 0 ? s[o + P_PW2] : 0;
  if (!id || s[o + P_METER] < METER_MAX || phase === Phase.END) return;
  s[o + P_METER] = 0;
  s[o + (pressed & In.POWER1 ? P_USES : P_USES2)]++;
  // The opponent facing you (0 <-> 1, 2 <-> 3).
  const target = targetsOpponent(id) ? playerBase(p ^ 1) : o;
  const slot = id === Power.FREEZE ? P_T_FREEZE : id === Power.SLOW ? P_T_SLOW : id === Power.SHRINK ? P_T_SHRINK : id === Power.BIG_HEAD ? P_T_BIG : id === Power.SUPER_JUMP ? P_T_JUMP : P_T_FIRE;
  s[target + slot] = POWER_TICKS[id as Power];
  // Big head and shrink cancel each other on the same player.
  if (slot === P_T_BIG) s[target + P_T_SHRINK] = 0;
  if (slot === P_T_SHRINK) s[target + P_T_BIG] = 0;
  s[S_EVENTS] |= Ev.POWER;
  s[S_POWER_EV] = p * 16 + id;
}

/** True while player p still has an equipped, unused power. */
export function powersLeft(s: Int32Array, p: number): boolean {
  const o = playerBase(p);
  return (s[o + P_PW1] !== 0 && s[o + P_USES] === 0) || (s[o + P_PW2] !== 0 && s[o + P_USES2] === 0);
}

function registerTouch(s: Int32Array, p: number): void {
  const m = playerBase(p) + P_METER;
  if (powersLeft(s, p)) s[m] = Math.min(METER_MAX, s[m] + METER_TOUCH);
  // Touches are counted per TEAM, so 2v2 mates can pass to each other.
  if (s[S_BALL_SIDE] !== team(p)) return;
  s[S_TOUCHES]++;
  s[S_LAST_TOUCHER] = p;
}

function applyRules(s: Int32Array): void {
  const side = s[S_BALL + B_X] < netX(s) ? 0 : 1;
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
  if (s[S_SCORE_A + winner] >= s[S_TARGET] || s[S_GOLDEN] === 1) {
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
