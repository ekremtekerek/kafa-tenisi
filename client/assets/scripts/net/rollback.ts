import { step } from '../sim/match';
import { STATE_SIZE, hashState } from '../sim/state';

/**
 * Transport-agnostic rollback session (GGPO style) for 2 (1v1) or 4 (2v2) players.
 *
 * - The local input is applied `inputDelay` ticks in the future, which hides
 *   small latencies without any rollback at all.
 * - Each remote input is predicted (repeat that player's last confirmed one).
 *   When the real input arrives and differs, the state is restored to that
 *   tick and re-simulated up to now. Re-simulating is cheap (~3 us per tick).
 * - If any remote falls more than `maxPrediction` ticks behind, the session
 *   stalls instead of predicting further (keeps corrections small).
 *
 * Everything is preallocated: no garbage per tick.
 */

export interface RollbackOptions {
  /** Which player (seat) this client controls. */
  readonly localPlayer: number;
  /** 2 or 4. */
  readonly players?: number;
  readonly inputDelay?: number;
  readonly maxPrediction?: number;
  /** Called for every local input that must be sent to the peers: (tick, input). */
  readonly send: (tick: number, input: number) => void;
}

const RING = 128;
const MASK = RING - 1;
const UNKNOWN = -1;

export class RollbackSession {
  readonly state: Int32Array;
  readonly localPlayer: number;
  readonly players: number;
  readonly inputDelay: number;
  readonly maxPrediction: number;
  /** Next tick to simulate. */
  tick = 0;
  /** Stats for the HUD / tuning. */
  rollbacks = 0;
  rolledBackTicks = 0;
  stalls = 0;

  private readonly send: (tick: number, input: number) => void;
  private readonly snapshots: Int32Array;
  /** inputs[seat * RING + (tick & MASK)], valid when inputTicks matches the tick. */
  private readonly inputs: Int32Array;
  private readonly inputTicks: Int32Array;
  /** Input used for each remote seat when each tick was simulated (to detect mispredictions). */
  private readonly used: Int32Array;
  /** Per seat: last tick up to which all inputs are known, and that input. */
  private readonly confirmed: Int32Array;
  private readonly lastInput: Int32Array;
  /** Inputs of the tick being simulated. */
  private readonly frame = new Int32Array(4);
  /** Earliest tick whose remote input was mispredicted, -1 if none. */
  private rollbackFrom = -1;

  constructor(state: Int32Array, opts: RollbackOptions) {
    this.state = state;
    this.localPlayer = opts.localPlayer;
    this.players = opts.players ?? 2;
    this.inputDelay = opts.inputDelay ?? 2;
    this.maxPrediction = opts.maxPrediction ?? 8;
    this.send = opts.send;
    this.snapshots = new Int32Array(RING * STATE_SIZE);
    this.inputs = new Int32Array(this.players * RING).fill(UNKNOWN);
    this.inputTicks = new Int32Array(this.players * RING).fill(-1);
    this.used = new Int32Array(this.players * RING).fill(UNKNOWN);
    this.confirmed = new Int32Array(this.players).fill(this.inputDelay - 1);
    this.lastInput = new Int32Array(this.players);
    // Ticks before the input delay kicks in have neutral input everywhere.
    for (let t = 0; t < this.inputDelay; t++) for (let p = 0; p < this.players; p++) this.setInput(p, t, 0);
  }

  /** A peer's input for `tick` arrived (in any order, duplicates allowed). */
  receiveRemote(tick: number, input: number, seat = this.localPlayer ^ 1): void {
    if (seat === this.localPlayer || seat < 0 || seat >= this.players) return;
    if (tick < this.tick - RING + 1) return; // too old to matter
    if (this.hasInput(seat, tick)) return;
    this.setInput(seat, tick, input);
    const i = seat * RING + (tick & MASK);
    if (tick < this.tick && this.used[i] !== input) {
      if (this.rollbackFrom < 0 || tick < this.rollbackFrom) this.rollbackFrom = tick;
    }
    // Advance this seat's confirmed frontier over contiguous known inputs.
    while (this.hasInput(seat, this.confirmed[seat] + 1)) {
      this.confirmed[seat]++;
      this.lastInput[seat] = this.inputs[seat * RING + (this.confirmed[seat] & MASK)];
    }
  }

  /**
   * Feeds this frame's local input and advances one tick if allowed.
   * Returns false when stalled waiting for a peer.
   */
  advance(localInput: number): boolean {
    this.applyRollback();
    if (this.tick - this.lastConfirmedTick() > this.maxPrediction) {
      this.stalls++;
      return false;
    }
    const target = this.tick + this.inputDelay;
    if (!this.hasInput(this.localPlayer, target)) {
      this.setInput(this.localPlayer, target, localInput);
      this.send(target, localInput);
    }
    this.simulate(this.tick);
    this.tick++;
    return true;
  }

  /** Hash of the state at the current tick (compare with the peers to detect desyncs). */
  checksum(): number {
    return hashState(this.state);
  }

  /** Last tick for which every remote input is known. */
  lastConfirmedTick(): number {
    let min = 0x7fffffff;
    for (let p = 0; p < this.players; p++) if (p !== this.localPlayer && this.confirmed[p] < min) min = this.confirmed[p];
    return min;
  }

  /**
   * Hash of the state at the START of tick t, or -1 if it is not final yet
   * (some input before t is still predicted) or no longer kept. Only final
   * states may be compared between peers: predicted ones legitimately differ.
   */
  confirmedChecksum(t: number): number {
    this.applyRollback();
    if (t > this.tick || t > this.lastConfirmedTick() + 1 || t <= this.tick - RING) return -1;
    if (t === this.tick) return hashState(this.state);
    const i = t & MASK;
    return hashState(this.snapshots.subarray(i * STATE_SIZE, (i + 1) * STATE_SIZE));
  }

  private applyRollback(): void {
    const from = this.rollbackFrom;
    if (from < 0) return;
    this.rollbackFrom = -1;
    this.rollbacks++;
    this.rolledBackTicks += this.tick - from;
    this.state.set(this.snapshots.subarray((from & MASK) * STATE_SIZE, ((from & MASK) + 1) * STATE_SIZE));
    for (let t = from; t < this.tick; t++) this.simulate(t);
  }

  private simulate(t: number): void {
    const i = t & MASK;
    this.snapshots.set(this.state, i * STATE_SIZE);
    const f = this.frame;
    for (let p = 0; p < this.players; p++) {
      if (p === this.localPlayer) f[p] = this.hasInput(p, t) ? this.inputs[p * RING + i] : 0;
      else {
        f[p] = this.hasInput(p, t) ? this.inputs[p * RING + i] : this.lastInput[p];
        this.used[p * RING + i] = f[p];
      }
    }
    if (this.players === 4) step(this.state, f[0], f[1], f[2], f[3]);
    else step(this.state, f[0], f[1]);
  }

  private setInput(p: number, t: number, v: number): void {
    const i = p * RING + (t & MASK);
    this.inputTicks[i] = t;
    this.inputs[i] = v;
  }

  private hasInput(p: number, t: number): boolean {
    const i = p * RING + (t & MASK);
    return this.inputTicks[i] === t && this.inputs[i] !== UNKNOWN;
  }
}
