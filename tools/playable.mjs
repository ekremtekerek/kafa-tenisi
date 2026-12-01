// Playable ad build: ads/playable.src.html -> ads/dist/
//   node tools/playable.mjs
//
// Inlines the art (two players, idle + kick, the arena) and the game font as
// data URIs, so the ad makes no network request. Two outputs, because the
// same file cannot serve both kinds of network:
//   google/kafa-tenisi-playable.zip  Google Ads (HTML5 / playable): needs
//       exitapi.js as a literal <script> in <head> and the ad.orientation meta.
//   mraid/kafa-tenisi-playable.html  AppLovin, Unity, ironSource, Mintegral:
//       must NOT load exitapi.js (offline iframe; external requests break it).
// The language is picked at run time from the device (one Google ad group
// serves every language); ?lang=xx forces one for testing.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ADS = path.join(ROOT, 'ads');
const ART_DIR = path.join(ADS, 'art');
const DIST = path.join(ADS, 'dist');
const RES = path.join(ROOT, 'client/assets/resources');
const FFMPEG = process.env.FFMPEG ?? 'D:/Tools/ffmpeg/ffmpeg.exe';

// Left = the player (Deniz), right = the bot (Kofi): the two faces of the store art.
const CHARS = { a: 'deniz', b: 'kofi' };

mkdirSync(ART_DIR, { recursive: true });
function shrink(src, dst, args) {
  if (existsSync(dst) && statSync(dst).mtimeMs > statSync(src).mtimeMs) return;
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', src, ...args, dst]);
}
const art = { meta: {} };
for (const [k, id] of Object.entries(CHARS)) {
  for (const pose of ['idle', 'kick']) {
    const out = path.join(ART_DIR, `${id}-${pose}.png`);
    shrink(path.join(RES, `chars/${id}/${pose}.png`), out, ['-vf', 'scale=256:256']);
    art[k + pose[0].toUpperCase() + pose.slice(1)] = `data:image/png;base64,${readFileSync(out).toString('base64')}`;
  }
  const m = JSON.parse(readFileSync(path.join(RES, `chars/${id}/meta.json`), 'utf8'));
  art.meta[k] = { dx: m.kickDx ?? 0, dy: m.kickDy ?? 0 };
}
const arena = path.join(ART_DIR, 'arena.jpg');
shrink(path.join(RES, 'bg/arena.jpg'), arena, ['-vf', 'scale=1280:-2', '-q:v', '6']);
art.arena = `data:image/jpeg;base64,${readFileSync(arena).toString('base64')}`;
const FONT = `data:font/ttf;base64,${readFileSync(path.join(RES, 'fonts/LuckiestGuy.ttf')).toString('base64')}`;

// Game name and "victory" come from the game's own translations; the short ad
// lines below are ours.
const AD = {
  en: ['DRAG TO MOVE', 'TAP TO JUMP', 'PLAY FREE', 'GET', 'SO CLOSE!'],
  tr: ['SÜRÜKLE VE KOŞ', 'DOKUN VE ZIPLA', 'ÜCRETSİZ OYNA', 'İNDİR', 'ÇOK YAKLAŞTIN!'],
  es: ['ARRASTRA PARA MOVERTE', 'TOCA PARA SALTAR', 'JUGAR GRATIS', 'INSTALAR', '¡CASI!'],
  pt: ['ARRASTE PARA MOVER', 'TOQUE PARA PULAR', 'JOGAR GRÁTIS', 'INSTALAR', 'QUASE!'],
  de: ['ZIEHEN ZUM LAUFEN', 'TIPPEN ZUM SPRINGEN', 'GRATIS SPIELEN', 'LADEN', 'KNAPP!'],
  fr: ['GLISSE POUR BOUGER', 'TOUCHE POUR SAUTER', 'JOUER GRATUIT', 'INSTALLER', 'PRESQUE !'],
  it: ['TRASCINA PER MUOVERTI', 'TOCCA PER SALTARE', 'GIOCA GRATIS', 'INSTALLA', 'QUASI!'],
  ru: ['ВЕДИ ПАЛЬЦЕМ — БЕГИ', 'КОСНИСЬ — ПРЫГНИ', 'ИГРАТЬ БЕСПЛАТНО', 'СКАЧАТЬ', 'ПОЧТИ!'],
  uk: ['ВЕДИ ПАЛЬЦЕМ — БІЖИ', 'ТОРКНИСЬ — СТРИБАЙ', 'ГРАТИ БЕЗКОШТОВНО', 'ЗАВАНТАЖИТИ', 'МАЙЖЕ!'],
  pl: ['PRZESUŃ, BY BIEC', 'DOTKNIJ, BY SKOCZYĆ', 'GRAJ ZA DARMO', 'POBIERZ', 'BLISKO!'],
  nl: ['SLEEP OM TE LOPEN', 'TIK OM TE SPRINGEN', 'GRATIS SPELEN', 'INSTALLEREN', 'BIJNA!'],
  id: ['GESER UNTUK BERGERAK', 'KETUK UNTUK LOMPAT', 'MAIN GRATIS', 'PASANG', 'HAMPIR!'],
  vi: ['KÉO ĐỂ DI CHUYỂN', 'CHẠM ĐỂ NHẢY', 'CHƠI MIỄN PHÍ', 'CÀI ĐẶT', 'SUÝT NỮA!'],
  ar: ['اسحب للتحرك', 'المس للقفز', 'العب مجانًا', 'تثبيت', 'اقتربت!'],
  hi: ['चलने के लिए खींचें', 'कूदने के लिए टैप करें', 'मुफ़्त खेलें', 'इंस्टॉल', 'बस ज़रा सा!'],
  ja: ['ドラッグで移動', 'タップでジャンプ', '無料でプレイ', '入手', 'おしい！'],
  ko: ['드래그로 이동', '탭으로 점프', '무료로 플레이', '설치', '아깝다!'],
  th: ['ลากเพื่อเคลื่อนที่', 'แตะเพื่อกระโดด', 'เล่นฟรี', 'ติดตั้ง', 'เกือบแล้ว!'],
  'zh-Hans': ['拖动移动', '点击跳跃', '免费畅玩', '获取', '差一点！'],
  'zh-Hant': ['拖曳移動', '點擊跳躍', '免費暢玩', '取得', '差一點！'],
};
const TAG = '1V1 · 2V2 · ONLINE';
const STR = {};
for (const [lang, [drag, tap, cta, get, close]] of Object.entries(AD)) {
  const j = JSON.parse(readFileSync(path.join(RES, `i18n/${lang}.json`), 'utf8'));
  STR[lang] = { title: j['app.title'].toLocaleUpperCase(lang), win: j['result.win'], drag, tap, cta, get, close, tag: TAG };
}

const src = readFileSync(path.join(ADS, 'playable.src.html'), 'utf8');
for (const mark of ['__ART__', '__STR__', '__FONT__', '<meta charset="utf-8">']) {
  if (!src.includes(mark)) throw new Error(`playable.src.html: ${mark} missing`);
}
const html = src.replace('__ART__', JSON.stringify(art)).replace('__STR__', JSON.stringify(STR)).replace('__FONT__', FONT);

// Google: landscape and portrait both work (the layout adapts).
const EXIT =
  '<meta name="ad.orientation" content="portrait,landscape">\n' +
  '<script type="text/javascript" src="https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js"></script>';

rmSync(DIST, { recursive: true, force: true });
mkdirSync(path.join(DIST, 'google'), { recursive: true });
mkdirSync(path.join(DIST, 'mraid'), { recursive: true });
writeFileSync(path.join(DIST, 'mraid/kafa-tenisi-playable.html'), html);
const gdir = path.join(DIST, 'google/pkg');
mkdirSync(gdir);
writeFileSync(path.join(gdir, 'index.html'), html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n${EXIT}`));
const zip = path.join(DIST, 'google/kafa-tenisi-playable.zip');
execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${path.join(gdir, 'index.html')}' -DestinationPath '${zip}' -Force`]);
rmSync(gdir, { recursive: true });

const kb = (f) => (statSync(f).size / 1024).toFixed(0);
console.log(`google: ${zip} (${kb(zip)} KB, limit 5120)`);
console.log(`mraid : ${path.join(DIST, 'mraid/kafa-tenisi-playable.html')} (${kb(path.join(DIST, 'mraid/kafa-tenisi-playable.html'))} KB, Mintegral limit 2048)`);
