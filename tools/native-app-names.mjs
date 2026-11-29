// Writes the localized home-screen app name for Android and iOS from the
// game's own i18n files (key "app.title"), so the launcher name always matches
// the in-game title in every device language.
//
// Usage (after Cocos created client/native/engine/...):
//   node tools/native-app-names.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const I18N = join(ROOT, 'client', 'assets', 'resources', 'i18n');
const ANDROID_RES = join(ROOT, 'client', 'native', 'engine', 'android', 'res');
const IOS_DIR = join(ROOT, 'client', 'native', 'engine', 'ios', 'Localization');
/** Cocos regenerates the default app_name here on every build (from the build name). */
const ANDROID_BUILD_STRINGS = join(ROOT, 'client', 'build', process.env.KT_ANDROID_OUT ?? 'android', 'proj', 'res', 'values', 'strings.xml');

/** Our locale -> Android resource qualifiers (legacy + BCP-47 forms). */
const ANDROID_QUALIFIERS = {
  'zh-Hans': ['zh', 'zh-rCN', 'zh-rSG', 'b+zh+Hans'],
  'zh-Hant': ['zh-rTW', 'zh-rHK', 'zh-rMO', 'b+zh+Hant'],
  id: ['in', 'id'],
  pt: ['pt'],
};
/** Our locale -> iOS .lproj names. */
const IOS_LPROJ = {
  'zh-Hans': ['zh-Hans'],
  'zh-Hant': ['zh-Hant', 'zh-HK'],
  pt: ['pt', 'pt-BR', 'pt-PT'],
};

const xmlEscape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, "\\'").replace(/"/g, '\\"');
const plistEscape = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

const titles = {};
for (const f of readdirSync(I18N).filter((x) => x.endsWith('.json'))) {
  titles[f.slice(0, -5)] = JSON.parse(readFileSync(join(I18N, f), 'utf8'))['app.title'];
}

function write(file, content) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

let android = 0;
if (existsSync(ANDROID_RES)) {
  for (const [loc, title] of Object.entries(titles)) {
    if (loc === 'en') continue; // default name: patched into the build output below
    const quals = ANDROID_QUALIFIERS[loc] ?? [loc];
    for (const q of quals) {
      const dir = `values-${q}`;
      const file = join(ANDROID_RES, dir, 'app_name.xml');
      write(file, `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name" translatable="false">${xmlEscape(title)}</string>\n</resources>\n`);
      android++;
    }
  }
  if (existsSync(ANDROID_BUILD_STRINGS)) {
    const xml = readFileSync(ANDROID_BUILD_STRINGS, 'utf8');
    const patched = xml.replace(/(<string name="app_name"[^>]*>)[^<]*(<\/string>)/,`$1${xmlEscape(titles.en)}$2`);
    writeFileSync(ANDROID_BUILD_STRINGS, patched);
    android++;
  }
} else {
  console.warn('Android project not generated yet (build Android once in Cocos), skipped.');
}

let ios = 0;
if (existsSync(join(ROOT, 'client', 'native', 'engine', 'ios'))) {
  for (const [loc, title] of Object.entries(titles)) {
    for (const l of IOS_LPROJ[loc] ?? [loc]) {
      write(join(IOS_DIR, `${l}.lproj`, 'InfoPlist.strings'), `"CFBundleDisplayName" = "${plistEscape(title)}";\n"CFBundleName" = "${plistEscape(title)}";\n`);
      ios++;
    }
  }
} else {
  console.warn('iOS project not generated yet, skipped.');
}
console.log(`app names: ${Object.keys(titles).length} locales -> android ${android} files, ios ${ios} files`);
