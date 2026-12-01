import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { OnlineMatch } from '../client/assets/scripts/net/online';
import { RankingClient } from '../client/assets/scripts/net/ranking';
import { Ranking, WIN_POINTS, monthKey, nameKey, validName, weekKey } from '../server/src/ranking';
import { startServer, type MatchServer } from '../server/src/server';

const card = (name: string, cc = 'tr') => ({ name, trophies: 0, look: 0, lvl: 1, cc });
const ident = (n: number) => ({ id: n.toString(16).padStart(16, '0'), token: 'ab'.repeat(16) + n.toString(16).padStart(4, '0') });

test('auth registers, then needs the same token', () => {
  const r = new Ranking();
  const a = ident(1);
  assert.equal(r.auth(a.id, a.token, card('A')), 0);
  assert.equal(r.auth(a.id, a.token, card('A2')), 0);
  assert.equal(r.auth(a.id, 'cd'.repeat(16), card('X')), null, 'stolen id');
  assert.equal(r.auth('not-hex', a.token, card('X')), null);
  r.close();
});

test('results move trophies and period points; boards rank them', () => {
  const r = new Ranking();
  const [a, b, c] = [ident(1), ident(2), ident(3)];
  for (const [i, x] of [a, b, c].entries()) r.auth(x.id, x.token, card(`P${i}`, ['tr', 'de', 'br'][i]));
  r.record([a.id], [b.id]);
  r.record([a.id], [c.id]);
  r.record([c.id], [b.id]);
  const all = r.board('all', b.id);
  assert.deepEqual(
    all.rows.map((x) => [x.name, x.points]),
    [
      ['P0', WIN_POINTS * 2],
      ['P2', WIN_POINTS], // lost at 0 (never below zero), then won
    ],
  );
  assert.equal(all.rows[0].cc, 'tr');
  assert.equal(all.me.rank, 0, 'b has no trophies (never below zero)');
  const week = r.board('week', c.id);
  assert.equal(week.rows[0].name, 'P0');
  assert.deepEqual(week.me, { rank: 2, points: WIN_POINTS });
  r.close();
});

test('month end: top 10 get prizes once, the champion the most; a prize is claimed once', () => {
  let now = Date.UTC(2026, 10, 15);
  const r = new Ranking(':memory:', () => now);
  const ids = Array.from({ length: 12 }, (_, i) => ident(i + 1));
  ids.forEach((x, i) => r.auth(x.id, x.token, card(`P${i}`)));
  // P0 wins most, then P1, ...
  ids.forEach((x, i) => {
    for (let k = 0; k < 12 - i; k++) r.record([x.id], []);
  });
  assert.deepEqual(r.prizes(ids[0].id), [], 'nothing before the month ends');
  now = Date.UTC(2026, 11, 2);
  const p0 = r.prizes(ids[0].id);
  assert.equal(p0.length, 1);
  assert.equal(p0[0].rank, 1);
  assert.equal(p0[0].period, monthKey(Date.UTC(2026, 10, 15)));
  const p1 = r.prizes(ids[1].id)[0];
  assert.ok(p0[0].gems > p1.gems);
  assert.equal(r.prizes(ids[11].id).length, 0, 'rank 12: no prize');
  // Settling again does not double the prizes.
  r.board('month', null);
  assert.equal(r.prizes(ids[0].id).length, 1);
  assert.equal(r.claim(ids[0].id, p0[0].pid), true);
  assert.equal(r.claim(ids[0].id, p0[0].pid), false);
  assert.equal(r.claim(ids[1].id, p0[0].pid), false, 'not your prize');
  assert.equal(r.prizes(ids[0].id).length, 0);
  assert.notEqual(weekKey(Date.UTC(2026, 10, 15)), weekKey(Date.UTC(2026, 10, 23)));
  r.close();
});

// ------------------------------------------------------------ over sockets

let server: MatchServer;
before(async () => {
  server = await startServer(0);
});
after(async () => {
  await server.close();
});

async function until(pred: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 5));
  }
}

function player() {
  let started = false;
  let trophies = -1;
  const m = new OnlineMatch({ onStatus: () => {}, onMatchStart: () => (started = true), onTrophies: (t) => (trophies = t) });
  return { m, started: () => started, trophies: () => trophies };
}

test('a match is rated only when both sides report the same winner', async () => {
  const url = `ws://127.0.0.1:${server.port}`;
  const a = player();
  const b = player();
  await a.m.connect(url, card('A'), { queue: '1v1' }, ident(101));
  await b.m.connect(url, card('B', 'de'), { queue: '1v1' }, ident(102));
  await until(() => a.started() && b.started());
  const teamA = a.m.seat & 1;
  // A claims a win, B says B won: no rating.
  a.m.reportResult(teamA);
  b.m.reportResult(1 - teamA);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(a.trophies(), 0);
  a.m.close();
  b.m.close();

  // Honest end: both say A won.
  const a2 = player();
  const b2 = player();
  await a2.m.connect(url, card('A'), { queue: '1v1' }, ident(101));
  await b2.m.connect(url, card('B', 'de'), { queue: '1v1' }, ident(102));
  await until(() => a2.started() && b2.started());
  const ta = a2.m.seat & 1;
  a2.m.reportResult(ta);
  a2.m.close(); // leaving after reporting is not a forfeit
  b2.m.reportResult(ta);
  await until(() => b2.trophies() >= 0);
  const rc = new RankingClient();
  await rc.connect(url, ident(101), card('A'));
  const board = await rc.board('all');
  assert.equal(board.rows[0].name, 'A');
  assert.equal(board.rows[0].cc, 'tr');
  assert.equal(board.me.rank, 1);
  assert.equal(board.me.points, WIN_POINTS);
  rc.close();
  b2.m.close();
});

test('leaving a running match forfeits it', async () => {
  const url = `ws://127.0.0.1:${server.port}`;
  const a = player();
  const b = player();
  await a.m.connect(url, card('C'), { queue: '1v1' }, ident(201));
  await b.m.connect(url, card('D'), { queue: '1v1' }, ident(202));
  await until(() => a.started() && b.started());
  a.m.close();
  await until(() => b.trophies() === WIN_POINTS);
  b.m.close();
});

test('cloud save: newer revisions replace older ones; a transfer code moves the account and signs the old phone out', () => {
  const r = new Ranking();
  const a = ident(301);
  r.auth(a.id, a.token, card('Save'));
  assert.equal(r.loadData(a.id), null);
  assert.deepEqual(r.saveData(a.id, 5, '{"v":2,"coins":10}'), { ok: true, rev: 5 });
  assert.deepEqual(r.saveData(a.id, 4, '{"v":2,"coins":1}'), { ok: false, rev: 5 }, 'an older copy never overwrites');
  assert.deepEqual(r.saveData(a.id, 9, '{"v":2,"coins":99}'), { ok: true, rev: 9 });
  assert.equal(r.loadData(a.id)?.data, '{"v":2,"coins":99}');
  const code = r.transferCode(a.id);
  assert.match(code, /^[1-9]\d{11}$/);
  assert.equal(r.transferCode(a.id), code, 'the same code until it is used');
  assert.equal(r.redeem('123456789012'), null);
  const moved = r.redeem(code)!;
  assert.equal(moved.id, a.id);
  assert.equal(r.auth(a.id, a.token, card('Save')), null, 'the old phone is signed out');
  assert.equal(r.auth(moved.id, moved.token, card('Save')), 0, 'the new phone signs in');
  assert.equal(r.redeem(code), null, 'a code works once');
  assert.notEqual(r.transferCode(a.id), code, 'a fresh code afterwards');
  r.close();
});

test('cloud save over the socket: save, load, code, redeem on a new connection', async () => {
  const url = `ws://127.0.0.1:${server.port}`;
  const a = ident(302);
  const rc = new RankingClient();
  await rc.connect(url, a, card('Cloud'));
  assert.deepEqual(await rc.save(3, '{"v":2}'), { rev: 3, ok: true });
  assert.deepEqual(await rc.load(), { rev: 3, data: '{"v":2}' });
  const code = await rc.transferCode();
  rc.close();
  assert.equal(await RankingClient.redeem(url, '000000000000'), 'bad');
  const moved = await RankingClient.redeem(url, code);
  assert.ok(typeof moved === 'object' && moved.id === a.id);
  const rc2 = new RankingClient();
  await rc2.connect(url, moved as { id: string; token: string }, card('Cloud'));
  assert.deepEqual(await rc2.load(), { rev: 3, data: '{"v":2}' });
  rc2.close();
});

test('account deletion removes the player, scores, saves, codes and prizes', () => {
  const r = new Ranking();
  const a = ident(401);
  r.auth(a.id, a.token, card('Gone'));
  r.record([a.id], []);
  r.saveData(a.id, 3, '{"v":2}');
  r.transferCode(a.id);
  r.deleteAccount(a.id);
  assert.equal(r.loadData(a.id), null);
  assert.equal(r.board('all', a.id).rows.length, 0);
  assert.equal(r.games(a.id), 0);
  assert.equal(r.auth(a.id, a.token, card('Again')), 0, 'the id starts over as a new player');
  r.close();
});

test('nicknames: one owner each (case and Turkish i folded), suggestions are free', () => {
  const r = new Ranking();
  const [a, b] = [ident(501), ident(502)];
  r.auth(a.id, a.token, card('Oyuncu1111'));
  r.auth(b.id, b.token, card('Oyuncu2222'));
  assert.equal(nameKey('ALİ'), nameKey('alı'));
  assert.deepEqual(r.setName(a.id, 'Ali_Kafa'), { ok: true, name: 'Ali_Kafa' });
  assert.deepEqual(r.setName(a.id, 'Ali_Kafa'), { ok: true, name: 'Ali_Kafa' }, 'own name again is fine');
  const taken = r.setName(b.id, 'ALİ_KAFA');
  assert.equal(taken.ok, false);
  assert.ok(!taken.ok && taken.reason === 'taken' && taken.suggestions.length === 3);
  for (const s of !taken.ok ? taken.suggestions : []) {
    assert.ok(validName(s), s);
    assert.ok(!r.nameTaken(s), s + ' is free');
  }
  for (const bad of ['ab', 'a'.repeat(17), 'has space', '1234', 'Admin42', 'x<y>']) assert.equal(r.setName(b.id, bad).ok, false, bad);
  // An old client cannot take a claimed name through sign-in.
  r.auth(b.id, b.token, card('ali_kafa'));
  assert.equal(r.board('all', null).rows.length, 0);
  assert.equal(r.setName(b.id, 'Veli').ok, true);
  r.close();
});

test('nickname claim over the socket', async () => {
  const url = `ws://127.0.0.1:${server.port}`;
  const [a, b] = [ident(601), ident(602)];
  const ra = new RankingClient();
  await ra.connect(url, a, card('Oyuncu6010'));
  assert.equal((await ra.setName('SocketName')).ok, true);
  ra.close();
  const rb = new RankingClient();
  await rb.connect(url, b, card('Oyuncu6020'));
  const r = await rb.setName('socketname');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'taken');
  assert.equal(r.suggestions.length, 3);
  rb.close();
});
