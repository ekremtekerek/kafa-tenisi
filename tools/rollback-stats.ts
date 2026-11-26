// Rollback frequency/cost by round-trip time (bot vs bot over a fake link).
import { RollbackSession } from '../client/assets/scripts/net/rollback';
import { Bot, BotLevels } from '../client/assets/scripts/sim/bot';
import { resetMatch } from '../client/assets/scripts/sim/match';
import { createState } from '../client/assets/scripts/sim/state';
for (const ms of [50, 100, 150, 200]) {
  const lat = Math.round(ms / 2 / (1000 / 60)); // one-way
  const qA: any[] = [], qB: any[] = []; let now = 0;
  const sA = createState(), sB = createState(); resetMatch(sA); resetMatch(sB);
  const a = new RollbackSession(sA, { localPlayer: 0, send: (t, i) => qB.push({ at: now + lat, t, i }) });
  const b = new RollbackSession(sB, { localPlayer: 1, send: (t, i) => qA.push({ at: now + lat, t, i }) });
  const ba = new Bot(0, BotLevels.hard, 1), bb = new Bot(1, BotLevels.hard, 2);
  const t0 = performance.now();
  for (; now < 6000; now++) {
    while (qA.length && qA[0].at <= now) { const p = qA.shift(); a.receiveRemote(p.t, p.i); }
    while (qB.length && qB[0].at <= now) { const p = qB.shift(); b.receiveRemote(p.t, p.i); }
    a.advance(ba.think(sA)); b.advance(bb.think(sB));
  }
  const us = (performance.now() - t0) * 1000 / 6000 / 2;
  console.log(`RTT ${ms}ms: rollbacks/sec ${(a.rollbacks / (a.tick / 60)).toFixed(1)}, avg depth ${(a.rolledBackTicks / Math.max(1, a.rollbacks)).toFixed(1)} ticks, stalls ${a.stalls}, cost ${us.toFixed(1)} us/frame per peer`);
}
