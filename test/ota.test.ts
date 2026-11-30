import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { startServer, type MatchServer } from '../server/src/server';

let server: MatchServer;
let dir: string;
let url: string;

before(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'kt-ota-test-'));
  mkdirSync(path.join(dir, 'android/7/1/src'), { recursive: true });
  writeFileSync(path.join(dir, 'android/7/version.manifest'), '{"version":"7.1"}');
  writeFileSync(path.join(dir, 'android/7/1/src/a.js'), 'console.log(1)');
  writeFileSync(path.join(path.dirname(dir), 'kt-ota-secret.txt'), 'secret');
  server = await startServer(0, () => {}, { otaDir: dir });
  url = `http://127.0.0.1:${server.port}`;
});
after(async () => {
  await server.close();
  rmSync(dir, { recursive: true, force: true });
  rmSync(path.join(path.dirname(dir), 'kt-ota-secret.txt'), { force: true });
});

test('OTA files are served, manifests uncached, files cached', async () => {
  const m = await fetch(`${url}/ota/android/7/version.manifest`);
  assert.equal(m.status, 200);
  assert.equal(m.headers.get('cache-control'), 'no-cache');
  assert.deepEqual(await m.json(), { version: '7.1' });
  const f = await fetch(`${url}/ota/android/7/1/src/a.js`);
  assert.equal(f.status, 200);
  assert.match(f.headers.get('cache-control') ?? '', /immutable/);
  assert.equal(await f.text(), 'console.log(1)');
});

test('OTA refuses paths outside its folder and missing files', async () => {
  for (const p of ['/ota/../kt-ota-secret.txt', '/ota/%2e%2e/kt-ota-secret.txt', '/ota/..%2fkt-ota-secret.txt']) {
    const r = await fetch(`${url}${p}`);
    assert.ok(r.status === 403 || r.status === 404, `${p} -> ${r.status}`);
    assert.notEqual(await r.text(), 'secret');
  }
  assert.equal((await fetch(`${url}/ota/android/7/nope.js`)).status, 404);
  assert.equal((await fetch(`${url}/ota/android`)).status, 404);
});

test('every OTA revision changes at least one file (Cocos crashes on an empty diff)', async () => {
  const { manifest } = await import('../tools/ota.mjs');
  const data = mkdtempSync(path.join(tmpdir(), 'kt-ota-data-'));
  try {
    mkdirSync(path.join(data, 'src'), { recursive: true });
    mkdirSync(path.join(data, 'assets'), { recursive: true });
    writeFileSync(path.join(data, 'src/game.js'), 'same');
    const r0 = manifest(data, '7', 0).project.assets as Record<string, { md5: string }>;
    const r1 = manifest(data, '7', 1).project.assets as Record<string, { md5: string }>;
    assert.equal(r0['src/game.js'].md5, r1['src/game.js'].md5);
    assert.ok(Object.keys(r1).some((k) => r0[k]?.md5 !== r1[k].md5), 'no file differs between revisions');
  } finally {
    rmSync(data, { recursive: true, force: true });
  }
});
