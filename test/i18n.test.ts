import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SUPPORTED_LOCALES, format, isRtl, resolveLocale } from '../client/assets/scripts/i18n/locale';

const DIR = join(import.meta.dirname, '..', 'client', 'assets', 'resources', 'i18n');

function load(locale: string): Record<string, string> {
  return JSON.parse(readFileSync(join(DIR, `${locale}.json`), 'utf8'));
}

test('every supported locale has a file and every file is supported', () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
  assert.deepEqual(files, [...SUPPORTED_LOCALES].sort());
});

test('all locales have exactly the English keys, no empty values, same placeholders', () => {
  const en = load('en');
  const keys = Object.keys(en).sort();
  for (const l of SUPPORTED_LOCALES) {
    const d = load(l);
    assert.deepEqual(Object.keys(d).sort(), keys, `${l}: key mismatch`);
    for (const k of keys) {
      assert.ok(d[k].trim().length > 0, `${l}.${k} is empty`);
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      assert.equal(ph(d[k]), ph(en[k]), `${l}.${k} placeholders differ`);
    }
  }
});

test('the game title is localized (not the English one) outside English', () => {
  const enTitle = load('en')['app.title'];
  for (const l of SUPPORTED_LOCALES) {
    if (l === 'en') continue;
    assert.notEqual(load(l)['app.title'], enTitle, `${l} still uses the English title`);
  }
});

test('resolveLocale maps platform codes', () => {
  const cases: [string | null, string][] = [
    ['tr-TR', 'tr'],
    ['tr', 'tr'],
    ['pt-BR', 'pt'],
    ['pt_PT', 'pt'],
    ['zh-CN', 'zh-Hans'],
    ['zh-Hans-CN', 'zh-Hans'],
    ['zh_TW', 'zh-Hant'],
    ['zh-HK', 'zh-Hant'],
    ['zh-Hant', 'zh-Hant'],
    ['zh', 'zh-Hans'],
    ['in', 'id'],
    ['ar-SA', 'ar'],
    ['sw-KE', 'en'],
    ['', 'en'],
    [null, 'en'],
  ];
  for (const [raw, want] of cases) assert.equal(resolveLocale(raw), want, String(raw));
});

test('rtl + format helpers', () => {
  assert.equal(isRtl('ar'), true);
  assert.equal(isRtl('tr'), false);
  assert.equal(format('Player {n} wins!', { n: 2 }), 'Player 2 wins!');
  assert.equal(format('{x} stays', {}), '{x} stays');
});
