# Kafa Tenisi — Sanat Hattı ve Promptlar

Hedef: türün lideriyle aynı kalite çıtası (boyanmış karikatür kafalar, parlak 3D hissi veren ikonlar, ışıklı arena), ama **tamamen bizim** karakterlerimiz ve görünüşümüzle.
Kural: promptlara başka bir oyunun adı, karakteri veya logosu **yazılmaz**; stil sadece aşağıdaki gibi tarif edilir.

## Hangi iş hangi araçla

| İş | En iyi araç | Neden |
|---|---|---|
| Karakter kafaları (ifade setleri) | **Midjourney v7** veya **ChatGPT görsel (gpt-image)** | Boyanmış karikatür kalitesi. gpt-image şeffaf arka plan ve tutarlı tekrar üretimde iyi |
| Karakter tutarlılığı (10+ karakter, hep aynı stil) | **Scenario** veya **Leonardo** (kendi stil modelini eğitme) | 15-20 onaylı görselle model eğitilir, sonra her karakter aynı elden çıkmış gibi görünür |
| İkonlar (altın, elmas, kupa, sandık, top) | **Blender (MCP)** toon/cel shading render | Parlak 3D hissi, her açıdan tutarlı; bir kez kurulan sahneyle 50 ikon aynı ışıkta |
| Arena ve stadyum arka planı | **Blender (MCP)** veya Midjourney | Blender'da katmanlı (tribün / ışık / kort) render; kamera ve ışık sabit kalır |
| Logo rozeti (yazısız) | **Ideogram** veya gpt-image | Yazı her dilde farklı, o yüzden rozet yazısız üretilir; yazıyı oyun fontuyla biz basarız |
| 3D karakter (isteğe bağlı) | **Tripo** → Blender toon render | Aynı karakteri her pozda tutarlı üretmenin en güvenli yolu |
| Ses efektleri | **ElevenLabs Sound Effects** veya hazır ücretsiz paketler (Kenney) | Vuruş, file, seyirci, arayüz tıkları |

**Önerilen karma hat:**
- Kafalar: 2D boyanmış (Midjourney/gpt-image), çünkü türün karakteri bu.
- İkonlar, arena ve kürsü: Blender (MCP).
- Arayüz çerçeveleri ve düğmeler: kodda + 9-slice dokular.
- Bütün çıktılar `tools/art/ingest.mjs` ile temizlenir: arka plan kaldırma, kırpma, boyut, atlas.

## 1. Stil çapası (her prompta EKLE)

```
mobile sports game art, bold cartoon caricature, oversized expressive head on a tiny body,
thick clean dark outline, vibrant saturated colors, soft cel shading with strong rim light,
glossy highlights, high contrast, crisp readable silhouette at small size,
clean vector-painted finish, no text, no watermark, no logo
```

Negatif (destekleyen araçlarda): `photorealistic, 3d render of real person, blurry, noisy, text, letters, watermark, signature, extra limbs, cropped head`

## 2. Karakter kafası — ifade seti (karakter başına 1 kez)

```
character sheet of ONE original tennis player caricature: {KİMLİK},
four head-and-shoulders views in a row, all facing three-quarter right:
1) neutral confident, 2) effort shouting with gritted teeth, 3) celebrating big grin, 4) disappointed frown,
same character, same hairstyle, same colors in all four,
transparent background, centered, even spacing
+ STİL ÇAPASI
```

`{KİMLİK}` örnekleri (gerçek kişi yok, hepsi özgün):
- `"Deniz" — İstanbul'lu genç, kısa koyu kıvırcık saç, kırmızı-beyaz ter bandı, hafif sakal, dostane ama hırslı bakış`
- `"Kofi" — Akra'lı, sarı uçlu kısa dread saçlar, turkuaz ter bandı, geniş gülüş, çok enerjik`
- `"Yuki" — Osaka'lı kız, bordo kısa küt saç, sarı tenis vizörü, kararlı kaşlar`
- `"Bruno" — Rio'lu sörfçü, güneşten açılmış uzun sarı saç, deniz kabuğu kolye, rahat gülümseme`
- `"Anya" — Kiev'li, platin örgülü saç, mor-yeşil ter bandı, sert rakip ifadesi`
- `"Mateo" — Buenos Aires'li yaşlı usta, beyaz bıyık, eski usul kasket, göz kırpan tavır`

## 3. Gövde ve ayakkabı parçaları (takım rengi kodla değişir)

```
game sprite parts for a big-head cartoon tennis player, separate isolated pieces on transparent background:
a short sporty torso with collar in plain white (to be tinted), and one chunky tennis shoe side view facing right,
same outline thickness and shading as the head sheet
+ STİL ÇAPASI
```

## 4. Arena (Blender ya da 2D)

Blender sahnesi (MCP'ye talimat olarak):
- Gece tenis arenası, yan görünüş, ortografik kamera, 3 katman ayrı render:
  1. Gökyüzü + çatı ve projektör kuleleri.
  2. Tribünler + düşük detaylı, renkleri bastırılmış kalabalık.
  3. Kort zemini + reklam panoları (boş, yazısız).
- Toon shader, kalın siyah Freestyle kontur, 2560×1440, PNG, şeffaf katmanlar.

2D alternatif prompt:
```
side view of a night tennis arena for a 2D mobile game background, wide panoramic 21:9,
floodlight towers with volumetric light beams, three tiers of stands with a dim stylized crowd,
empty blue hard court in the foreground with white lines, blank advertising boards,
the center area kept clean for gameplay, depth with slight blur on the stands
+ STİL ÇAPASI
```

## 5. İkon seti

Blender (MCP): her ikon tek obje, aynı 3 nokta ışık, aynı kamera açısı (hafif yukarıdan 3/4), 512×512, şeffaf, toon shader + kontur.
Liste: altın para, elmas, kupa, yıldız (seviye), tenis topu, sandık (kapalı/açık), hediye kutusu, enerji şimşeği, raket, ter bandı, ayakkabı, kalkan (lig), madalya.

2D prompt:
```
game UI icon, {NESNE}, single object centered, chunky glossy 3D-looking cartoon style,
thick dark outline, bright highlights, transparent background, 512x512
+ STİL ÇAPASI
```

## 6. Logo rozeti (yazısız)

```
emblem badge for a cartoon tennis game logo, a tennis ball with motion streaks bursting through
a shield-shaped plate with laurel accents, empty banner ribbon across the middle for text,
bold colors yellow, teal and coral, thick outline, transparent background
+ STİL ÇAPASI
```
Yazıyı (oyunun yerel adı) oyun fontuyla biz basacağız; böylece her dilde aynı logo çalışır.

## 7. Yükleme ekranı key art

```
key art for a mobile cartoon tennis game: two original big-head caricature players facing each other
over a tennis net at a glowing night arena, ball in mid-air between them with sparks,
dramatic floodlights, energetic composition, landscape 16:9, empty space at top center for a logo
+ STİL ÇAPASI
```

## Teslim kuralları (betik bunları denetler)

- PNG, şeffaf arka plan, kafa 1024×1024 (oyunda 256'ya inecek), ikon 512×512.
- Dosya adı: `<karakter>-<parca>-<ifade>.png` (örn. `deniz-head-neutral.png`).
- Klasör: `art-in/` (repo dışında da olabilir); `node tools/art/ingest.mjs art-in` gerisini yapar.
