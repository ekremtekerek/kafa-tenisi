import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ranking } from '../server/src/ranking';
import { startServer } from '../server/src/server';

const TOKEN = 'x'.repeat(40);
const card = (name: string) => ({ name, trophies: 0, look: 0, lvl: 1, cc: 'tr' });
const ident = (n: number) => ({ id: n.toString(16).padStart(16, '0'), token: 'ab'.repeat(16) + n.toString(16).padStart(4, '0') });

test('admin player list: off without a token, needs the password, people only', async () => {
  const ranking = new Ranking();
  ranking.ensureBots(3, (i) => ({ name: `Bot${i}`, cc: 'tr', look: 0, target: 500 }));
  const a = ident(1);
  ranking.auth(a.id, a.token, card('Oyuncu1234'));
  ranking.setName(a.id, 'Gercek');

  const off = await startServer(0, () => {}, { ranking, botAfter: null });
  assert.equal((await fetch(`http://127.0.0.1:${off.port}/admin`)).status, 404);
  await off.close();

  const s = await startServer(0, () => {}, { ranking, botAfter: null, adminToken: TOKEN });
  const base = `http://127.0.0.1:${s.port}`;
  const page = await fetch(`${base}/admin`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('cache-control') ?? '', /no-store/);
  assert.equal((await fetch(`${base}/admin/players`)).status, 401);
  assert.equal((await fetch(`${base}/admin/players`, { headers: { authorization: 'Bearer wrong' } })).status, 401);
  const r = await fetch(`${base}/admin/players`, { headers: { authorization: `Bearer ${TOKEN}` } });
  assert.equal(r.status, 200);
  const d = (await r.json()) as { summary: { total: number; named: number }; players: { name: string; named: boolean; created: number }[] };
  assert.equal(d.summary.total, 1, 'bots are not counted');
  assert.deepEqual(d.players.map((p) => [p.name, p.named]), [['Gercek', true]]);
  assert.ok(d.players[0].created > 0);
  assert.ok(!JSON.stringify(d).includes(a.id), 'no ids leave the server');
  // Guessing is cut off after a few wrong passwords a minute.
  for (let i = 0; i < 10; i++) await fetch(`${base}/admin/players`, { headers: { authorization: 'Bearer nope' } });
  assert.equal((await fetch(`${base}/admin/players`, { headers: { authorization: `Bearer ${TOKEN}` } })).status, 429);
  await s.close();
  ranking.close();
});
