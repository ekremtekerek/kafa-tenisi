import { step } from '../sim/match';
import { STATE_SIZE, hashState } from '../sim/state';

/**
 * Transport-agnostic rollback session for a 1v1 match (GGPO style).
 *
 * - The local input is applied `inputDelay` ticks in the future, which hides
 *   small latencies without any rollback at all.
 * - The remote input is predicted (repeat the last confirmed one). When the
 *   real input arrives and differs, the state is restored to that tick and
 *   re-simulated up to now. Re-simulating is cheap (~3 us per tick).
 * - If the remote falls more than `maxPrediction` ticks behind, the session
 *   stalls instead of predicting further (keeps corrections small).
 *
 * Everything is preallocated: no garbage per tick.
 */

export interface RollbackOptions {
  /** 0 or 1: which player this client controls. */
  readonly localPlayer: number;
  readonly inputDelay?: number;
  readonly maxPrediction?: number;
  /** Called for every local input that must be sent to the peer: (tick, input). */
  readonly send: (tick: number, input: number) => void;
}

const RING = 128;
const MASK = RING - 1;
const UNKNOWN = -1;

export class RollbackSession {
  readonly state: Int32Array;
  readonly localPlayer: number;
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
  private readonly localInputs = new Int32Array(RING).fill(UNKNOWN);
  private readonly remoteInputs = new Int32Array(RING).fill(UNKNOWN);
  /** Remote input used when each tick was simulated (to detect mispredictions). */
  private readonly usedRemote = new Int32Array(RING).fill(UNKNOWN);
  private readonly inputTicks = new Int32Array(RING).fill(-1);
  private lastConfirmedRemoteTick = -1;
  private lastRemoteInput = 0;
  /** Earliest tick whose remote input was mispredicted, -1 if none. */
  private rollbackFrom = -1;

  constructor(state: Int32Array, opts: RollbackOptions) {
    this.state = state;
    this.localPlayer = opts.localPlayer;
    this.inputDelay = opts.inputDelay ?? 2;
    this.maxPrediction = opts.maxPrediction ?? 8;
    this.send = opts.send;
    this.snapshots = new Int32Array(RING * STATE_SIZE);
    // Ticks before the input delay kicks in have neutral input on both sides.
    for (let t = 0; t < this.inputDelay; t++) {
      this.setLocal(t, 0);
      this.setRemote(t, 0);
    }
    this.lastConfirmedRemoteTick = this.inputDelay - 1;
  }

  /** The peer's input for `tick` arrived (in any order, duplicates allowed). */
  receiveRemote(tick: number, input: number): void {
    if (tick < this.tick - RING + 1) return; // too old to matter
    const i = tick & MASK;
    if (this.inputTicks[i] === tick && this.remoteInputs[i] !== UNKNOWN) return;
    this.setRemote(tick, input);
    if (tick < this.tick && this.usedRemote[i] !== input) {
      if (this.rollbackFrom < 0 || tick < this.rollbackFrom) this.rollbackFrom = tick;
    }
    // Advance the confirmed frontier over contiguous known inputs.
    while (this.hasRemote(this.lastConfirmedRemoteTick + 1)) {
      this.lastConfirmedRemoteTick++;
      this.lastRemoteInput = this.remoteInputs[this.lastConfirmedRemoteTick & MASK];
    }
  }

  /**
   * Feeds this frame's local input and advances one tick if allowed.
   * Returns false when stalled waiting for the peer.
   */
  advance(localInput: number): boolean {
    this.applyRollback();
    if (this.tick - this.lastConfirmedRemoteTick > this.maxPrediction) {
      this.stalls++;
      return false;
    }
    const target = this.tick + this.inputDelay;
    if (!this.hasLocal(target)) {
      this.setLocal(target, localInput);
      this.send(target, localInput);
    }
    this.simulate(this.tick);
    this.tick++;
    return true;
  }

  /** Hash of the state at the current tick (compare with the peer to detect desyncs). */
  checksum(): number {
    return hashState(this.state);
  }

  lastConfirmedTick(): number {
    return this.lastConfirmedRemoteTick;
  }

  /**
   * Hash of the state at the START of tick t, or -1 if it is not final yet
   * (some input before t is still predicted) or no longer kept. Only final
   * states may be compared between peers: predicted ones legitimately differ.
   */
  confirmedChecksum(t: number): number {
    this.applyRollback();
    if (t > this.tick || t > this.lastConfirmedRemoteTick + 1 || t <= this.tick - RING) return -1;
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
    const local = this.hasLocal(t) ? this.localInputs[i] : 0;
    const remote = this.hasRemote(t) ? this.remoteInputs[i] : this.lastRemoteInput;
    this.usedRemote[i] = remote;
    if (this.localPlayer === 0) step(this.state, local, remote);
    else step(this.state, remote, local);
  }

  private claim(t: number): number {
    const i = t & MASK;
    if (this.inputTicks[i] !== t) {
      this.inputTicks[i] = t;
      this.localInputs[i] = UNKNOWN;
      this.remoteInputs[i] = UNKNOWN;
    }
    return i;
  }

  private setLocal(t: number, v: number): void {
    this.localInputs[this.claim(t)] = v;
  }

  private setRemote(t: number, v: number): void {
    this.remoteInputs[this.claim(t)] = v;
  }

  private hasLocal(t: number): boolean {
    const i = t & MASK;
    return this.inputTicks[i] === t && this.localInputs[i] !== UNKNOWN;
  }

  private hasRemote(t: number): boolean {
    const i = t & MASK;
    return this.inputTicks[i] === t && this.remoteInputs[i] !== UNKNOWN;
  }
}
