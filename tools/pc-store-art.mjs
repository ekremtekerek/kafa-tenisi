// Google Play Games on PC store art (Play Console > Store listing > "Google Play
// Games on PC assets"): a 16:9 text-free feature graphic, 600x400 transparent
// logos with the game's name, and 16:9 gameplay screenshots taken from the
// store-video base footage (D:/Temp/ktvid, see docs/store/video).
//   node tools/pc-store-art.mjs        -> docs/store/img/pc/
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'docs/store/img/pc');
const FF = 'D:/Tools/ffmpeg/ffmpeg.exe';
const FOOTAGE = process.env.KT_FOOTAGE ?? 'D:/Temp/ktvid';
const { chromium } = createRequire(process.env.KT_PW ?? 'D:/Temp/kt-pw/')('playwright-core');
const ff = (args) => execFileSync(FF, ['-v', 'error', '-y', ...args]);
mkdirSync(OUT, { recursive: true });

// Feature graphic: the key art, filled to 1920x1080.
ff(['-i', path.join(ROOT, 'client/assets/resources/bg/loading.jpg'), '-vf', 'scale=-2:1080,crop=1920:1080', path.join(OUT, 'feature-1920.png')]);

// Screenshots: mid-clip frames (away from the cross-fades) of each base reel.
const SHOTS = { tr: [1.5, 5.2, 10, 14.7, 19.5, 24.2], en: [1.5, 5.2, 10, 15, 19, 23] };
for (const [key, times] of Object.entries(SHOTS)) {
  times.forEach((t, i) => ff(['-ss', String(t), '-i', `${FOOTAGE}/base_${key}.mp4`, '-frames:v', '1', path.join(OUT, `shot-${key}-${i + 1}.png`)]));
}

// Logos: the game's name in the game font on transparency.
const b64 = (f) => readFileSync(f).toString('base64');
const FONT = `data:font/ttf;base64,${b64(path.join(ROOT, 'client/assets/resources/fonts/LuckiestGuy.ttf'))}`;
const BALL = `data:image/png;base64,${b64(path.join(ROOT, 'client/assets/resources/icons/ball.png'))}`;
const listing = JSON.parse(readFileSync(path.join(ROOT, 'docs/store/listing.json'), 'utf8'));
const browser = await chromium.launch({ executablePath: 'D:/Tools/ms-playwright/chromium-1248/chrome-win64/chrome.exe' });
const page = await browser.newPage({ viewport: { width: 600, height: 400 } });
for (const key of ['tr', 'en']) {
  const name = listing[key].title.split(/[:：]/)[0].trim();
  const [a, b] = name.split(' ');
  await page.setContent(`<html><head><style>@font-face{font-family:Game;src:url(${FONT});}
    body{margin:0;width:600px;height:400px;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:Game;}
    .w{font-size:118px;line-height:.92;color:#FFD23F;-webkit-text-stroke:14px #10213f;paint-order:stroke fill;text-shadow:0 10px 0 #10213f;}
    .w2{color:#fff;}</style></head><body>
    <img src="${BALL}" style="width:110px;height:110px;margin-bottom:-6px;filter:drop-shadow(0 6px 0 #10213f);">
    <div class="w">${a}</div><div class="w w2">${b ?? ''}</div></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, `logo-${key}.png`), omitBackground: true });
}
await browser.close();
console.log('ok ->', OUT);
