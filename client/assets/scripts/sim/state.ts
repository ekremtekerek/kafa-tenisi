/**
 * The whole match state lives in one Int32Array.
 * - save/restore for rollback is a single typed-array copy (no allocation),
 * - hashing for desync detection is a linear scan,
 * - the renderer reads it without any object churn.
 */

export const Phase = {
  READY: 0,
  PLAY: 1,
  POINT: 2,
  END: 3,
} as const;

export const Reason = {
  NONE: 0,
  BOUNCES: 1,
  TOUCHES: 2,
  TIME: 3,
} as const;

/** Event bits raised during a tick (sound, particles, haptics). */
export const Ev = {
  GROUND: 1 << 0,
  WALL: 1 << 1,
  NET: 1 << 2,
  HEAD: 1 << 3,
  BODY: 1 << 4,
  KICK_SWING: 1 << 5,
  KICK_HIT: 1 << 6,
  POINT: 1 << 7,
  JUMP: 1 << 8,
  END: 1 << 9,
  SMASH: 1 << 10,
} as const;

// --- Global slots ---------------------------------------------------------------
export const S_TICK = 0;
export const S_PHASE = 1;
export const S_PHASE_TIMER = 2;
export const S_TIME_LEFT = 3;
export const S_SCORE_A = 4;
export const S_SCORE_B = 5;
export const S_SERVER = 6;
export const S_GOLDEN = 7;
export const S_WINNER = 8;
export const S_EVENTS = 9;
export const S_BALL_SIDE = 10;
export const S_BOUNCES = 11;
export const S_TOUCHES = 12;
export const S_LAST_TOUCHER = 13;
export const S_POINT_WINNER = 14;
export const S_POINT_REASON = 15;

// --- Ball block (contiguous so the same integrator runs on a scratch buffer) ------
export const S_BALL = 16;
export const B_X = 0;
export const B_Y = 1;
export const B_VX = 2;
export const B_VY = 3;
export const B_GROUNDED = 4;
export const BALL_SIZE = 5;

// --- Player blocks ---------------------------------------------------------------
export const S_PLAYERS = 24;
export const PLAYER_SIZE = 20;
export const P_X = 0;
export const P_Y = 1;
export const P_VX = 2;
export const P_VY = 3;
export const P_GROUNDED = 4;
export const P_KICK_TIMER = 5;
export const P_KICK_HIT = 6;
export const P_PREV_INPUT = 7;
export const P_TOUCH_GAP = 8;
/** Ticks left in which a jump press is still honoured on landing. */
export const P_JUMP_BUF = 9;
/** 1 once the current jump was shortened by releasing the button. */
export const P_JUMP_CUT = 10;
/** Shot kind of the current swing (Shot.DRIVE / Shot.LOB). */
export const P_SWING_KIND = 11;
/** Ticks left in which an early shot press starts a swing once the previous ends. */
export const P_KICK_BUF = 12;
export const P_KICK_BUF_KIND = 13;
/** 1 when the current swing started in the air (volley path). */
export const P_SWING_AIR = 14;
/** Character stats in percent of base physics (sim/roster.ts); fixed for the match. */
export const P_SPD = 15;
export const P_JMP = 16;
export const P_PWR = 17;
export const P_SIZE = 18;

export const STATE_SIZE = S_PLAYERS + PLAYER_SIZE * 2;

export function playerBase(p: number): number {
  return S_PLAYERS + p * PLAYER_SIZE;
}

/** Player 0 faces +x (stands on the left), player 1 faces -x. */
export function facing(p: number): number {
  return p === 0 ? 1 : -1;
}

export function createState(): Int32Array {
  return new Int32Array(STATE_SIZE);
}

/** FNV-1a over all slots; identical states give identical hashes on every platform. */
export function hashState(s: Int32Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    const v = s[i];
    h = Math.imul(h ^ (v & 0xff), 0x01000193);
    h = Math.imul(h ^ ((v >>> 8) & 0xff), 0x01000193);
    h = Math.imul(h ^ ((v >>> 16) & 0xff), 0x01000193);
    h = Math.imul(h ^ (v >>> 24), 0x01000193);
  }
  return h >>> 0;
}
