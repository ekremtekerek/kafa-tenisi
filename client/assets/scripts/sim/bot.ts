import { stepBall } from './ball';
import { FP, HEAD_OY, HEAD_R, START_X_A, START_X_B, KICK_PATH_X } from './constants';
import { In } from './input';
import { METER_MAX } from './powers';
import {
  BALL_SIZE,
  B_VY,
  B_X,
  B_Y,
  P_GROUNDED,
  P_VY,
  P_KICK_TIMER,
  P_METER,
  P_PW1,
  P_PW2,
  P_USES,
  P_USES2,
  P_X,
  P_Y,
  Phase,
  S_BALL,
  S_BALL_SIDE,
  S_PHASE,
  S_TOUCHES,
  facing,
  fieldW,
  mate,
  netX,
  playerBase,
  startX,
  team,
} from './state';

export interface BotLevel {
  /** Re-plans every N ticks: the bot's reaction time. */
  readonly replanTicks: number;
  /** Max random error of the planned standing spot, sub-pixels. */
  readonly aimError: number;
  /** Chance (0..1024) of kicking when the ball is in reach. */
  readonly kickChance: number;
  /** How many ticks ahead the bot predicts the ball. */
  readonly lookahead: number;
  /** Chance (0..1024) of going for a jumping smash when the ball drops near the net. */
  readonly smashChance: number;
}

export const BotLevels: Readonly<Record<'easy' | 'normal' | 'hard', BotLevel>> = {
  easy: { replanTicks: 20, aimError: 46 * FP, kickChance: 420, lookahead: 50, smashChance: 0 },
  normal: { replanTicks: 10, aimError: 22 * FP, kickChance: 760, lookahead: 80, smashChance: 420 },
  hard: { replanTicks: 4, aimError: 6 * FP, kickChance: 1000, lookahead: 110, smashChance: 900 },
};

const DEADZONE = 6 * FP;
const STRIKE_Y = HEAD_OY + HEAD_R;
const REACH_X = 70 * FP;
/** Strike points closer than this to the net are smash chances. */
const SMASH_ZONE = 230 * FP;

/**
 * Deterministic AI opponent: same inputs + seed => same decisions, so it can run
 * on the server as well. Only reads the state, never writes it.
 */
export class Bot {
  private readonly scratch = new Int32Array(BALL_SIZE);
  private rng: number;
  private targetX = 0;
  private wantJump = false;
  private wantSmash = false;
  /** Decided per approach: aim the next header with the shot button (better bots do it more). */
  private wantHeadShot = false;
  private nextPlan = 0;
  private tick = 0;

  private readonly player: number;
  private readonly level: BotLevel;

  constructor(player: number, level: BotLevel, seed = 0x9e3779b9) {
    this.player = player;
    this.level = level;
    this.rng = seed | 0 || 1;
    this.targetX = (player & 1) === 0 ? START_X_A : START_X_B;
  }

  /**
   * Fires a power once the meter is full, after a short human-like delay
   * (alternating between the two slots). The meter itself lives in the state.
   */
  private withPower(s: Int32Array, input: number): number {
    const o = playerBase(this.player);
    if (s[S_PHASE] !== Phase.PLAY || s[o + P_METER] < METER_MAX) {
      this.powerWait = -1;
      return input;
    }
    if (this.powerWait < 0) this.powerWait = 30 + (this.tick * 7919) % 120;
    if (--this.powerWait > 0) return input;
    this.powerWait = -1;
    // Each power works once: fire the one not used yet.
    const slot2 = s[o + P_PW2] !== 0 && s[o + P_USES2] === 0 && (s[o + P_USES] > 0 || s[o + P_PW1] === 0);
    return input | (slot2 ? In.POWER2 : In.POWER1);
  }
  private powerWait = -1;

  /** Returns the input bits for this tick. */
  think(s: Int32Array): number {
    this.tick++;
    const phase = s[S_PHASE];
    if (phase === Phase.END) return 0;

    const p = this.player;
    const o = playerBase(p);
    const f = facing(p);
    const px = s[o + P_X];

    if (this.tick >= this.nextPlan) {
      this.nextPlan = this.tick + this.level.replanTicks;
      this.plan(s);
    }

    let input = 0;
    const dx = this.targetX - px;
    if (dx > DEADZONE) input |= In.RIGHT;
    else if (dx < -DEADZONE) input |= In.LEFT;

    const bx = s[S_BALL + B_X];
    const by = s[S_BALL + B_Y];
    // Variable jump: keep holding only while the ball is still above the head,
    // so the bot rises just as high as it needs (no flying over the ball).
    if (s[o + P_GROUNDED] === 0 && s[o + P_VY] > 0 && s[S_BALL + B_Y] > s[o + P_Y] + STRIKE_Y + 30 * FP) input |= In.JUMP;

    const net = netX(s);
    const myHalf = team(p) === 0 ? bx < net : bx >= net;
    if (phase === Phase.POINT || !myHalf) return this.withPower(s, input);

    // Jump for a header when the ball drops just above the head.
    const relX = (bx - px) * f;
    const headTop = s[o + P_Y] + STRIKE_Y;
    if (this.wantJump && s[o + P_GROUNDED] === 1 && relX > -20 * FP && relX < 50 * FP && by > headTop && by < headTop + 130 * FP && s[S_BALL + B_VY] < 0) {
      input |= In.JUMP;
    }

    // Smash: jump early so the kick meets the ball above the net.
    if (this.wantSmash && s[o + P_GROUNDED] === 1 && relX > 10 * FP && relX < 110 * FP && by > headTop - 30 * FP && by < headTop + 170 * FP) {
      input |= In.JUMP;
    }

    // Aimed header: press the shot as the ball drops onto the head, so it goes over instead of up.
    const headY = s[o + P_Y] + HEAD_OY;
    if (s[o + P_KICK_TIMER] === 0 && relX > -30 * FP && relX < 50 * FP && by > headY && by < headY + 80 * FP && s[S_BALL + B_VY] < 0 && this.wantHeadShot) {
      this.wantHeadShot = false;
      return this.withPower(s, input | this.chooseShot(s));
    }

    // Kick when the ball is in front, within the swing's reach.
    const reachLow = s[o + P_Y];
    if (
      s[o + P_KICK_TIMER] === 0 &&
      relX > 0 &&
      relX < REACH_X + KICK_PATH_X[6] &&
      by > reachLow &&
      by < reachLow + 90 * FP &&
      this.roll() < this.level.kickChance
    ) {
      input |= this.chooseShot(s);
    }
    return this.withPower(s, input);
  }

  /** Lob over an opponent who crowds the net, drop short on one who stays back. */
  private chooseShot(s: Int32Array): number {
    if (this.level.smashChance === 0) return this.roll() < 200 ? In.LOB : In.KICK;
    const net = netX(s);
    // 2v2: set up the mate at the net with a soft lob while touches are left.
    const m = mate(s, this.player);
    if (m >= 0 && s[S_TOUCHES] <= 1 && Math.abs(s[playerBase(m) + P_X] - net) < 260 * FP && this.roll() < 380) return In.LOB;
    const opp = playerBase(this.player ^ 1);
    const oppToNet = Math.abs(s[opp + P_X] - net);
    const meToNet = Math.abs(s[playerBase(this.player) + P_X] - net);
    if (oppToNet < 200 * FP && this.roll() < 700) return In.LOB;
    if (meToNet < 220 * FP && oppToNet > 420 * FP && this.roll() < 500) return In.LOB; // drop shot
    return this.roll() < 120 ? In.LOB : In.KICK;
  }

  private plan(s: Int32Array): void {
    const p = this.player;
    const f = facing(p);
    const home = startX(s, p);
    const net = netX(s);
    const w = fieldW(s);
    const sc = this.scratch;
    for (let i = 0; i < BALL_SIZE; i++) sc[i] = s[S_BALL + i];

    // Use the touches left: with only one touch left, the bot must send it over.
    const lastTouch = s[S_BALL_SIDE] === team(p) && s[S_TOUCHES] >= 2;
    let found = false;
    for (let t = 0; t < this.level.lookahead; t++) {
      stepBall(sc, 0, w);
      const onMySide = team(p) === 0 ? sc[B_X] < net : sc[B_X] >= net;
      if (onMySide && sc[B_VY] < 0 && sc[B_Y] < STRIKE_Y + 40 * FP) {
        found = true;
        break;
      }
    }

    const err = this.level.aimError;
    const jitter = err > 0 ? (this.next() % (err * 2 + 1)) - err : 0;
    // 2v2: only the mate nearer the landing spot goes for it (ties: lower index); the other holds its zone.
    const m = mate(s, p);
    if (found && m >= 0) {
      const dMe = Math.abs(s[playerBase(p) + P_X] - sc[B_X]);
      const dMate = Math.abs(s[playerBase(m) + P_X] - sc[B_X]);
      if (dMate < dMe || (dMate === dMe && m < p)) found = false;
    }
    if (found) {
      // Stand slightly behind the ball so the header/kick sends it toward the net.
      const behind = (lastTouch ? 26 : 14) * FP;
      this.targetX = sc[B_X] - f * behind + jitter;
      this.wantJump = sc[B_Y] > STRIKE_Y - 10 * FP;
      // With the last touch left the ball must go over: aim it (if the bot is any good).
      this.wantHeadShot = this.roll() < this.level.kickChance >> 1 || (lastTouch && this.roll() < this.level.kickChance);
      const nearNet = Math.abs(sc[B_X] - net) < SMASH_ZONE;
      this.wantSmash = nearNet && this.roll() < this.level.smashChance;
      // For a smash, stand a bit further back so the swing reaches the ball in the air.
      if (this.wantSmash) this.targetX -= f * 40 * FP;
    } else {
      this.wantSmash = false;
      this.targetX = home + jitter;
      this.wantJump = false;
    }
    this.targetX = Math.max(0, Math.min(w, this.targetX));
  }

  /** xorshift32, returns an unsigned 32-bit integer. */
  private next(): number {
    let x = this.rng;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rng = x | 0;
    return x >>> 0;
  }

  /** 0..1023 */
  private roll(): number {
    return this.next() & 1023;
  }
}
