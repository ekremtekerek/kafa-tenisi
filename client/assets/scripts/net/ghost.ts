import { Bot, type BotLevel, BotLevels } from '../sim/bot';
import { FP, POINTS_TO_WIN } from '../sim/constants';
import { step } from '../sim/match';
import { Ev, S_EVENTS, S_POINT_WINNER, S_SCORE_A, S_SCORE_B, S_WINNER } from '../sim/state';
import { answer, farewell, hello, reactToPoint } from './quickchat';

/**
 * A matchmaking-filler match: the other seats are computer players, simulated
 * on this phone. It has the same surface as RollbackSession, so the online
 * flow (VS screen, HUD, result, rating) is the same as against people.
 */

/** Skill 0..100 between the easy and hard bots (the server picks it per player). */
/** Below easy: for the training match and a new player's first matches. */
export const ROOKIE: BotLevel = { replanTicks: 30, aimError: 80 * FP, kickChance: 230, lookahead: 30, smashChance: 0 };
/** A new player's first matches (skill 0..5): slow, often in the wrong spot, rarely kicks. */
export const TINY: BotLevel = { replanTicks: 60, aimError: 220 * FP, kickChance: 30, lookahead: 12, smashChance: 0 };

export function levelFor(skill: number): BotLevel {
  // 0..5: tiny -> rookie; 5..15: rookie -> easy; 15..100: easy -> hard.
  const sk = Math.max(0, Math.min(100, skill));
  const [e, h, k] = sk < 5 ? [TINY, ROOKIE, sk / 5] : sk < 15 ? [ROOKIE, BotLevels.easy, (sk - 5) / 10] : [BotLevels.easy, BotLevels.hard, (sk - 15) / 85];
  const mix = (a: number, b: number) => Math.round(a + (b - a) * k);
  return { replanTicks: mix(e.replanTicks, h.replanTicks), aimError: mix(e.aimError, h.aimError), kickChance: mix(e.kickChance, h.kickChance), lookahead: mix(e.lookahead, h.lookahead), smashChance: mix(e.smashChance, h.smashChance) };
}

/**
 * Chance per tick that a computer opponent hesitates (sends no input), from its
 * skill and the score (`lead` = its points minus the human's). Beginners get a
 * gentle opponent that lets them come back; the mercy fades with skill, so good
 * players still meet a real fight, but nobody is run over 7-0 by a filler bot.
 */
export function easeOffChance(skill: number, lead: number, botPoints: number): number {
  // First matches: the new player should win them (a loss streak right away makes people quit).
  if (skill < 5) return botPoints >= POINTS_TO_WIN - 1 ? 0.97 : lead > 0 ? 0.93 : lead === 0 ? 0.85 : 0.6;
  if (skill < 12) return botPoints >= POINTS_TO_WIN - 1 ? 0.92 : lead > 0 ? 0.8 : lead === 0 ? 0.5 : 0.1;
  if (lead <= 0) return 0;
  // 1 at skill 12, 0.2 at 60, 0 from 85.
  const k = skill >= 85 ? 0 : skill <= 60 ? 1 - ((skill - 12) / 48) * 0.8 : 0.2 * (1 - (skill - 60) / 25);
  const base = botPoints >= POINTS_TO_WIN - 1 ? 0.8 : lead >= 2 ? 0.7 : 0.45;
  return base * k;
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
    // A new player's mate is solid, so the first team matches are won together.
    const mateLevel = levelFor(opts.skill < 15 ? 35 : opts.skill - 15);
    this.bots = Array.from({ length: opts.players }, (_, p) =>
      p === opts.seat ? null : new Bot(p, (p & 1) === (opts.seat & 1) ? mateLevel : level, (opts.seed ^ (p * 0x9e3779b1)) | 0),
    );
    this.say(this.opponent(), hello(), 1.2 + Math.random() * 2);
  }

  /** One tick with the human's input; never waits. */
  advance(localInput: number): boolean {
    if (this.done) return false;
    const s = this.state;
    // A new player's opponents ease off whenever they lead.
    const myTeam = this.opts.seat & 1;
    const diff = myTeam === 0 ? s[S_SCORE_B] - s[S_SCORE_A] : s[S_SCORE_A] - s[S_SCORE_B];
    // Chance per tick that a computer opponent hesitates: a lot when ahead, some when level.
    const botPoints = myTeam === 0 ? s[S_SCORE_B] : s[S_SCORE_A];
    // ... and almost stop one point from winning: the comeback is the player's.
    const easeOff = easeOffChance(this.opts.skill, diff, botPoints);
    for (let p = 0; p < this.opts.players; p++) {
      if (p === this.opts.seat) this.frame[p] = localInput;
      else {
        const i = this.bots[p]!.think(s);
        this.frame[p] = (p & 1) !== myTeam && Math.random() < easeOff ? 0 : i;
      }
    }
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
