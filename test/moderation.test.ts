import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ranking, offensiveName, validName } from '../server/src/ranking';

test('offensive nicknames are refused, real names are not', () => {
  for (const bad of ['fuck_you', 'F.u.c.k', 'orospu', 'amk123', 'siktir', 'хуйло', 'Puta10']) assert.ok(offensiveName(bad), bad);
  for (const ok of ['Musik', 'Gotham', 'Amin', 'Amina', 'Picasso', 'Grape', 'Mehmet', 'Deniz', 'Sikander']) {
    assert.ok(!offensiveName(ok), ok);
    assert.ok(validName(ok), ok);
  }
  assert.ok(!validName('fuck'));
});

test('reports are kept per name and an admin reset renames the player', () => {
  const r = new Ranking(':memory:');
  assert.equal(r.auth('a1b2c3d4e5f60718', 'f'.repeat(40), { name: 'Rude1', trophies: 0, look: 0, lvl: 1, cc: 'tr' }), 0);
  r.report('x', 'Rude1', 'name');
  r.report('x', 'Rude1', 'name'); // same reporter: counted once
  r.report('y', 'Rude1', 'cheat');
  const open = r.openReports();
  assert.equal(open.length, 1);
  assert.equal(open[0].count, 2);
  assert.equal(r.resetName('Rude1'), 1);
  assert.equal(r.openReports().length, 0);
  assert.ok(!r.nameTaken('Rude1'));
});

test('an offensive name sent at sign-in is not stored', () => {
  const r = new Ranking(':memory:');
  r.auth('0123456789abcdef', 'e'.repeat(40), { name: 'fuckface', trophies: 0, look: 0, lvl: 1, cc: 'us' });
  assert.ok(!r.nameTaken('fuckface'));
});
