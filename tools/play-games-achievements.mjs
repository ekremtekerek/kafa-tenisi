// Builds the Play Games achievements import ZIP for Play Console
// (Play Games Services > Achievements > Import achievements):
//   AchievementsMetadata.csv, AchievementsLocalizations.csv,
//   AchievementsIconsMappings.csv and one 512x512 icon per achievement.
//
//   node tools/play-games-achievements.mjs [out dir]   (default docs/store/play-games)
//
// One Play achievement per in-game achievement step (meta/progress.ts
// ACHIEVEMENTS: 8 stats x 4 steps). Points add up to Play's maximum of 1000;
// they become the player's Play Games XP / level. Names come from the game's
// own i18n strings (ach.<stat> with {n}).
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';

// playwright-core lives in the tools workspace used for store art (not a project dependency).
const { chromium } = createRequire(process.env.KT_PW ?? 'D:/Temp/kt-pw/')('playwright-core');

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.resolve(process.argv[2] ?? path.join(ROOT, 'docs/store/play-games'));
const I18N = path.join(ROOT, 'client/assets/resources/i18n');
const ICONS = path.join(ROOT, 'client/assets/resources/icons');
const CHROME = 'D:/Tools/ms-playwright/chromium-1248/chrome-win64/chrome.exe';

/** Same table as client/assets/scripts/meta/progress.ts ACHIEVEMENTS (kept in sync by hand; checked below). */
export const STEPS = {
  matches: [5, 25, 100, 500],
  wins: [3, 20, 75, 300],
  points: [25, 150, 600, 2500],
  packs: [1, 10, 40, 150],
  upgrades: [1, 10, 30, 70],
  chars: [4, 5, 6, 8],
  level: [3, 8, 15, 30],
  trophies: [100, 500, 1500, 3000],
};
/** Play Games points per step (multiples of 5; 8 x 125 = 1000, Play's cap). */
const POINTS = [10, 20, 35, 60];
const ART = { matches: 'ball', wins: 'crown', points: 'star', packs: 'pack1', upgrades: 'energy', chars: 'cards', level: 'medal', trophies: 'trophy' };
const TIERS = [
  ['#E0A86A', '#9C5B25', 'I'],
  ['#E9EEF5', '#8C99AD', 'II'],
  ['#FFE16A', '#D18A00', 'III'],
  ['#B79BFF', '#5B2FD6', 'IV'],
];
/** Default locale of the Play Games project (Play Console asks for en-US). */
const DEFAULT = 'en';
/** i18n file -> Play Games locale code. */
const LOCALES = {
  tr: 'tr-TR', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', pt: 'pt-BR', it: 'it-IT', pl: 'pl-PL', nl: 'nl-NL',
  id: 'id', ru: 'ru-RU', uk: 'uk', ar: 'ar', hi: 'hi-IN', ja: 'ja-JP', ko: 'ko-KR', th: 'th', vi: 'vi',
  'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW',
};

// The table must match the game's (a drift would unlock the wrong achievements).
const progress = readFileSync(path.join(ROOT, 'client/assets/scripts/meta/progress.ts'), 'utf8');
for (const [id, steps] of Object.entries(STEPS)) {
  if (!progress.includes(`{ id: '${id}', steps: [${steps.join(', ')}] }`)) throw new Error(`STEPS.${id} differs from meta/progress.ts`);
}

const strings = (loc) => JSON.parse(readFileSync(path.join(I18N, `${loc}.json`), 'utf8'));
const fill = (s, n) => s.replace('{n}', String(n));
/** English reads badly with a 1 ("Open 1 packs"). */
const EN_ONE = { packs: 'Open your first pack', upgrades: 'Upgrade a character' };
/** Play's CSV has no quoting: commas are not allowed in names and descriptions. */
const clean = (s) => s.replace(/[,،、，]/g, ' ').replace(/\s+/g, ' ').trim();
const key = (id, k) => `${id}_${k + 1}`;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(path.join(OUT, 'zip'), { recursive: true });

const en = strings(DEFAULT);
const title = en['app.title'] ?? 'Head Tennis';
const meta = [];
const locs = [];
const maps = [];
let order = 1;
for (const [id, steps] of Object.entries(STEPS)) {
  steps.forEach((n, k) => {
    const name = clean(n === 1 && EN_ONE[id] ? EN_ONE[id] : fill(en[`ach.${id}`], n));
    // The Name column is the key that the other two files refer to.
    meta.push([name, clean(`${name} in ${title}.`), 'False', '', 'Revealed', POINTS[k], order++].join(','));
    for (const [file, code] of Object.entries(LOCALES)) {
      const t = strings(file);
      const local = clean(fill(t[`ach.${id}`] ?? en[`ach.${id}`], n));
      locs.push([name, local, local, code].join(','));
    }
    maps.push(`${name},${key(id, k)}.png`);
  });
}
const names = new Set(meta.map((m) => m.split(',')[0]));
if (names.size !== meta.length) throw new Error('achievement names must be unique');
writeFileSync(path.join(OUT, 'zip/AchievementsMetadata.csv'), meta.join('\n') + '\n');
writeFileSync(path.join(OUT, 'zip/AchievementsLocalizations.csv'), locs.join('\n') + '\n');
writeFileSync(path.join(OUT, 'zip/AchievementsIconsMappings.csv'), maps.join('\n') + '\n');

// Icons: the game's own 3D icon on a tier badge (bronze, silver, gold, diamond).
const b64 = (f) => readFileSync(f).toString('base64');
const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
for (const [id, steps] of Object.entries(STEPS)) {
  const art = `data:image/png;base64,${b64(path.join(ICONS, `${ART[id]}.png`))}`;
  for (let k = 0; k < steps.length; k++) {
    const [light, dark, roman] = TIERS[k];
    await page.setContent(`<html><body style="margin:0;width:512px;height:512px;background:transparent;">
      <div style="position:absolute;inset:16px;border-radius:50%;background:radial-gradient(circle at 35% 30%, ${light}, ${dark});box-shadow:inset 0 -18px 0 rgba(0,0,0,.22), inset 0 0 0 14px rgba(255,255,255,.35);"></div>
      <img src="${art}" style="position:absolute;left:106px;top:86px;width:300px;height:300px;filter:drop-shadow(0 10px 8px rgba(0,0,0,.35));">
      <div style="position:absolute;left:0;right:0;bottom:46px;text-align:center;font:900 76px 'Arial Black',sans-serif;color:#fff;-webkit-text-stroke:10px #10213f;paint-order:stroke fill;">${roman}</div>
    </body></html>`);
    await page.screenshot({ path: path.join(OUT, `zip/${key(id, k)}.png`), omitBackground: true });
  }
}
await browser.close();

// Play Console wants one ZIP with everything at its root.
const zip = path.join(OUT, 'achievements.zip');
if (existsSync(zip)) rmSync(zip);
execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${path.join(OUT, 'zip')}\\*' -DestinationPath '${zip}'`]);
console.log(`${meta.length} achievements, ${locs.length} translations -> ${zip}`);
