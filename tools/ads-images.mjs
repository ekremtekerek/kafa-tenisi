// Google Ads app campaign images: 1.91:1 (1200x628), 1:1 (1200x1200),
// 4:5 (1200x1500), in English and Turkish.
//   node tools/ads-images.mjs   -> docs/store/img/ads/<ratio>-<en|tr>.png
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'docs/store/img/ads');
const { chromium } = createRequire(process.env.KT_PW ?? 'D:/Temp/kt-pw/')('playwright-core');
mkdirSync(OUT, { recursive: true });

const b64 = (f) => readFileSync(path.join(ROOT, f)).toString('base64');
const FONT = `data:font/ttf;base64,${b64('client/assets/resources/fonts/LuckiestGuy.ttf')}`;
const ART = `data:image/jpeg;base64,${b64('client/assets/resources/bg/loading.jpg')}`;
/** The game font has no dotted capital I: draw the dot (Turkish "İ") by hand. */
const dotI = (s) => s.replace(/İ/g, '<span class="i">I<i></i></span>');
const TEXT = {
  en: { name: ['HEAD', 'TENNIS'], tag: 'REAL ONLINE MATCHES', cta: 'PLAY FREE' },
  tr: { name: ['KAFA', 'TENİSİ'], tag: 'GERÇEK RAKİPLERLE ONLİNE', cta: 'ÜCRETSİZ OYNA' },
};
// w, h, title size, art placement (background position/size), text block top.
const SIZES = {
  // Tall frames keep the art wide (both players in view) and sit it at the
  // bottom, with the title on the dark sky above.
  landscape: { w: 1200, h: 628, fs: 104, art: 'center 40%/cover', top: 40 },
  square: { w: 1200, h: 1200, fs: 130, art: 'center bottom/cover', top: 80 },
  portrait: { w: 1200, h: 1500, fs: 140, art: 'center bottom/1560px auto', top: 300, fade: 1500 - Math.round((1560 * 893) / 1600) },
};

const browser = await chromium.launch({ executablePath: 'D:/Tools/ms-playwright/chromium-1248/chrome-win64/chrome.exe' });
for (const [ratio, s] of Object.entries(SIZES)) {
  const page = await browser.newPage({ viewport: { width: s.w, height: s.h } });
  for (const [key, t] of Object.entries(TEXT)) {
    await page.setContent(`<html lang="${key}"><head><style>
      @font-face{font-family:Game;src:url(${FONT});}
      body{margin:0;width:${s.w}px;height:${s.h}px;overflow:hidden;position:relative;font-family:Game;
        background:url(${ART}) ${s.art} no-repeat,#0d1a45;}
      .shade{position:absolute;inset:0;background:linear-gradient(rgba(8,14,40,.75),rgba(8,14,40,0) 45%,rgba(8,14,40,0) 70%,rgba(8,14,40,.7));}
      .box{position:absolute;left:0;right:0;top:${s.top}px;display:flex;flex-direction:column;align-items:center;}
      .name{display:flex;gap:${s.fs * 0.22}px;font-size:${s.fs}px;line-height:1;color:#FFD23F;
        -webkit-text-stroke:${s.fs * 0.12}px #10213f;paint-order:stroke fill;text-shadow:0 ${s.fs * 0.08}px 0 #10213f;}
      .name span+span{color:#fff;}
      .tag{margin-top:14px;font-size:${s.fs * 0.36}px;color:#fff;-webkit-text-stroke:8px #10213f;paint-order:stroke fill;letter-spacing:1px;}
      .cta{position:absolute;left:50%;bottom:${s.h * 0.06}px;transform:translateX(-50%);white-space:nowrap;
        padding:14px 40px 6px;border-radius:50px;background:#FFD23F;color:#10213f;font-size:${s.fs * 0.36}px;
        border:6px solid #10213f;box-shadow:0 7px 0 #10213f;}
      .i{position:relative;display:inline-block;}
      .i i{position:absolute;left:50%;top:-.07em;width:.2em;height:.2em;transform:translateX(-50%);border-radius:50%;
        background:currentColor;box-shadow:0 0 0 .06em #10213f;}
      .name .i i{top:.03em;}
      .cta .i i{box-shadow:none;}
    </style></head><body>${s.fade ? `<div class="fade" style="position:absolute;inset:0;background:linear-gradient(#0d1a45 ${s.fade - 40}px,rgba(13,26,69,0) ${s.fade + 220}px)"></div>` : ""}<div class="shade"></div><div class="box">
      <div class="name"><span>${dotI(t.name[0])}</span><span>${dotI(t.name[1])}</span></div>
      <div class="tag">${dotI(t.tag)}</div></div><div class="cta">${dotI(t.cta)}</div></body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(OUT, `${ratio}-${key}.png`) });
  }
  await page.close();
}
await browser.close();
console.log('ok ->', OUT);
