# Kafa Tenisi — oynanabilir reklam

`playable.src.html` tek kaynak; `node tools/playable.mjs` görselleri (Deniz ve Kofi, idle + kick, arena) ve oyun fontunu dosyanın içine gömüp `ads/dist/` altına iki çıktı üretir:

| ağ | dosya | CTA |
|---|---|---|
| Google Ads (HTML5) | `dist/google/kafa-tenisi-playable.zip` | `ExitApi.exit()` |
| AppLovin, Unity, ironSource, Mintegral | `dist/mraid/kafa-tenisi-playable.html` | `mraid.open()` |

Aynı dosya ikisine verilemez: Google `exitapi.js`'i `<head>` içinde birebir `<script>` olarak ister, MRAID ağlarında ise dış istek reklamı bozar.

- Dil çalışma anında cihazdan seçilir (20 dil, oyun adı ve "zafer" oyunun kendi çevirilerinden); `?lang=xx` ile zorlanır.
- Kontrol: dokun = zıpla (basılı tut = yüksek), parmağı sürükle = koş; şut otomatik. Dokunulmazsa sol oyuncu kendi oynar.
- 3 sayı ya da 40 sn → bitiş kartı. Fizik sayıları `client/assets/scripts/sim/constants.ts`'ten (saha 960 px, oyundakinden dar).
- Sınırlar: Google 5 MB (bizimki ~420 KB), Mintegral 2 MB (~610 KB).
- Yerelde denemek: `dist/mraid/kafa-tenisi-playable.html`'i tarayıcıda aç.
