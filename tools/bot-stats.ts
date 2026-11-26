// Bot-vs-bot statistics: are rallies real? How do points end?
import { Bot, BotLevels } from '../client/assets/scripts/sim/bot';
import { resetMatch, step } from '../client/assets/scripts/sim/match';
import { Ev, Phase, Reason, S_EVENTS, S_PHASE, S_POINT_REASON, S_SCORE_A, S_SCORE_B, createState } from '../client/assets/scripts/sim/state';

const level = (process.argv[2] ?? 'hard') as keyof typeof BotLevels;
const levelB = (process.argv[3] ?? level) as keyof typeof BotLevels;
let hits = 0, crossings = 0, points = 0, ticks = 0, winsA = 0;
const reasons = [0, 0, 0, 0];
const N = 20;
for (let m = 0; m < N; m++) {
  const s = createState(); resetMatch(s);
  const a = new Bot(0, BotLevels[level], 1000 + m), b = new Bot(1, BotLevels[levelB], 5000 + m);
  let lastSide = -1;
  while (s[S_PHASE] !== Phase.END && ticks < 1e7) {
    step(s, a.think(s), b.think(s)); ticks++;
    const e = s[S_EVENTS];
    if (e & (Ev.HEAD | Ev.KICK_HIT | Ev.BODY)) hits++;
    const side = s[16] < 640 * 256 ? 0 : 1;
    if (s[S_PHASE] === Phase.PLAY && lastSide !== -1 && side !== lastSide) crossings++;
    lastSide = side;
    if (e & Ev.POINT) { points++; reasons[s[S_POINT_REASON]]++; }
  }
  if (s[S_SCORE_A] > s[S_SCORE_B]) winsA++;
}
console.log({ level, levelB, avgMatchSec: +(ticks / N / 60).toFixed(1), crossingsPerPoint: +(crossings / points).toFixed(2), hitTicksPerPoint: +(hits / points).toFixed(1), reasons: { bounces: reasons[Reason.BOUNCES], touches: reasons[Reason.TOUCHES] }, winsA });
