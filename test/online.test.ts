import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { OnlineMatch, type OnlineStatus } from '../client/assets/scripts/net/online';
import { Bot, BotLevels } from '../client/assets/scripts/sim/bot';
import { startServer, type MatchServer } from '../server/src/server';

let server: MatchServer;

before(async () => {
  server = await startServer(0);
});
after(async () => {
  await server.close();
});

const tick = () => new Promise<void>((r) => setImmediate(r));

async function until(pred: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 2));
  }
}

function client(log: OnlineStatus[]) {
  let started = false;
  const m = new OnlineMatch({
    onStatus: (s) => log.push(s),
    onMatchStart: () => (started = true),
  });
  return { m, started: () => started };
}

test('two clients are matched, play 30 s over a real socket and never desync', async () => {
  const logA: OnlineStatus[] = [];
  const logB: OnlineStatus[] = [];
  const a = client(logA);
  const b = client(logB);
  const url = `ws://127.0.0.1:${server.port}`;
  await a.m.connect(url, { name: 'Ayşe', trophies: 120, look: 7, lvl: 6, form: 'WLW', pw: [1, 3], acc: [2, 3, 4, 1], gear: [9, 2, 3, 1], kit: 0 });
  await b.m.connect(url, { name: '頭球Kral', trophies: 5, look: 0, lvl: 1 });
  await until(() => a.started() && b.started());
  assert.notEqual(a.m.seat, b.m.seat, 'players got different seats');
  assert.deepEqual(b.m.opponent, { name: 'Ayşe', trophies: 120, look: 7, lvl: 6, form: 'WLW', pw: [1, 3], acc: [2, 3, 4, 1], gear: [9, 2, 3, 1], kit: 0 });
  assert.equal(a.m.opponent.name, '頭球Kral', 'control characters must be stripped');

  const botA = new Bot(a.m.seat, BotLevels.hard, 11);
  const botB = new Bot(b.m.seat, BotLevels.hard, 22);
  const TICKS = 1800;
  while (a.m.session!.tick < TICKS || b.m.session!.tick < TICKS) {
    if (a.m.session!.tick < TICKS) a.m.advance(botA.think(a.m.state));
    if (b.m.session!.tick < TICKS) b.m.advance(botB.think(b.m.state));
    await tick();
  }
  // Let the last inputs arrive, then compare a fully confirmed tick.
  await until(() => a.m.session!.lastConfirmedTick() >= TICKS && b.m.session!.lastConfirmedTick() >= TICKS);
  const T = TICKS - 10;
  const ha = a.m.session!.confirmedChecksum(T);
  const hb = b.m.session!.confirmedChecksum(T);
  assert.ok(ha >= 0 && hb >= 0);
  assert.equal(ha, hb, 'peers disagree on a confirmed state');
  assert.equal(server.stats.desyncs, 0, 'server detected a desync');
  assert.ok(server.stats.relayed >= TICKS * 2 - 10, `relayed only ${server.stats.relayed} inputs`);
  assert.ok(!logA.includes('desync') && !logB.includes('desync'));

  a.m.close();
  await until(() => logB.includes('opponentLeft'));
  b.m.close();
});

test('the server flags a real desync', async () => {
  const logA: OnlineStatus[] = [];
  const logB: OnlineStatus[] = [];
  const a = client(logA);
  const b = client(logB);
  const url = `ws://127.0.0.1:${server.port}`;
  await a.m.connect(url);
  await b.m.connect(url);
  await until(() => a.started() && b.started());
  // Corrupt one peer's state: the next checksum must disagree.
  b.m.state[4] += 1; // S_SCORE_A: persists, unlike per-tick physics slots
  for (let i = 0; i < 400; i++) {
    a.m.advance(0);
    b.m.advance(0);
    await tick();
  }
  await until(() => logA.includes('desync') && logB.includes('desync'));
  a.m.close();
  b.m.close();
});
