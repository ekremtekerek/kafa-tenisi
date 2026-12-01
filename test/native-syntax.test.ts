import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

// The phone's JS engine rejects some newer syntax the browser accepts; one such
// regex in one file stops the whole game script from loading (1 Dec 2026:
// the nickname check's \p{L} froze the loading screen after an OTA update).
const ROOT = path.resolve(import.meta.dirname, '../client/assets/scripts');
const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(path.join(d, f)).isDirectory() ? files(path.join(d, f)) : f.endsWith('.ts') ? [path.join(d, f)] : []));

test('client code has no regex syntax the native JS engine cannot parse', () => {
  for (const f of files(ROOT)) {
    const src = readFileSync(f, 'utf8');
    assert.ok(!/\[pP]\{/.test(src), `${path.relative(ROOT, f)}: Unicode property escape (\p{...})`);
    assert.ok(!/\(\?<[=!]/.test(src), `${path.relative(ROOT, f)}: regex lookbehind`);
  }
});
