# Kafa Topu 2 — canlı inceleme (27 Kas 2026)

Kaynak: Kafa Topu 2 v1.649.05, gerçek telefonda (POCO X7 Pro) seviye 43 bir hesapla
gezildi; bir lig maçı oynandı, bir ödüllü reklam izlendi. Satın alma yapılmadı.
Ekran görüntüleri yalnız yerelde: `D:\Temp\hb2\` (depoya konmaz, başka oyunun görseli).
Belgelerden çıkarılmış genel analiz: [KAFA-TOPU-2-ANALIZ.md](KAFA-TOPU-2-ANALIZ.md).

Teknik not: ana aktivite `org.cocos2dx.cpp.AppActivity` → oyun Cocos2d-x ile yazılmış.

---

## 1. Açılış sırası

1. **Splash:** sezona göre değişen tema ("KAFA TOPU 2 – DOOM"), "Oyun başlatılıyor… Yükleniyor %87", sağ altta sürüm.
2. **İlk popup = Sezon Bileti satışı** (X yok, tek düğme "Hemen Oyna"):
   - Sezon Bileti: "5000X değerinde" rozeti, +1 ekstra puan, %1100 taraftar takviyesi, **maç sonu ödüllü reklamları kaldırır**.
   - Süper Sezon Bileti: üstüne altın aksesuar seti, 1000 elmas, +3 puan, %3575 taraftar, anında %50 sezon ilerlemesi.
3. **Sezon yolu ekranı:** üst sıra ücretsiz, alt sıra ücretli (kilitli) ödüller. Adım tamamlanınca "Tebrikler! Adım Tamamlandı" ve yine "Etkinleştir" teklifi.
4. Lobi.

**Ders:** oyuncu daha lobiye girmeden bir satış ekranı ve bir ilerleme ekranı görüyor. Biz en fazla günde bir kez, kapatılabilir bir teklif göstermeliyiz.

## 2. Lobi

| Bölge | İçerik |
|---|---|
| Üst bar | seviye yıldızı + DP çubuğu (955/5200), altın [+], elmas [+], taraftar sayısı (+%850 takviye), spiker (mikrofon), gelen kutusu (hediye), başarımlar (rozet 4), ayarlar |
| Sol kolon | Reklamları Kaldır, Kulüp Kartı, Market, sezonluk fırsat paketi ("Ücretsiz" rozeti) |
| Sol alt | 5 kartlık **galibiyet serisi** (5. kart "2x", günlük yenilenir) + dev yeşil **OYNA** (düdük ikonu) |
| Orta | seçili karakter kürsüde, isim plakası |
| Sağ orta | büyük dönen mod kartı (ARENA ↔ KIYAMET ARENASI), altında Etkinlik ve Sezon Bileti kartları |
| Sağ kolon | Günlük Ödüller, İzle & Kazan, Duyurular, Sosyal |
| Alt bar (9) | Karakterler, Süper Güçler, Günlük Görevler, Mini Oyunlar, Antrenörler, Takım, Koleksiyon, Kariyer, Menajer |

- Neredeyse her düğmede kırmızı "!" ya da sayı rozeti var.
- Her alt sistemin ilk girişinde balonlu öğretici çıkıyor.
- Geri tuşu açık pencereyi kapatıyor; lobide basılırsa "Oyundan çıkmak istiyor musun?" soruyor.

## 3. Para birimleri ve ilerleme

- **Altın:** paketler, yükseltmeler.
- **Elmas:** premium para.
- **Yeşil banknot:** 3. para birimi; Menajer sözleşmesi ve maç bileti için.
- **Maç bileti:** her lig maçı 1 bilet.
- **Enerji ⚡:** karakter başına 500/500.
- **DP (Deneyim Puanı):** maç, süper güç yükseltme ve başarımlarla gelir; seviye atlayınca elmas + altın.
- **Taraftar:** sıralama değeri. Maç kazanınca artar, kaybedince düşer; takviye yüzdeleri bunu çarpar.
- **Puan (P):** lig puanı. Galibiyette artı, mağlubiyette eksi.
- **Toplam Güç:** karakter ve aksesuarların toplamı. Kariyer ödül yolu bu güce bağlı (30/40/45/50… güç → elmas, taraftar %).

## 4. Sistemler

| Sistem | Ne yapıyor |
|---|---|
| **Karakterler** | Seviye, enerji, kart sayısı (22/12 → Yükselt). Güç = Hız / Zıplama / Şut / Boyut çubukları. Aksesuar sekmeleri: kafa, ayakkabı, şapka, gözlük, yüz, emoji. Nadirlik: Nadir / Efsanevi… Süreli kiralık kartlar ("1 gün"). |
| **Süper Güçler** | 3+3 seçili güç; her birinin seviyesi, yıldızı ve **kopya sayısı (xN)** var. **Sarf malzemesi:** maçta harcanır, bitince maç öncesi "Süper Güç Kalmadı — 30 elmas / Devam" uyarısı çıkar. Örnekler: kale duvarı, dondurma, bomba, ateşli top, buz top, kaleyi küçültme. Videoyla "Ücretsiz Süper Güç". |
| **Günlük Görevler** | Giriş yap 750 altın, ücretsiz paket aç, kazı kazan, video izle (5'er elmas)… Tümü bitince büyük ödül "Süper Karma Paket" (1/10). |
| **Mini Oyunlar** | Kazı Kazan, Şans Çarkı, Maçın Oyuncusu Ol (kart tahmini), Penaltı. |
| **Antrenörler (8)** | Seçili antrenör saatte +250 altın biriktirir (4 saatte dolar, "Topla"), ayrıca taraftar takviyesi verir. Çaylak / Acemi / Yıldız / Profesyonel. |
| **Takım (klan)** | Katıl ya da kur (100 elmas); takımca taraftar toplayıp sıralamada yükselme. |
| **Koleksiyon** | Süreli setler; karakterleri toplayıp yükselt → %500 taraftar takviyesi. |
| **Kariyer** | Toplam Güç eşiklerine bağlı ödül yolu + sıralama. |
| **Menajer** | Yeşil banknotla sözleşme → +%5000 taraftar takviyesi; süre bitince yenileme. |
| **Günlük Ödüller** | 14 günlük giriş takvimi; 7. ve 14. gün büyük ödül. |
| **İzle & Kazan** | Video Sandığı (0/8 video → sandık), ücretsiz paket (video, günlük stok), ücretsiz kazı kazan (video). |
| **Etkinlik** | Ör. "Şampiyonun Dönüşü" (2g14s): maç sayısı kilometre taşları 1 / 4 / 7 … 15 maç → elmas, paketler. Aynı anda birden fazla etkinlik. |
| **Arena / Kıyamet Arenası** | Sezonluk mod. Zorluk seçimi (Amatör +5 / Yarı Pro +10 / Pro +15 jeton). Görevli maç, ör. "60 sn'de en az 4 gol at ve kazan". Sınırlı bilet (4). Jeton ödül yolu, büyük ödül 60 jeton. |
| **Başarımlar** | 45/56; kademeli (2/10/25/50) → elmas + DP. |
| **Gelen Kutusu** | Etkinlik ve sezon ödülleri buraya düşer. |
| **Spiker** | Türkçe spiker paketi; isteğe bağlı 36 MB indirme (ünlü spikerin sesi). |
| **Sosyal** | Arkadaşlar, ekle, davet et; Facebook ile bağlan +10 elmas. |
| **Ayarlar** | Promosyon kodu, Tuşları Ayarla, Oyun Servisleri, Dil, Sesler, Hesabım, Anlaşmalar, Bildirimler, Destek. |

## 5. Para kazanma (TR fiyatları)

| Ürün | Fiyat | İçerik |
|---|---|---|
| Reklam kaldırma | ₺199,99 | Yalnız **zorunlu** reklamları kaldırır; ödüllü reklamlar kalır. |
| Kulüp Kartı | ₺299,99 / 30 gün | Hemen 500 elmas + 200.000 altın; maç sonu ödüllü reklamda 3x; +%100 altın ve DP; ödüllü reklamları kaldırır; sınırsız enerji; VIP destek. |
| Sezonluk fırsat paketi | ₺399,99 | "%90 indirim" rozeti, geri sayım: 900 elmas + karakter kartı + epik paket + 150.000 altın. |
| Sezon Bileti / Süper Sezon Bileti | — | Bkz. §1. |

- **Market:** kart paketleri (Sıradan 15.000 altın; Nadir 25, Efsanevi 50, Epik 400 elmas). Her paketin "Kalan: N" günlük stoğu var. Sekmeler: paket, karakter, kart, 2X, elmas.
- **Dikkat çekme yöntemleri:** geri sayımlar, "%90 indirim", "5000X değerinde" rozetleri ve kırmızı "!" rozetleri her yerde.

## 6. Bir lig maçının akışı (adım adım)

1. **OYNA → maç öncesi ekranı.**
   - Solda "Maça Başla (1 bilet)" ve "Etkinlik Karakteri" kartı: sezonda X karakteriyle oynayınca maç sonu 2 kat ödül.
   - Sağda lig tablosu: "Amatör Ligi 3", kalan 7g 11s, ilk 7 sıra + benim sıram. Sıra ödülleri: 1.: 60 elmas, 2.: 40, 3.: 20 elmas, 4–7.: 4.000→1.750 altın, 19.: 350 altın.
   - Ayrıca sezon görevleri (0/5) ve TOP 1000 düğmesi.
2. **Eksik süper güç uyarısı** (varsa): 30 elmasla tamamla ya da Devam.
3. **"Rakip Bulunuyor":** tahmini süre 27 sn. Rakip kartı seviye aralığıyla (38–48) slot makinesi gibi döner. Ortada sponsor logosu.
4. **"Maç Yükleniyor":** iki oyuncu, seviye, bayrak ve **son 5 maç form noktaları**.
5. **Maç: 60 saniye.**
   - Başta 3-2-1 sayımı; kendi oyuncunun üstünde yeşil ok.
   - Skorbord: isim, bayrak, avatar, skor, süre.
   - Sahada sponsor panoları.
   - Kontroller: sol ◀ ▶; sağ 3 düğme (şut, yükselen şut, aşağı/kayma). Sağ üstte süper güç düğmeleri, sol üstte ayarlar ve emoji sohbeti.
   - Gol olunca dev "Goool!", bitişte "Maç Bitti!" yazısı ve spiker karakter.
6. **Zorunlu geçiş reklamı:** tam ekran mağaza uygulaması reklamı, sonuç ekranından ÖNCE.
7. **Sonuç ekranı** ("Kaybettin 2-3"):
   - Satırlar: altın, taraftar (−100, takviye simgeli), puan (−2), DP (+20 **[▶2x]**), elmas.
   - Kayıpta büyük mavi düğme: **"▶ Taraftarı Geri Kazan +100"** (ödüllü reklam, kaybı siler). Kazançta bu düğme "2x" oluyor.
   - Solda görev ilerlemeleri: Maç Yap 0/3, Taraftar Kazan 950/2500, Puan Kazan 3/10; her birinin paket ödülü var.
   - Altta: Ev | Rövanş | OYNA.
8. **Ödüllü reklam:** oynanabilir reklam (~25 sn) → "Thank you!" → sonuç ekranına dönüş; taraftar kaybı "-" oldu.
9. **Lobiye dönüş:** "Oyunu Değerlendir" popup'ı (5 yıldız). Mağaza puanı isteme anı burası.

## 7. Kafa Tenisi için çıkarımlar

**Hemen alınacaklar (oynanışı bozmadan bağımlılık yaratanlar):**
- **Maç sonu ekranı** Kafa Topu 2 düzeninde olacak:
  - Ödül satırları + "▶2x" (galibiyette) ve "▶ Kaybı Geri Al" (mağlubiyette) ödüllü reklamı.
  - Altta Ev | Rövanş | OYNA; solda görev ilerlemesi.
- **Eşleşme sahnesi:** rakip kartı dönen slot, tahmini süre, form noktaları, 3-2-1 sayımı ve "sensin" oku.
- **Günlük döngü:**
  - 5'li galibiyet serisi (son kart 2x).
  - Günlük görevler + büyük ödül.
  - 14 günlük giriş takvimi.
  - İzle & Kazan video sandığı.
- **Lig:** haftalık lig tablosu ve sıra ödülleri. Puan galibiyette +, mağlubiyette −. Kupa/taraftar ayrı.
- **Süper güçler:** sarf malzemesi + seviye. Tenise uyarlanacak: dondurma, büyük raket/kafa, ateşli top, file duvarı, rakibi küçültme.
- **Mod çeşitliliği:** görevli mod ("60 sn'de 4 sayı al") ve jetonlu ödül yolu, sezonluk.

**Reklam yerleşimi:**
- **Ödüllü reklamlar:** 2x / kaybı geri al / ücretsiz paket / video sandığı.
- **Geçiş reklamı:** yalnızca maç sonu, sonuç ekranından önce. Kafa Topu 2 her maçta gösteriyor; biz ilk 3 maç hiç göstermeyip sonra 2 maçta bir göstermeliyiz (elde tutma için).
- **Ürünler:** "Reklamları Kaldır" ayrı ürün, aylık "Kulüp Kartı" abonelik benzeri ürün.

**Almayacaklarımız / yumuşatacaklarımız:**
- Açılışta kapatılamayan satış popup'ı (Play politikası ve kullanıcı deneyimi riski).
- 3 ayrı para birimi + bilet + enerji: bize altın + elmas (+ belki bilet) yeter.
- Abartılı "5000X değerinde", "%90 indirim" rozetleri.

**Teknik:**
- Maç 60 sn ve çok kısa; bizde maç süresi 2 dk. Tenis için 90 sn ya da "7 sayıya ilk ulaşan" düşünülmeli.
- Spiker sesi ayrı indirilebilir paket: 20 dilde AI seslendirme bizim için de mümkün.
