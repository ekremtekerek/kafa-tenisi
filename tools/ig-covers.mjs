// Instagram Reels covers for the six shorts (D:/Temp/ktvid/shorts): 1080x1920.
// The profile grid shows the middle 1080x1440 (y 240-1680), so text, art and logo
// stay inside it. Built from the game's own art (characters, power icons).
//   node tools/ig-covers.mjs   -> docs/store/img/social/reels/cover-<n>.jpg (+ grid preview)
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'docs/store/img/social/reels');
const RES = path.join(ROOT, 'client/assets/resources');
const { chromium } = createRequire(process.env.KT_PW ?? 'D:/Temp/kt-pw/')('playwright-core');
mkdirSync(OUT, { recursive: true });

const img = (f) => `data:image/${f.endsWith('.jpg') ? 'jpeg' : 'png'};base64,${readFileSync(path.join(RES, f)).toString('base64')}`;
const ch = (who, pose = 'idle') => img(`chars/${who}/${pose}.png`);
const icon = (n) => img(`icons/${n}.png`);
const FONT = `data:font/ttf;base64,${readFileSync(path.join(RES, 'fonts/LuckiestGuy.ttf')).toString('base64')}`;
const LOGO = `data:image/png;base64,${readFileSync(path.join(ROOT, 'docs/store/img/icon-512.png')).toString('base64')}`;
const ART = img('bg/loading.jpg');

/** The game font has no dotted capital I: draw the dot by hand. */
const dotI = (s) => s.replace(/İ/g, '<span class="i">I<i></i></span>');
/** A picture placed on the 1080x1920 canvas. flip = face left (the right-hand player). */
const pic = (src, x, y, w, { flip = false, rot = 0, extra = '' } = {}) =>
  `<img src="${src}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;transform:${flip ? 'scaleX(-1) ' : ''}rotate(${rot}deg);${extra}">`;
const emoji = (e, x, y, size, rot = 0) =>
  `<div class="emo" style="left:${x}px;top:${y}px;font-size:${size}px;transform:rotate(${rot}deg);">${e}</div>`;

const COVERS = [
  { // 1: Kafayla tenis oynadın mı?
    hue: ['#2b5fd9', '#0b1638'], hook: ['KAFAYLA TENİS', 'OYNADIN MI?'],
    art: pic(ch('deniz', 'kick'), 70, 640, 760) + pic(icon('ball'), 640, 560, 300, { rot: -20 })
      + `<div class="streak" style="left:470px;top:760px;transform:rotate(-28deg);"></div>`,
  },
  { // 2: Rakibini dondur
    hue: ['#38c6f0', '#06305c'], hook: ['RAKİBİNİ', 'DONDUR! 🥶'],
    art: pic(ch('deniz'), 0, 820, 560, { extra: 'filter:drop-shadow(0 12px 0 rgba(0,0,0,.35));' })
      + ''
      + pic(ch('kofi', 'head-effort'), 560, 730, 470, { flip: true, extra: 'filter:grayscale(1) brightness(1.25);' })
      + `<div class="ice" style="left:540px;top:700px;"></div>`
      + pic(icon('pw1'), 400, 600, 260),
  },
  { // 3: 2v2
    hue: ['#8a4dff', '#1c0b45'], hook: ['ARKADAŞINI KAP,', '2V2 OYNA! 👯'],
    art: pic(ch('lena'), -10, 760, 400) + pic(ch('deniz'), 150, 930, 430)
      + pic(ch('yuki'), 690, 760, 400, { flip: true }) + pic(ch('kofi'), 500, 930, 430, { flip: true })
      + `<div class="vs">VS</div>`,
  },
  { // 4: Dev kafa
    hue: ['#ff9a2e', '#5a1a00'], hook: ['DEV KAFA', 'AÇILINCA… 😂'],
    art: pic(ch('ravi', 'head'), 40, 600, 900) + pic(ch('mateo'), 730, 1080, 320, { flip: true })
      + pic(icon('pw2'), 760, 640, 260, { rot: 12 }) + emoji('😱', 900, 990, 120, 10),
  },
  { // 5: 7-1
    hue: ['#ffcf3a', '#5a3a00'], hook: ['7-1 BİTİRDİM 😎', 'SEN KAÇ ATARSIN?'],
    art: `<div class="score"><span class="a">7</span><span class="d">-</span><span class="b">1</span></div>`
      + pic(ch('deniz'), 40, 960, 560) + pic(ch('kofi', 'head-effort'), 640, 1060, 380, { flip: true })
      + emoji('😎', 310, 920, 150, -8) + pic(icon('trophy'), 520, 1000, 200, { rot: 8 }),
  },
  { // 6: Emojiyle kışkırt
    hue: ['#ff5fa8', '#4a0630'], hook: ['EMOJİYLE', 'KIŞKIRT 😜'],
    art: pic(ch('mateo'), 20, 900, 560) + pic(ch('kofi', 'head-effort'), 600, 980, 440, { flip: true })
      + `<div class="bubble" style="left:330px;top:700px;">😜</div><div class="bubble" style="left:110px;top:620px;transform:scale(.8);">😂</div>`
      + emoji('💢', 800, 860, 140, 12) + emoji('🔥', 470, 920, 110, -10),
  },
];

const css = `@font-face{font-family:Game;src:url(${FONT});}
  body{margin:0;width:1080px;height:1920px;overflow:hidden;position:relative;font-family:Game,'Segoe UI Emoji',sans-serif;}
  .bg{position:absolute;inset:0;}
  .art-bg{position:absolute;inset:0;background:url(${ART}) center/auto 100% no-repeat;filter:blur(14px) brightness(.5);opacity:.45;}
  .rays{position:absolute;left:50%;top:1000px;width:2600px;height:2600px;transform:translate(-50%,-50%);
    background:repeating-conic-gradient(rgba(255,255,255,.07) 0 8deg,rgba(255,255,255,0) 8deg 20deg);}
  .hook{position:absolute;left:30px;right:30px;top:270px;text-align:center;color:#fff;font-size:118px;line-height:1.08;
    -webkit-text-stroke:18px #10213f;paint-order:stroke fill;text-shadow:0 12px 0 #10213f;}
  .hook .y{color:#FFD23F;}
  .i{position:relative;display:inline-block;}
  .i i{position:absolute;left:50%;top:.03em;width:.2em;height:.2em;transform:translateX(-50%);border-radius:50%;background:currentColor;box-shadow:0 0 0 .06em #10213f;}
  .emo{position:absolute;line-height:1;filter:drop-shadow(0 8px 0 rgba(0,0,0,.35));}
  .brand{position:absolute;left:0;right:0;top:1500px;display:flex;align-items:center;justify-content:center;gap:24px;}
  .brand img{width:150px;height:150px;border-radius:36px;border:6px solid #fff;box-shadow:0 10px 24px rgba(0,0,0,.5);}
  .brand .n{font-size:84px;line-height:.95;color:#FFD23F;-webkit-text-stroke:14px #10213f;paint-order:stroke fill;}
  .brand .n span{color:#fff;}
  .streak{position:absolute;width:300px;height:44px;border-radius:22px;background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,250,170,.9));}
  .ice{position:absolute;width:500px;height:560px;border-radius:60px;background:linear-gradient(160deg,rgba(220,250,255,.75),rgba(120,210,255,.35));
    border:8px solid rgba(255,255,255,.85);box-shadow:inset 0 0 60px rgba(255,255,255,.7),0 0 60px rgba(160,230,255,.8);}
  .vs{position:absolute;left:0;right:0;top:760px;text-align:center;font-size:200px;color:#FFD23F;-webkit-text-stroke:20px #10213f;paint-order:stroke fill;text-shadow:0 14px 0 #10213f;}
  .score{position:absolute;left:0;right:0;top:600px;text-align:center;font-size:330px;line-height:1;-webkit-text-stroke:24px #10213f;paint-order:stroke fill;text-shadow:0 18px 0 #10213f;}
  .score .a{color:#ff5a4e;} .score .d{color:#fff;margin:0 30px;} .score .b{color:#3fd6c5;}
  .bubble{position:absolute;width:230px;height:230px;border-radius:50%;background:#fff;border:10px solid #10213f;font-size:150px;line-height:230px;text-align:center;box-shadow:0 10px 0 rgba(0,0,0,.3);}`;

const page = (c) => `<html lang="tr"><head><meta charset="utf-8"><style>${css}</style></head><body>
  <div class="bg" style="background:radial-gradient(circle at 50% 52%,${c.hue[0]} 0%,${c.hue[1]} 78%);"></div>
  <div class="art-bg"></div><div class="rays"></div>
  ${c.art}
  <div class="hook">${dotI(c.hook[0])}<br><span class="y">${dotI(c.hook[1])}</span></div>
  <div class="brand"><img src="${LOGO}"><div class="n">KAFA<br><span>TEN${'<span class="i">I<i></i></span>'}S${'<span class="i">I<i></i></span>'}</span></div></div>
</body></html>`;

const browser = await chromium.launch({ executablePath: 'D:/Tools/ms-playwright/chromium-1248/chrome-win64/chrome.exe' });
const tab = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
for (let i = 0; i < COVERS.length; i++) {
  await tab.setContent(page(COVERS[i]));
  await tab.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((im) => im.decode())]));
  await tab.screenshot({ path: path.join(OUT, `cover-${i + 1}.jpg`), type: 'jpeg', quality: 92 });
}
await browser.close();
console.log('ok ->', OUT);
