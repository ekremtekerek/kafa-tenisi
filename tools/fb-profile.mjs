// Facebook page profile picture: 720x720, shown as a circle (176 px on desktop),
// so everything stays inside the inscribed circle.
//   node tools/fb-profile.mjs   -> docs/store/img/social/fb-profile.png (+ fb-profile-circle-preview.png)
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'docs/store/img/social');
const { chromium } = createRequire(process.env.KT_PW ?? 'D:/Temp/kt-pw/')('playwright-core');
mkdirSync(OUT, { recursive: true });

const url = (f, type) => `data:${type};base64,${readFileSync(path.join(ROOT, f)).toString('base64')}`;
const CHAR = url('client/assets/resources/chars/deniz/idle.png', 'image/png');
const BALL = url('client/assets/resources/icons/ball.png', 'image/png');

const html = (circle) => `<html><head><style>
  body{margin:0;width:720px;height:720px;overflow:hidden;background:transparent;}
  .c{position:absolute;inset:0;overflow:hidden;${circle ? 'border-radius:50%;' : ''}
    background:radial-gradient(circle at 50% 42%,#2b5fd9 0%,#1a3a9e 45%,#0b1638 100%);}
  .glow{position:absolute;left:50%;top:44%;width:560px;height:560px;transform:translate(-50%,-50%);border-radius:50%;
    background:radial-gradient(circle,rgba(255,226,120,.35),rgba(255,226,120,0) 65%);}
  .char{position:absolute;left:50%;top:70px;width:600px;transform:translateX(-52%);filter:drop-shadow(0 10px 0 rgba(8,14,40,.55));}
  .ball{position:absolute;left:468px;top:96px;width:150px;filter:drop-shadow(0 6px 0 rgba(8,14,40,.55));}
</style></head><body><div class="c"><div class="glow"></div>
  <img class="char" src="${CHAR}"><img class="ball" src="${BALL}"></div></body></html>`;

const browser = await chromium.launch({ executablePath: 'D:/Tools/ms-playwright/chromium-1248/chrome-win64/chrome.exe' });
const page = await browser.newPage({ viewport: { width: 720, height: 720 } });
for (const [circle, name] of [[false, 'fb-profile.png'], [true, 'fb-profile-circle-preview.png']]) {
  await page.setContent(html(circle));
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  await page.screenshot({ path: path.join(OUT, name), omitBackground: true });
}
await browser.close();
console.log('ok ->', OUT);
