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

/**
 * iOS App Tracking Transparency prompt text (NSUserTrackingUsageDescription).
 * Plain and honest: what the permission is used for, and that saying no is fine.
 */
const ATT = {
  en: 'Allowing this lets us show you ads that fit your interests. The game is free either way.',
  tr: 'İzin verirsen sana ilgi alanlarına uygun reklamlar gösterebiliriz. Oyun her iki durumda da ücretsiz.',
  es: 'Si lo permites, podremos mostrarte anuncios acordes a tus intereses. El juego es gratis en ambos casos.',
  pt: 'Se você permitir, poderemos mostrar anúncios de acordo com seus interesses. O jogo é grátis de qualquer forma.',
  de: 'Wenn du zustimmst, zeigen wir dir Werbung, die zu deinen Interessen passt. Das Spiel bleibt so oder so kostenlos.',
  fr: 'Si tu l’autorises, nous pourrons te montrer des publicités adaptées à tes centres d’intérêt. Le jeu reste gratuit dans tous les cas.',
  it: 'Se lo consenti, potremo mostrarti annunci in linea con i tuoi interessi. Il gioco è gratuito in ogni caso.',
  ru: 'Если вы разрешите, мы сможем показывать рекламу по вашим интересам. Игра бесплатна в любом случае.',
  uk: 'Якщо ви дозволите, ми зможемо показувати рекламу за вашими інтересами. Гра безкоштовна в будь-якому разі.',
  pl: 'Jeśli się zgodzisz, pokażemy ci reklamy dopasowane do twoich zainteresowań. Gra jest darmowa w każdym przypadku.',
  nl: 'Als je dit toestaat, tonen we advertenties die bij je interesses passen. Het spel is hoe dan ook gratis.',
  id: 'Jika diizinkan, kami bisa menampilkan iklan sesuai minatmu. Game ini tetap gratis.',
  vi: 'Nếu bạn cho phép, chúng tôi có thể hiển thị quảng cáo phù hợp với sở thích của bạn. Trò chơi vẫn miễn phí dù bạn chọn gì.',
  ar: 'إذا سمحت بذلك، يمكننا عرض إعلانات تناسب اهتماماتك. اللعبة مجانية في كل الأحوال.',
  hi: 'अनुमति देने पर हम आपकी रुचि के अनुसार विज्ञापन दिखा सकते हैं। गेम दोनों ही स्थितियों में मुफ़्त है।',
  ja: '許可すると、あなたの興味に合った広告を表示できます。どちらを選んでもゲームは無料です。',
  ko: '허용하면 관심사에 맞는 광고를 보여 드릴 수 있습니다. 어느 쪽이든 게임은 무료입니다.',
  th: 'หากคุณอนุญาต เราจะแสดงโฆษณาที่ตรงกับความสนใจของคุณได้ เกมนี้เล่นฟรีไม่ว่าคุณจะเลือกอะไร',
  'zh-Hans': '允许后，我们可以向你展示符合你兴趣的广告。无论是否允许，游戏都是免费的。',
  'zh-Hant': '允許後，我們可以向你顯示符合你興趣的廣告。無論是否允許，遊戲都是免費的。',
};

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
      write(
        join(IOS_DIR, `${l}.lproj`, 'InfoPlist.strings'),
        `"CFBundleDisplayName" = "${plistEscape(title)}";\n"CFBundleName" = "${plistEscape(title)}";\n` +
          `"NSUserTrackingUsageDescription" = "${plistEscape(ATT[loc] ?? ATT.en)}";\n`,
      );
      ios++;
    }
  }
} else {
  console.warn('iOS project not generated yet, skipped.');
}
console.log(`app names: ${Object.keys(titles).length} locales -> android ${android} files, ios ${ios} files`);
