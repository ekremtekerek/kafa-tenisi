import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RollbackSession } from '../client/assets/scripts/net/rollback';
import { Bot, BotLevels } from '../client/assets/scripts/sim/bot';
import { resetMatch, step } from '../client/assets/scripts/sim/match';
import { createState, hashState } from '../client/assets/scripts/sim/state';

interface Packet {
  at: number;
  tick: number;
  input: number;
}

/** Deterministic LCG for the fake network. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Two peers, each driven by a bot that only sees its OWN (predicted) state,
 * connected by a lossy-ordered, jittery link. Returns both final states and
 * the inputs each tick actually used.
 */
function runNetMatch(latencyTicks: number, jitterTicks: number, ticks: number, seed: number) {
  const rand = rng(seed);
  const qA: Packet[] = []; // packets in flight to A
  const qB: Packet[] = []; // packets in flight to B
  let now = 0;
  const delay = () => latencyTicks + Math.floor(rand() * (jitterTicks + 1));

  const sA = createState();
  const sB = createState();
  resetMatch(sA);
  resetMatch(sB);
  const sentA: number[] = [];
  const sentB: number[] = [];
  const a = new RollbackSession(sA, {
    localPlayer: 0,
    send: (t, i) => {
      sentA[t] = i;
      qB.push({ at: now + delay(), tick: t, input: i });
    },
  });
  const b = new RollbackSession(sB, {
    localPlayer: 1,
    send: (t, i) => {
      sentB[t] = i;
      qA.push({ at: now + delay(), tick: t, input: i });
    },
  });
  const botA = new Bot(0, BotLevels.hard, seed + 1);
  const botB = new Bot(1, BotLevels.hard, seed + 2);

  const deliver = (q: Packet[], s: RollbackSession) => {
    // Deliver every due packet in random order (reordering).
    const due = q.filter((p) => p.at <= now);
    for (let i = due.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [due[i], due[j]] = [due[j], due[i]];
    }
    for (const p of due) s.receiveRemote(p.tick, p.input);
    // Duplicate a few packets to test idempotency.
    if (due.length && rand() < 0.1) s.receiveRemote(due[0].tick, due[0].input);
    const rest = q.filter((p) => p.at > now);
    q.length = 0;
    q.push(...rest);
  };

  while (a.tick < ticks || b.tick < ticks) {
    deliver(qA, a);
    deliver(qB, b);
    if (a.tick < ticks) a.advance(botA.think(sA));
    if (b.tick < ticks) b.advance(botB.think(sB));
    now++;
  }
  // Flush: let the last inputs arrive and settle the final rollback.
  for (let k = 0; k < latencyTicks + jitterTicks + 2; k++) {
    now++;
    deliver(qA, a);
    deliver(qB, b);
  }
  a.advance(0);
  b.advance(0);
  return { a, b, sentA, sentB };
}

for (const [lat, jit] of [
  [0, 0],
  [3, 2],
  [6, 4],
  [9, 6],
]) {
  test(`peers converge to the identical state (latency ${lat}, jitter ${jit} ticks)`, () => {
    const TICKS = 3000;
    const { a, b, sentA, sentB } = runNetMatch(lat, jit, TICKS, 777 + lat);
    assert.equal(a.tick, b.tick, 'both peers should end on the same tick');
    assert.equal(a.checksum(), b.checksum(), 'desync between peers');

    // And the result equals a plain offline replay of the exchanged inputs.
    const ref = createState();
    resetMatch(ref);
    for (let t = 0; t < a.tick; t++) step(ref, sentA[t] ?? 0, sentB[t] ?? 0);
    assert.equal(hashState(ref), a.checksum(), 'rollback result differs from the authoritative replay');
  });
}

test('high latency makes the session stall instead of predicting too far', () => {
  const { a } = runNetMatch(20, 0, 600, 5);
  assert.ok(a.stalls > 0);
});

test('rollback work per tick stays small at 100 ms (6 ticks) latency', () => {
  const { a } = runNetMatch(6, 2, 3000, 9);
  assert.ok(a.rolledBackTicks / a.tick < 8, `re-simulated ${a.rolledBackTicks} ticks for ${a.tick}`);
});
