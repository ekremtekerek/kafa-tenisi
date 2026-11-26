// Simulation throughput: how many ticks per millisecond, incl. both bots thinking.
import { Bot, BotLevels } from '../client/assets/scripts/sim/bot';
import { resetMatch, step } from '../client/assets/scripts/sim/match';
import { Phase, S_PHASE, createState } from '../client/assets/scripts/sim/state';

const s = createState();
const snap = createState();
const TICKS = 2_000_000;
const a = new Bot(0, BotLevels.hard, 1), b = new Bot(1, BotLevels.hard, 2);
resetMatch(s);
const t0 = performance.now();
for (let t = 0; t < TICKS; t++) {
  step(s, a.think(s), b.think(s));
  if (s[S_PHASE] === Phase.END) resetMatch(s);
}
const t1 = performance.now();
// Rollback cost: restore + re-simulate 8 ticks, as a 133 ms correction would.
const R = 200_000;
for (let r = 0; r < R; r++) {
  snap.set(s);
  for (let k = 0; k < 8; k++) step(s, 0, 0);
  s.set(snap);
}
const t2 = performance.now();
const usPerTick = ((t1 - t0) * 1000) / TICKS;
console.log(`sim+2 bots: ${usPerTick.toFixed(3)} us/tick  (${(1000 / 60 / (usPerTick / 1000)).toFixed(0)}x headroom at 60 Hz)`);
console.log(`8-tick rollback: ${(((t2 - t1) * 1000) / R).toFixed(2)} us`);
