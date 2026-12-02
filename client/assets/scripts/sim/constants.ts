/**
 * Deterministic simulation constants.
 *
 * All world values are integers in sub-pixels: 1 px = FP sub-pixels.
 * Velocities are sub-pixels per tick, accelerations sub-pixels per tick².
 * No floating point math is allowed in the simulation: every client and the
 * server must produce bit-identical states from identical inputs.
 */

export const FP = 256;
export const TICK_RATE = 60;

// --- Field (px * FP), y axis points up, ground is y = 0 -----------------------
export const FIELD_W = 1280 * FP;
export const CEIL_Y = 540 * FP;
export const NET_X = 640 * FP;
export const NET_H = 128 * FP;
export const NET_HALF = 6 * FP;

// --- Ball ---------------------------------------------------------------------
export const BALL_R = 22 * FP;
export const G_BALL = 100;
export const BALL_MAX_V = 5600;
/**
 * Speed cap of a fire shot. Must stay below (NET_HALF + BALL_R) per tick (28 px)
 * so even a fast ball cannot step through the net.
 */
export const FIRE_MAX_V = 7000;
/** Ground restitution as num/den. */
export const BALL_E_GROUND_N = 3;
export const BALL_E_GROUND_D = 4;
/** Below this upward speed after a ground hit the ball stops bouncing (dead ball). */
export const BALL_STOP_V = 420;
export const BALL_E_WALL_N = 7;
export const BALL_E_WALL_D = 8;
export const BALL_E_NET_N = 1;
export const BALL_E_NET_D = 2;
/** Air drag: v -= v / BALL_DRAG_DIV every tick. */
export const BALL_DRAG_DIV = 512;
/** Ground friction: vx -= vx / BALL_GROUND_FRICTION_DIV on each ground contact. */
export const BALL_GROUND_FRICTION_DIV = 8;

// --- Player (offsets are relative to the feet point) --------------------------
export const G_PLAYER = 150;
export const MOVE_V = 1600;
export const JUMP_V = 3400;
/** Gravity while the jump button is HELD and the player still rises: hold = higher jump. */
export const G_PLAYER_HOLD = 100;
export const HEAD_OY = 108 * FP;
export const HEAD_R = 40 * FP;
export const BODY_OY = 48 * FP;
export const BODY_R = 26 * FP;
export const FOOT_REST_OX = 10 * FP;
export const FOOT_REST_OY = 12 * FP;
export const FOOT_REST_R = 14 * FP;
export const FOOT_KICK_R = 22 * FP;
/** Player feet x limits: left player [PLAYER_MIN_X, PLAYER_MAX_X]; right player mirrored. */
export const PLAYER_MIN_X = HEAD_R;
export const PLAYER_MAX_X = NET_X - NET_HALF - HEAD_R;
export const START_X_A = 300 * FP;
export const START_X_B = FIELD_W - START_X_A;

/** 2v2: a wider court (the painted stadium is exactly this wide). */
export const FIELD_W_2V2 = 1760 * FP;
/** 2v2 start spots from each end wall: back player, front player. */
export const START_BACK_2V2 = 300 * FP;
export const START_FRONT_2V2 = 640 * FP;

/** Restitution (num/den) for ball vs player parts. */
export const HEAD_E_N = 4;
export const HEAD_E_D = 5;
export const BODY_E_N = 1;
export const BODY_E_D = 2;
/** Extra velocity given by a header, so headers tend to clear the net. */
export const HEAD_BONUS_UP = 700;
export const HEAD_BONUS_FWD = 450;

// --- Kick ---------------------------------------------------------------------
/** Kick swing lasts KICK_TOTAL ticks; it can hit the ball in [KICK_ACTIVE_FROM, KICK_ACTIVE_TO]. */
export const KICK_TOTAL = 16;
export const KICK_ACTIVE_FROM = 2;
export const KICK_ACTIVE_TO = 9;
/** Foot path during the swing in px, for a player facing +x. Indexed by swing tick. */
export const KICK_PATH_X: readonly number[] = [-6, -2, 6, 16, 26, 34, 40, 42, 40, 34, 26, 18, 12, 8, 6, 6].map((v) => v * FP);
export const KICK_PATH_Y: readonly number[] = [10, 12, 16, 22, 30, 38, 44, 46, 44, 38, 30, 24, 18, 14, 12, 10].map((v) => v * FP);

/** Volley path: the swing is lifted this much when it starts in the air. */
export const KICK_AIR_LIFT = 26 * FP;
export const KICK_AIR_REACH = 8 * FP;
/** A shot pressed this many ticks after the ball touched the head still becomes an aimed header. */
export const HEADER_LATE_TICKS = 4;
/** ...if the ball is still this close to the head surface. */
export const HEADER_LATE_REACH = 44 * FP;
/** Input forgiveness (ticks). */
export const JUMP_BUFFER_TICKS = 6;
export const KICK_BUFFER_TICKS = 6;
/** Releasing jump while rising keeps this share of the upward speed (short hop). */
export const JUMP_CUT_N = 45;
export const JUMP_CUT_D = 100;

// --- Rules --------------------------------------------------------------------
export const POINTS_TO_WIN = 7;
export const MATCH_TICKS = 120 * TICK_RATE;
export const MAX_BOUNCES = 1;
export const MAX_TOUCHES = 3;
/** A contact counts as a new touch only if the player was apart from the ball this many ticks. */
export const TOUCH_GAP_TICKS = 6;
export const READY_TICKS = 45;
/** The very first serve waits longer: the 3-2-1 kick-off countdown. */
export const KICKOFF_TICKS = 180;
export const POINT_PAUSE_TICKS = 80;
export const SERVE_Y = 330 * FP;
export const SERVE_OFFSET_X = 70 * FP;
