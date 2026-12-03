// Filler-match balance: how often does a human-like player beat the computer at a given skill?
// Human proxies are bots with weaker settings (a beginner barely returns the ball).
import { Bot, type BotLevel, BotLevels } from '../client/assets/scripts/sim/bot';
import { FP } from '../client/assets/scripts/sim/constants';
import { resetMatch } from '../client/assets/scripts/sim/match';
import { Phase, S_PHASE, S_SCORE_A, S_SCORE_B, createState } from '../client/assets/scripts/sim/state';
import { GhostSession } from '../client/assets/scripts/net/ghost';

const HUMANS: Record<string, BotLevel> = {
  clueless: { replanTicks: 50, aimError: 150 * FP, kickChance: 40, lookahead: 15, smashChance: 0 },
  beginner: { replanTicks: 34, aimError: 95 * FP, kickChance: 110, lookahead: 25, smashChance: 0 },
  novice: { replanTicks: 26, aimError: 70 * FP, kickChance: 250, lookahead: 35, smashChance: 0 },
  casual: BotLevels.easy,
  decent: BotLevels.normal,
};
const skills = (process.argv[2] ?? '0,2,4,8,15,25,35,50,70').split(',').map(Number);
const N = Number(process.argv[3] ?? 40);
const rows: Record<string, string> = {};
for (const [name, lv] of Object.entries(HUMANS)) {
  const cells: string[] = [];
  for (const skill of skills) {
    let won = 0, diff = 0;
    for (let m = 0; m < N; m++) {
      const s = createState(); resetMatch(s);
      const me = new Bot(0, lv, 77 + m * 13);
      const g = new GhostSession(s, { seat: 0, players: 2, skill, seed: 991 + m * 7, emote() {} });
      for (let t = 0; s[S_PHASE] !== Phase.END && t < 60 * 60 * 15; t++) g.advance(me.think(s));
      g.close();
      if (s[S_SCORE_A] > s[S_SCORE_B]) won++;
      diff += s[S_SCORE_A] - s[S_SCORE_B];
    }
    cells.push(`${skill}:${Math.round((won / N) * 100)}%(${(diff / N).toFixed(1)})`);
  }
  rows[name] = cells.join('  ');
}
for (const [k, v] of Object.entries(rows)) console.log(k.padEnd(9), v);
