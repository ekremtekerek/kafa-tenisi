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
  assert.deepEqual(b.m.opponent, { name: 'Ayşe', trophies: 120, look: 7, lvl: 6, form: 'WLW', pw: [1, 3], acc: [2, 3, 4, 1], gear: [9, 2, 3, 1], kit: 0, cc: 'xx' });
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

// ------------------------------------------------------------------ 2v2

type C = ReturnType<typeof client> & { log: OnlineStatus[] };
const mk = (): C => {
  const log: OnlineStatus[] = [];
  return { ...client(log), log };
};
const card = (name: string, look: number) => ({ name, trophies: 10, look, lvl: 2 });

/** Plays `ticks` with a bot per seat and checks every peer agrees on a confirmed state. */
async function playAndCompare(cs: C[], ticks: number): Promise<void> {
  const bots = cs.map((c, i) => new Bot(c.m.seat, BotLevels.hard, 100 + i));
  while (cs.some((c) => c.m.session!.tick < ticks)) {
    cs.forEach((c, i) => {
      if (c.m.session!.tick < ticks) c.m.advance(bots[i].think(c.m.state));
    });
    await tick();
  }
  await until(() => cs.every((c) => c.m.session!.lastConfirmedTick() >= ticks));
  const hs = cs.map((c) => c.m.session!.confirmedChecksum(ticks - 10));
  assert.ok(hs.every((h) => h >= 0));
  assert.equal(new Set(hs).size, 1, `peers disagree: ${hs}`);
  assert.ok(cs.every((c) => !c.log.includes('desync')));
}

test('four solo players are matched into a 2v2 and stay in sync', async () => {
  const url = `ws://127.0.0.1:${server.port}`;
  const cs = [mk(), mk(), mk(), mk()];
  for (const [i, c] of cs.entries()) await c.m.connect(url, card(`P${i}`, i), { queue: '2v2' });
  await until(() => cs.every((c) => c.started()));
  assert.deepEqual(cs.map((c) => c.m.seat).sort(), [0, 1, 2, 3]);
  assert.ok(cs.every((c) => c.m.mode === '2v2' && c.m.players.length === 4));
  await playAndCompare(cs, 900);
  // One leaves: the others are told who.
  const leaver = cs[0];
  leaver.m.close();
  await until(() => cs.slice(1).every((c) => c.log.includes('playerLeft')));
  assert.ok(cs.slice(1).every((c) => c.m.leftSeat === leaver.m.seat));
  cs.slice(1).forEach((c) => c.m.close());
});

test('a party of two queues together and plays on the same team', async () => {
  const url = `ws://127.0.0.1:${server.port}`;
  const host = mk();
  const friend = mk();
  let code = '';
  host.m = new OnlineMatch({ onStatus: (s) => host.log.push(s), onMatchStart: () => (hostStarted = true), onRoom: (r) => (code = r.code) });
  let hostStarted = false;
  await host.m.connect(url, card('Host', 0), { create: 'party' });
  await until(() => code.length === 4);
  let members = 0;
  let friendStarted = false;
  friend.m = new OnlineMatch({ onStatus: (s) => friend.log.push(s), onMatchStart: () => (friendStarted = true), onRoom: (r) => (members = r.members.length) });
  await friend.m.connect(url, card('Friend', 1), { join: code });
  await until(() => members === 2);
  host.m.startRoom();
  const s1 = mk();
  const s2 = mk();
  await s1.m.connect(url, card('S1', 2), { queue: '2v2' });
  await s2.m.connect(url, card('S2', 3), { queue: '2v2' });
  await until(() => hostStarted && friendStarted && s1.started() && s2.started());
  assert.equal(host.m.seat & 1, friend.m.seat & 1, 'party split across teams');
  assert.equal(s1.m.seat & 1, s2.m.seat & 1);
  for (const c of [host, friend, s1, s2]) c.m.close();
});

test('a friendly room: four friends, teams picked in the room', async () => {
  const url = `ws://127.0.0.1:${server.port}`;
  let code = '';
  const errors: string[] = [];
  const room = (name: string, look: number) => {
    const c = mk();
    let started = false;
    c.m = new OnlineMatch({ onStatus: (s) => c.log.push(s), onMatchStart: () => (started = true), onRoom: (r) => (code = r.code), onRoomError: (e) => errors.push(e) });
    return { c, started: () => started, name, look };
  };
  const rs = [room('A', 0), room('B', 1), room('C', 2), room('D', 3)];
  await rs[0].c.m.connect(url, card('A', 0), { create: 'friendly' });
  await until(() => code.length === 4);
  for (const r of rs.slice(1)) await r.c.m.connect(url, card(r.name, r.look), { join: code });
  await until(() => rs.every((r) => r.c.m.room?.members.length === 4));
  // Auto-balanced: two per team. A full team refuses a switch.
  const teamOf = (i: number) => rs[0].c.m.room!.members[i].team;
  assert.equal([0, 1, 2, 3].filter((i) => teamOf(i) === 0).length, 2);
  rs[1].c.m.switchTeam();
  await until(() => errors.includes('teams'));
  // Joining a full room fails.
  const late = room('E', 4);
  await late.c.m.connect(url, card('E', 4), { join: code });
  await until(() => errors.includes('full'));
  late.c.m.close();
  rs[0].c.m.startRoom();
  await until(() => rs.every((r) => r.started()));
  assert.ok(rs.every((r) => r.c.m.friendly && r.c.m.mode === '2v2'));
  await playAndCompare(rs.map((r) => r.c), 600);
  for (const r of rs) r.c.m.close();
});

test('an unknown room code is refused', async () => {
  const url = `ws://127.0.0.1:${server.port}`;
  const errs: string[] = [];
  const m = new OnlineMatch({ onStatus: () => {}, onMatchStart: () => {}, onRoomError: (e) => errs.push(e) });
  await m.connect(url, card('X', 0), { join: '0000' });
  await until(() => errs.includes('notFound') || errs.length > 0);
  m.close();
});
