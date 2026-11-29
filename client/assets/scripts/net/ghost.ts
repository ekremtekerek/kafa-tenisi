import { Bot, type BotLevel, BotLevels } from '../sim/bot';
import { step } from '../sim/match';
import { Ev, S_EVENTS, S_POINT_WINNER, S_WINNER } from '../sim/state';
import { answer, farewell, hello, reactToPoint } from './quickchat';

/**
 * A matchmaking-filler match: the other seats are computer players, simulated
 * on this phone. It has the same surface as RollbackSession, so the online
 * flow (VS screen, HUD, result, rating) is the same as against people.
 */

/** Skill 0..100 between the easy and hard bots (the server picks it per player). */
export function levelFor(skill: number): BotLevel {
  const k = Math.max(0, Math.min(100, skill)) / 100;
  const e = BotLevels.easy;
  const h = BotLevels.hard;
  const mix = (a: number, b: number) => Math.round(a + (b - a) * k);
  return { replanTicks: mix(e.replanTicks, h.replanTicks), aimError: mix(e.aimError, h.aimError), kickChance: mix(e.kickChance, h.kickChance), lookahead: mix(e.lookahead, h.lookahead), smashChance: mix(e.smashChance, h.smashChance) };
}

export interface GhostOptions {
  seat: number;
  players: 2 | 4;
  skill: number;
  seed: number;
  /** A computer player "says" something (seat, emote id). */
  emote(seat: number, e: number): void;
}

export class GhostSession {
  readonly state: Int32Array;
  tick = 0;
  private readonly bots: (Bot | null)[];
  private readonly frame = new Int32Array(4);
  private readonly opts: GhostOptions;
  private readonly timers: ReturnType<typeof setTimeout>[] = [];
  private done = false;

  constructor(state: Int32Array, opts: GhostOptions) {
    this.state = state;
    this.opts = opts;
    const level = levelFor(opts.skill);
    // The human's mate (2v2) plays a little worse than the opponents' best: it must not carry the game.
    const mateLevel = levelFor(opts.skill - 15);
    this.bots = Array.from({ length: opts.players }, (_, p) =>
      p === opts.seat ? null : new Bot(p, (p & 1) === (opts.seat & 1) ? mateLevel : level, (opts.seed ^ (p * 0x9e3779b1)) | 0),
    );
    this.say(this.opponent(), hello(), 1.2 + Math.random() * 2);
  }

  /** One tick with the human's input; never waits. */
  advance(localInput: number): boolean {
    if (this.done) return false;
    const s = this.state;
    for (let p = 0; p < this.opts.players; p++) this.frame[p] = p === this.opts.seat ? localInput : this.bots[p]!.think(s);
    step(s, this.frame[0], this.frame[1], this.frame[2], this.frame[3]);
    this.tick++;
    const ev = s[S_EVENTS];
    if (ev & Ev.POINT) {
      const scored = (s[S_POINT_WINNER] & 1) !== (this.opts.seat & 1);
      this.say(this.opponent(), reactToPoint(scored), 0.7 + Math.random() * 0.8);
    }
    if (ev & Ev.END) {
      this.done = true;
      this.say(this.opponent(), farewell((s[S_WINNER] & 1) !== (this.opts.seat & 1)), 0.6 + Math.random() * 0.8);
    }
    return true;
  }

  /** The human sent an emote: someone may answer. */
  heard(e: number): void {
    this.say(this.opponent(), answer(e), 0.8 + Math.random() * 1.2);
  }

  lastConfirmedTick(): number {
    return this.tick;
  }

  /** No peers to compare with. */
  confirmedChecksum(): number {
    return -1;
  }

  receiveRemote(): void {}

  close(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.length = 0;
  }

  /** An opponent seat (2v2: either of the two). */
  private opponent(): number {
    const o = this.opts.seat ^ 1;
    return this.opts.players === 4 && Math.random() < 0.5 ? o ^ 2 : o;
  }

  private say(seat: number, e: number, delayS: number): void {
    if (e < 0) return;
    this.timers.push(setTimeout(() => this.opts.emote(seat, e), delayS * 1000));
  }
}
