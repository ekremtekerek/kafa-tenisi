// Vertical (1080x1920) short clips for TikTok / YouTube Shorts / Reels from the
// landscape gameplay recordings: blurred fill behind, the game big in the middle,
// a hook line on top, logo + "on Google Play" at the bottom, music + crowd.
//   node shorts.mjs            -> D:/Temp/ktvid/shorts/<n>.mp4
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire('D:/Temp/kt-pw/')('playwright-core');
const FF = 'D:/Tools/ffmpeg/ffmpeg.exe';
const W = 'D:/Temp/ktvid';
const P = 'D:/Projects/kafa-tenisi';
const AUDIO = `${P}/client/assets/resources/audio`;
const OUT = `${W}/shorts`;
mkdirSync(`${OUT}/cards`, { recursive: true });

// [hook, [[file, start s, length s], ...]]
const CLIPS = [
  ['Kafayla tenis<br>oynadın mı? 🎾', [['kt1', 9.5, 12]]],
  ['Rakibini<br>DONDUR 🥶', [['kt1', 16.5, 12]]],
  ['Arkadaşını kap gel,<br>2v2! 👯', [['kt2', 12.5, 15]]],
  ['DEV KAFA<br>açılınca… 😂', [['kt2', 32, 13]]],
  ['7-1 bitirdim 😎<br>Sen kaç atarsın?', [['kt1', 47, 10], ['kt1', 87, 4]]],
  ['Emojiyle<br>kışkırt 😜', [['kt1', 30.5, 6], ['kt2', 54, 7]]],
];

const b64 = (f) => readFileSync(f).toString('base64');
const FONT = `data:font/ttf;base64,${b64(`${P}/client/assets/resources/fonts/LuckiestGuy.ttf`)}`;
const ICON = `data:image/png;base64,${b64(`${P}/docs/store/img/icon-512.png`)}`;
const css = `@font-face{font-family:Game;src:url(${FONT});}
  body{margin:0;width:1080px;height:1920px;background:transparent;font-family:Game,'Segoe UI Emoji',sans-serif;}
  .s{-webkit-text-stroke:16px #10213f;paint-order:stroke fill;}`;

const browser = await chromium.launch({ executablePath: 'D:/Tools/ms-playwright/chromium-1248/chrome-win64/chrome.exe' });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
const shot = async (html, file) => {
  await page.setContent(`<html><head><meta charset="utf-8"><style>${css}</style></head><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, omitBackground: true, timeout: 120000 });
};
// Bottom: icon + name + "Google Play'de" pill (same for every clip).
await shot(`<div style="position:absolute;left:0;right:0;bottom:150px;display:flex;flex-direction:column;align-items:center;">
  <div style="display:flex;align-items:center;gap:28px;">
    <img src="${ICON}" style="width:170px;height:170px;border-radius:40px;border:7px solid #fff;box-shadow:0 12px 30px rgba(0,0,0,.5);">
    <div class="s" style="font-size:104px;color:#FFD23F;line-height:1;">KAFA<br><span style="color:#fff">TENİSİ</span></div>
  </div>
  <div style="margin-top:34px;padding:20px 56px;border-radius:40px;background:linear-gradient(180deg,#9BE34A,#4FB51F);box-shadow:0 9px 0 #2E7A0E;font-size:60px;color:#10213f;">Google Play'de</div>
</div>`, `${OUT}/cards/bottom.png`);
for (let i = 0; i < CLIPS.length; i++) {
  await shot(`<div class="s" style="position:absolute;left:40px;right:40px;top:170px;text-align:center;font-size:112px;line-height:1.12;color:#fff;">${CLIPS[i][0].toLocaleUpperCase("tr-TR")}</div>`, `${OUT}/cards/top${i + 1}.png`);
}
await browser.close();

for (let i = 0; i < CLIPS.length; i++) {
  const segs = CLIPS[i][1];
  const total = segs.reduce((a, s) => a + s[2], 0);
  const inputs = [];
  const f = [];
  segs.forEach(([file, ss, d], k) => {
    inputs.push('-ss', String(ss), '-t', String(d), '-i', `${W}/raw/${file}.mp4`);
    f.push(`[${k}:v]crop=1920:1080:240:0,fps=30,setpts=PTS-STARTPTS,format=yuv420p[g${k}]`);
  });
  const n = segs.length;
  f.push(`${segs.map((_, k) => `[g${k}]`).join('')}concat=n=${n}:v=1:a=0[game]`);
  f.push('[game]split[a][b]');
  // Behind: the same frames, filling the screen, blurred and darkened.
  f.push('[a]scale=-2:1920,crop=1080:1920,boxblur=28:2,eq=brightness=-0.18:saturation=1.1[bg]');
  // In front: the court, slightly cropped at the sides so it reads big on a phone.
  f.push('[b]crop=1520:1080:200:0,scale=1080:768,pad=1096:784:8:8:white[fg]');
  f.push('[bg][fg]overlay=(W-w)/2:560[v1]');
  const top = n, bottom = n + 1, music = n + 2, crowd = n + 3;
  inputs.push('-loop', '1', '-t', String(total), '-i', `${OUT}/cards/top${i + 1}.png`);
  inputs.push('-loop', '1', '-t', String(total), '-i', `${OUT}/cards/bottom.png`);
  inputs.push('-i', `${AUDIO}/lobby.mp3`, '-i', `${AUDIO}/crowd.mp3`);
  f.push(`[${top}:v]format=rgba,fade=t=in:st=0:d=0.25:alpha=1[t]`);
  f.push('[v1][t]overlay=0:0[v2]');
  f.push(`[v2][${bottom}:v]overlay=0:0,fade=t=out:st=${total - 0.4}:d=0.4[v]`);
  f.push(`[${music}:a]atrim=0:${total},volume=0.8,afade=t=out:st=${total - 1}:d=1[m]`);
  f.push(`[${crowd}:a]aloop=loop=-1:size=2e9,atrim=0:${total},volume=0.45[c]`);
  f.push('[m][c]amix=inputs=2:duration=first:normalize=0[au]');
  execFileSync(FF, ['-v', 'error', '-y', ...inputs, '-filter_complex', f.join(';'), '-map', '[v]', '-map', '[au]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-r', '30', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-t', String(total), `${OUT}/kafa-tenisi-short-${i + 1}.mp4`], { stdio: 'inherit' });
  console.log(`short ${i + 1}: ${total}s`);
}
