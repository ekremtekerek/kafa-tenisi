# Görsel dil — Kafa Topu 2 çözümlemesi ve Kafa Tenisi kuralları

Kaynak: tam çözünürlüklü ekran görüntüleri (2712×1220), 27 Kas 2026. Amaç kopya değil:
aynı **kalite çıtası ve teknik**, bize özgü karakterler, ikonlar ve renkler.

## 1. Genel his: "2D ama 3D gibi"
- Her öğe **boyalı 3D render** gibi: yumuşak degrade gölge, üst-solda parlak vurgu (specular),
  alt-sağda koyu kenar, **kalın koyu kontur** (yaklaşık 1/40 boy, saf siyah değil, koyu kahve/lacivert).
- Arka plan **bulanık stadyum** (alan derinliği, hafif karartma). Arayüz keskin ve doygun olduğu için
  arka plandan ayrılıyor. Kural: arka plan bulanık ve koyu, ön plan keskin ve parlak.
- Işık hep **üstten**: düğmenin üst kenarı açık, alt kenarı koyu; altında yumuşak gölge.

## 2. Renk sistemi
| Rol | Renk | Kullanım |
|---|---|---|
| Panel/düğme gövdesi | koyu antrasit `#2A2D35` → `#1E2026` | alt bar, yan düğmeler, para hapları |
| Kontur | `#0E0F12` | her şeyin dış çizgisi |
| Ana eylem (CTA) | limon yeşili `#7BE21C` → alt `#4CA80E` | OYNA, Topla, Etkinleştir |
| İkincil eylem | turuncu-sarı `#FFC21A` → `#F08A00` | Seç, Devam, Evet |
| Ödüllü reklam | parlak mavi `#1FA2FF` + ▶ | Geri Kazan, 2x, İzle |
| Uyarı rozeti | kırmızı konuşma balonu `#E8283C` + beyaz "!" | yeni içerik |
| Sayı rozeti | yeşil konuşma balonu + beyaz sayı | toplanacak ödül |
| Kapat | kırmızı yuvarlak + beyaz X | her pencere |
| Altın / Elmas / Seviye | sarı / camgöbeği / mor yıldız | sayılar da kendi renginde yazılır |
| Nadirlik | Sıradan gri, Nadir turuncu, Efsanevi mor, Epik kırmızı… | kart alt şeridi |

## 3. Yazı
- Kalın, yuvarlak, BÜYÜK HARF ağırlıklı display font; **beyaz dolgu + koyu dış kontur + hafif alt gölge**.
- Başlıklar sarı-turuncu degrade dolgu ve kalın kontur ("Oyunu Değerlendir", "Menajer").
- Sayılar her zaman konturlu, para birimine göre renkli.

## 4. Bileşenler
- **Yan ve alt bar düğmeleri:** koyu antrasit yuvarlak dikdörtgen, ince açık üst kenar.
  **3D ikon düğmenin üstünden taşar** (ikonun yarısı çerçeve dışında), altında beyaz büyük harf etiket.
- **Para hapı:** koyu hap; **ikon sol kenardan taşar** (büyük); sayı renkli; sağda yeşil kare "+" düğme.
- **Seviye:** mor yıldız içinde seviye sayısı + mor dolum çubuğu.
- **CTA (OYNA):** büyük limon yeşili blok, kalın koyu kontur, alt kenarı koyu (3D basamak).
  Solda taşan 3D ikon (düdük), dev beyaz konturlu yazı.
- **Rozetler:** konuşma balonu biçimi (alt-solda kuyruk), düğmenin sağ üst köşesine biner.
- **Pencereler:** mavi-mor degrade başlık şeridi, açık gri iç gövde, kırmızı yuvarlak X. Arkası bulanık ve karartılmış.
- **Kartlar** (karakter/paket): koyu cam kart, sol üst parlama; altta nadirlik şeridi; sağ üstte durum (0/5, "Hazır", yeşil ↑ yükseltme oku).
- **İstatistik satırı:** kırmızı kare 3D ikon + yeşil dolum çubuğu + mavi "+7" bonus kısmı + sağda değer.
- **Öğretici:** krem konuşma balonu + beyaz eldivenli el işaretçisi; ekranın geri kalanı karartılır.

## 5. Karakter
- **Karikatür chibi:** kafa toplam boyun ~%70'i. Altında yaka ve **tek kocaman krampon**, gövde yok.
- **3/4 profil, sağa (rakibe) bakar;** gözler de sağa.
- Gerçekçi yüz hatları abartılmış (burun, kaş, çene); 3 ton cel gölge + yumuşak degrade, kalın koyu kontur.
- Lobide kürsü üstünde büyük; listede yalnız kafa portresi.
- Kafa ve ayakkabı aynı ışık ve aynı konturla, **tek parça** gibi çizilir.

## 6. Kafa Tenisi'ne uygulama
- `game/ui/` bileşenleri bu kurallara göre yeniden: `slateButton`, `ctaButton`, `currencyPill`,
  `badge`, `windowFrame`, `rarityCard`, `statRow`, `tutorialBubble`.
- İkonlar: fal.ai ile **tek tip "3D cartoon game icon" setinde** üretilir (aynı ışık, aynı kontur,
  şeffaf zemin), prompt şablonu `docs/SANAT-PROMPTLARI.md`'de.
- Lobi zemini: mevcut stadyum resminin bulanık + karartılmış kopyası (çalışma anında değil, hazır görsel).
- Renk ve kontur sabitleri tek dosyada: `game/ui/theme.ts`.

## 7. Yol haritası (sırayla)
| # | İş | İçerik |
|---|---|---|
| 1 | **Arayüz kiti + lobi** | yukarıdaki bileşenler, 3D ikon seti, bulanık zemin, lobi Kafa Topu 2 düzeninde |
| 2 | **Karakter hattı** | stile uygun karikatür chibi; 8 başlangıç karakteri; kart/seviye/nadirlik; Hız-Zıplama-Vuruş-Boyut |
| 3 | **Maç çevresi** | eşleşme sahnesi (slot, form noktaları), 3-2-1, "Sayı!" animasyonu, maç sonu ekranı (2x / kaybı geri al) |
| 4 | **Sunucu internete** | VPS + wss, yeniden bağlanma, eşleştirme, bot yedeği, sonuç doğrulama |
| 5 | **Ekonomi** | altın + elmas, kart paketleri, market, karakter yükseltme |
| 6 | **Günlük döngü** | galibiyet serisi (5. kart 2x), günlük görevler, 14 gün takvimi, İzle & Kazan, antrenör birikimi |
| 7 | **Lig + sezon** | haftalık lig tablosu ve ödüller, sezon bileti (ücretsiz/ücretli yol), başarımlar, kariyer |
| 8 | **Süper güçler** | tenise uygun 8 güç, sarf + seviye, maç içi düğmeler |
| 9 | **Ses** | vuruş, file, seyirci, arayüz, müzik, titreşim; spiker (20 dil, isteğe bağlı paket) |
| 10 | **Sosyal + içerik** | arkadaş, takım, etkinlikler, mini oyunlar (çark, kazı kazan), koleksiyon, arena modu |
| 11 | **Reklam + satın alma** | AdMob (ödüllü + maç sonu geçiş), reklam kaldır, Kulüp Kartı, paketler |
| 12 | **Yayın** | release imza, mağaza metinleri 20 dil, gizlilik, iOS |

Alınmayacaklar: açılışta kapatılamayan satış ekranı, üçüncü para birimi ve enerji,
abartılı "%90 / 5000X" rozetleri.
