// Facebook page cover: 1640x624 (shown 820x312 on desktop; phones crop the
// sides to the middle ~1110 px, so the name and text stay in the centre).
//   node tools/fb-cover.mjs   -> docs/store/img/social/fb-cover-<tr|en>.png
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'docs/store/img/social');
const { chromium } = createRequire(process.env.KT_PW ?? 'D:/Temp/kt-pw/')('playwright-core');
mkdirSync(OUT, { recursive: true });

const b64 = (f) => readFileSync(path.join(ROOT, f)).toString('base64');
const FONT = `data:font/ttf;base64,${b64('client/assets/resources/fonts/LuckiestGuy.ttf')}`;
const ART = `data:image/jpeg;base64,${b64('client/assets/resources/bg/loading.jpg')}`;
/** The game font has no dotted capital I: draw the dot (Turkish "İ") by hand. */
const dotI = (s) => s.replace(/İ/g, '<span class="i">I<i></i></span>');
const TEXT = {
  tr: { name: ['KAFA', 'TENİSİ'], tag: '1V1 · 2V2 · ONLİNE MAÇ', cta: "GOOGLE PLAY'DE ÜCRETSİZ" },
  en: { name: ['HEAD', 'TENNIS'], tag: '1V1 · 2V2 · ONLINE MATCHES', cta: 'FREE ON GOOGLE PLAY' },
};

const browser = await chromium.launch({ executablePath: 'D:/Tools/ms-playwright/chromium-1248/chrome-win64/chrome.exe' });
const page = await browser.newPage({ viewport: { width: 1640, height: 624 } });
for (const [key, t] of Object.entries(TEXT)) {
  await page.setContent(`<html lang="${key}"><head><style>
    @font-face{font-family:Game;src:url(${FONT});}
    body{margin:0;width:1640px;height:624px;overflow:hidden;position:relative;font-family:Game;
      background:url(${ART}) center 38%/1640px auto no-repeat #0b1430;}
    .shade{position:absolute;inset:0;background:radial-gradient(ellipse 34% 60% at 50% 30%,rgba(8,14,40,.72),rgba(8,14,40,0) 100%);}
    .box{position:absolute;left:0;right:0;top:34px;display:flex;flex-direction:column;align-items:center;}
    .name{display:flex;gap:26px;font-size:118px;line-height:1;color:#FFD23F;
      -webkit-text-stroke:14px #10213f;paint-order:stroke fill;text-shadow:0 9px 0 #10213f;}
    .name span+span{color:#fff;}
    .tag{margin-top:14px;font-size:40px;color:#fff;-webkit-text-stroke:8px #10213f;paint-order:stroke fill;letter-spacing:1px;}
    .i{position:relative;display:inline-block;}
    .i i{position:absolute;left:50%;top:-.07em;width:.2em;height:.2em;transform:translateX(-50%);border-radius:50%;
      background:currentColor;box-shadow:0 0 0 .06em #10213f;}
    .name .i i{top:.03em;}
    .cta .i i{box-shadow:none;}
    .cta{margin-top:16px;padding:12px 30px 6px;border-radius:40px;background:#FFD23F;color:#10213f;font-size:32px;
      border:5px solid #10213f;box-shadow:0 6px 0 #10213f;}
  </style></head><body><div class="shade"></div><div class="box">
    <div class="name"><span>${dotI(t.name[0])}</span><span>${dotI(t.name[1])}</span></div>
    <div class="tag">${dotI(t.tag)}</div><div class="cta">${dotI(t.cta)}</div>
  </div></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, `fb-cover-${key}.png`) });
}
await browser.close();
console.log('ok ->', OUT);
