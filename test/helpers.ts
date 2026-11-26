import { Bot, BotLevels } from '../client/assets/scripts/sim/bot';
import { resetMatch, step } from '../client/assets/scripts/sim/match';
import { Phase, S_PHASE, createState, hashState } from '../client/assets/scripts/sim/state';

export interface BotMatchResult {
  state: Int32Array;
  ticks: number;
  hashes: number[];
  inputsA: number[];
  inputsB: number[];
}

/** Plays a full bot-vs-bot match and records every input and per-second hash. */
export function playBotMatch(seedA: number, seedB: number, level: keyof typeof BotLevels = 'hard', maxTicks = 20000): BotMatchResult {
  const s = createState();
  resetMatch(s);
  const a = new Bot(0, BotLevels[level], seedA);
  const b = new Bot(1, BotLevels[level], seedB);
  const hashes: number[] = [];
  const inputsA: number[] = [];
  const inputsB: number[] = [];
  let t = 0;
  for (; t < maxTicks && s[S_PHASE] !== Phase.END; t++) {
    const ia = a.think(s);
    const ib = b.think(s);
    inputsA.push(ia);
    inputsB.push(ib);
    step(s, ia, ib);
    if (t % 60 === 0) hashes.push(hashState(s));
  }
  return { state: s, ticks: t, hashes, inputsA, inputsB };
}

export function replay(inputsA: number[], inputsB: number[]): Int32Array {
  const s = createState();
  resetMatch(s);
  for (let t = 0; t < inputsA.length; t++) step(s, inputsA[t], inputsB[t]);
  return s;
}
