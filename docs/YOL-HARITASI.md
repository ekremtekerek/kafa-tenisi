# Kafa Tenisi — Analiz ve Yol Haritası

> Çalışma adı: **Kafa Tenisi** (kalıcı ad + paket adı ileride, `com.<ad>.app`).
> Referans: Masomo'nun *Head Ball 2*'si (Kafa Topu 2). Türü ve **mekaniği** örnek alıyoruz; karakter, çizim, ad, ses ve arayüz görünümü **tamamen bizim** olacak (kopya karakter/çizim hem mağaza reddi hem telif riski).

---

## 1. Kafa Topu 2 — ne yapıyor, neden bağımlılık yapıyor

### 1.1 Çekirdek oyun (maç)
| Öğe | Kafa Topu 2 | Neden işe yarıyor |
|---|---|---|
| Format | 1v1, gerçek zamanlı çevrimiçi, ~90 sn | Kısa: "bir maç daha" döngüsü |
| Kontrol | Sol/sağ, zıpla, şut + güç düğmesi | 4 düğme; öğrenmesi 10 sn, ustalığı aylar |
| Fizik | Büyük kafa, küçük gövde, zıplak top, kale direği/üst direk sekmesi | Kaotik anlar = komik goller, paylaşılabilir |
| Kafa vuruşu | Top kafaya değince otomatik | Zamanlama becerisi, düğme yok |
| Süper güç | Maçta dolan bar → karakterin özel gücü (ateşli şut, dondurma, dev kafa, rakibi küçültme…) — 18 güç | Geri dönüş umudu; zayıf oyuncu da gol atar |
| Eşleşme | Kupaya göre; rakip yoksa bot | Bekleme sıfır |

### 1.2 Meta (maç dışı ilerleme) — bağımlılığın asıl kaynağı
- **Karakter koleksiyonu:** nadirlik kademeleri (sıradan → efsane → "kahraman"). Kart topladıkça seviye atlar; statlar artar.
- **Statlar:** hız, zıplama, şut, kafa, güç (süper güç şarjı). Aksesuarlar (şapka, gözlük, ayakkabı, top efekti) hem görünüş hem stat bonusu verir.
- **Antrenör / yetenek kartları:** ek kalıcı güçlendirmeler.
- **Paralar:** altın (yumuşak, maçtan) + elmas (sert, satın alma).
- **Kart paketleri, Şans Çarkı:** rastgele ödül → değişken ödül çizelgesi (en güçlü kanca).
- **Lig/kupa:** 5 lig × 15 basamak; kupa kazan/kaybet. Düşme korkusu + terfi sevinci.
- **Takımlar (klanlar) + takım ligleri** (Bronz → Elmas): sosyal bağlılık, takım için oynama baskısı.
- **Günlük görevler, turnuvalar, sezon/pass, etkinlikler:** her gün geri gelme sebebi.

### 1.3 Arayüz kalıbı
- Ana ekran: ortada büyük karakter, altta sekme çubuğu (Mağaza · Karakterler · **OYNA** · Takım · Etkinlik), üstte altın/elmas/enerji sayaçları.
- Parlak, doygun renkler; kalın konturlu çizgi film; büyük yuvarlak düğmeler; her ödülde parçacık + ses + titreşim.
- Maç ekranı: yatay; sol altta yön, sağ altta zıpla/şut/güç; üstte skor + süre; güç barı.

### 1.4 Kullanıcı şikâyetleri (bizim fırsatımız)
- Eşleşme adaletsiz (yüksek seviyeli karakterle yeni oyuncu karşılaşıyor).
- "Parayla al, sonra nerf'le" — öde-kazan algısı.
- Gecikme/kopma.

**Farkımız:** adil eşleşme (kupa + güç puanı birlikte), stat farkını sınırlayan normalize lig, kozmetik ağırlıklı gelir.

---

## 2. Kafa Topu → Kafa Tenisi uyarlaması

### 2.1 Saha ve kural
```
 |                    ||                    |
 |   O                ||               O    |
 |  /|\       •       ||              /|\   |
 |__/_\_______________||______________/_\___|
   Oyuncu A          FİLE          Oyuncu B
```
- Ortada file; kale yok. Her oyuncu kendi yarısında kalır (fileyi geçemez).
- **Sayı kuralı (öneri):** top senin yarında **ikinci kez yere değerse** veya **3 dokunuşta karşıya geçmezse** rakip sayı alır. Topu dışarı (saha sonu çizgisi arkası) atarsan rakibe sayı.
  - 1 sekme hakkı = tenis hissi; 3 dokunuş = ayak-kafa-ayak kombosu (beceri tavanı).
- **Maç:** 7 sayıya ulaşan kazanır, 2 fark şartı yok; ayrıca 120 sn tavan (süre bitince önde olan; eşitse "altın sayı").
- Servis: sayıyı kaybeden servis atar (geri dönüşü kolaylaştırır).

### 2.2 Kontroller
- Sol/sağ, **zıpla**, **vuruş** (ayak; havada basınca rövaşata/smaç), **güç**.
- Kafa vuruşu otomatik (Kafa Topu gibi). Vuruş düğmesine basılı tutma = şiddet; kısa dokunuş = kısa top (drop shot) → tenis taktiği.

### 2.3 Süper güçler (tenise özgü, bizim tasarım)
| Güç | Etki |
|---|---|
| Ateş Smaçı | Bir sonraki vuruş çok hızlı ve düz |
| Buz | Rakip 1,5 sn yavaş |
| Dev Kafa | 6 sn kafa 1,6× |
| File Yükselt | Rakip yarısında file 3 sn yükselir |
| Zikzak Top | Top havada yön değiştirir |
| Ayna | Rakibin yön tuşları 3 sn ters |
| Mıknatıs | Top kendi kafana hafifçe çekilir |
| Çift Top | 4 sn ikinci (sahte) top |

### 2.4 Karakterler — özgün
- 12 başlangıç karakteri; tema: **dünya şehirlerinden sokak sporcuları** (İstanbul simitçi, Rio sörfçü, Tokyo kurye…) — gerçek kişi/futbolcu/marka **yok**.
- Görsel: büyük kafa / küçük gövde orantısı türün ortak dili; çizgi ve renk dilimiz ayrı (ör. yumuşak cel-shade + kalın beyaz dış kontur).
- Her karakter: 5 stat + 1 güç + 3 aksesuar yuvası. Nadirlik: Sıradan, Nadir, Destansı, Efsane.

---

## 2.5 Çok dillilik (karar: 26 Kas 2026)
- Oyunun **adı dahil** her metin cihaz diline göre: TR "Kafa Tenisi", DE "Kopftennis", JA "ヘディングテニス"… Kodda sabit başlık yok; ad `app.title` anahtarından gelir.
- Metinler: `client/assets/resources/i18n/<dil>.json`; yalnız cihaz dili + İngilizce yedek yüklenir.
- Dil çözümleme: `scripts/i18n/locale.ts` (`zh-TW` → `zh-Hant`, `in` → `id`, desteklenmeyen dil → `en`). Node testleri anahtar ve yer tutucu eşliğini denetler.
- Ana ekrandaki uygulama adı: `node tools/native-app-names.mjs`, Android `values-xx/app_name.xml` ve iOS `xx.lproj/InfoPlist.strings` dosyalarını aynı JSON'lardan üretir.
- Yazı tipi: sistem fontu (`useSystemFont`). Böylece CJK, Arapça, Tay ve Devanagari yazıları ek font paketi olmadan çizilir. RTL dillerde arayüz aynalanır.
- Faz 0'da 20 dil var: en, tr, de, fr, es, pt, it, ru, uk, pl, nl, ar, hi, id, ja, ko, zh-Hans, zh-Hant, th, vi. Yayından önce 40+ dile çıkarılacak.
- ⚠ İngilizce ad "Head Tennis", HEAD tenis markasıyla karışabilir. Mağaza adı için marka araştırması yapılmalı; gerekirse ada ayırt edici bir ön ek eklenmeli.

## 3. Motor kararı — ÖNEMLİ

**Cocos2d-x'in son sürümü 4.0 (Kasım 2019); bakım durdu.** Resmi depo yeni projeleri Cocos Creator'a yönlendiriyor. Ayrıca bu makinede Visual Studio kurulamıyor; Cocos2d-x C++ ile Windows'ta derleme/hata ayıklama ciddi engel.

| | Cocos2d-x 4.0 (C++) | **Cocos Creator 3.8 LTS (TypeScript)** — öneri |
|---|---|---|
| Bakım | 2019'dan beri yok | LTS, düzenli güncelleme (COCOS 4 alfa, ileri uyumlu) |
| Dil | C++ (VS/MSVC ister) | TypeScript (ekibin tüm diğer projeleri TS) |
| Editör | Yok (kodla sahne) | Sahne/animasyon/UI editörü, Spine desteği |
| Önizleme | Her seferinde derleme | Tarayıcıda anında |
| Android/iOS | NDK + Xcode, eski Gradle/NDK sürümleriyle uğraş | Yerleşik derleme (Android NDK; iOS için Mac) |
| Fizik | Box2D/Chipmunk | Box2D veya Builtin |

**Öneri:** Cocos Creator 3.8 LTS. Hâlâ "Cocos ailesi", ama yaşayan sürüm. Kesin Cocos2d-x isteniyorsa C++ + Android NDK ile yalnız Android hedeflenir (Windows masaüstü derlemesi VS olmadan yok).

### 3.1 Fizik ve ağ mimarisi
- **Box2D kullanmıyoruz; kendi küçük, deterministik fiziğimiz** (sabit nokta / tamsayı matematik): top = daire, karakter = kafa dairesi + gövde kapsülü + ayak dairesi, zemin/file/duvar = doğru parçası. Bu kadar basit sahnede 300-500 satır.
  - Neden: çevrimiçi 1v1'de iki cihaz aynı girdilerle **bit bit aynı** sonucu üretmeli; float'lı Box2D farklı CPU'larda ayrışır.
- **Ağ:** girdi senkronu + **rollback** (GGPO tarzı), 60 Hz sabit adım, 2 kare girdi gecikmesi. Sunucu yalnız eşleştirme + girdi aktarımı + sonuç doğrulama (hile: sunucu maçı aynı girdilerle yeniden oynatıp skoru teyit eder).
- **Sunucu:** Node.js + WebSocket (uWebSockets/Colyseus), Postgres (hesap, envanter, kupa), Valkey (eşleştirme kuyruğu). Hetzner'da tek makineyle başlar.
- **Bot:** aynı fizik çekirdeğini kullanan yapay oyuncu (top iniş noktasını öngörür, zorluk = tepki gecikmesi + hata payı). Rakip yoksa 5 sn sonra bot.

### 3.2 Proje yapısı (taslak)
```
kafa-tenisi/
  client/            Cocos Creator 3.8 projesi (TS)
    assets/scripts/
      sim/           deterministik fizik + kurallar (motor bağımsız, saf TS)
      net/           rollback, girdi tamponu
      game/          görünüm, animasyon, efekt
      ui/            ekranlar
  shared/            sim/ ile ortak tipler, ekonomi tabloları (JSON)
  server/            Node: eşleştirme, röle, doğrulama, ekonomi API
  docs/
```
`sim/` hem istemcide hem sunucuda **aynı kod** çalışır (doğrulama + bot).

---

## 4. Yol haritası

### Faz 0 — Dikey dilim / "his" prototipi (1-2 hafta)
- Creator projesi, sabit adımlı deterministik fizik, 1 saha, 2 kapsül karakter.
- Yerel 2 oyuncu (aynı ekran) + basit bot.
- Kural motoru: sekme sayısı, dokunuş sayısı, servis, skor.
- **Çıkış ölçütü:** 10 maç oynayan biri "bir daha" diyor. Zıplama yüksekliği, top sekmesi, kafa açısı ayarı burada bitirilir — her şeyin temeli.
- Determinizm testi: aynı girdi kaydı 2 farklı cihazda aynı skor/aynı top konumu (kare kare hash).

### Faz 1 — Çekirdek oyun (3-4 hafta)
- 4 özgün karakter (çizim + iskelet animasyon: idle, koş, zıpla, vur, kafa, sevinç, üzgün).
- 4 süper güç, güç barı.
- Maç arayüzü (dokunmatik düğmeler, skor, süre), maç sonu ekranı.
- Ses + titreşim + parçacık ("juice").
- Bot 3 zorluk.
- Tek oyunculu "Dünya Turu": 30 seviye bot maçı (çevrimdışı oynanış + öğretici).

### Faz 2 — Meta ve ekonomi (3-4 hafta)
- Hesap (misafir + Google/Apple), sunucu envanteri.
- Altın/elmas, karakter kartları ile seviye atlatma, aksesuarlar.
- Kupa + 5 lig, ödül yolu.
- Sandık (zamanlayıcılı) + mağaza; **olasılıklar ekranda yazılı** (Play/App Store şartı).
- Günlük görevler, günlük giriş ödülü.
- Ekonomi tabloları JSON'da; simülasyon betiğiyle "F2P oyuncu 30 günde nereye gelir" hesabı.

### Faz 3 — Çevrimiçi 1v1 (3-4 hafta)
- Eşleştirme (kupa ± güç puanı), rollback ağ kodu, kopma/yeniden bağlanma.
- Sunucu tarafı tekrar oynatma ile skor doğrulama.
- Arkadaşla özel oda (kod ile).
- Gecikme testi: yapay 80/150/250 ms + %2 paket kaybı.

### Faz 4 — Canlı operasyon (2-3 hafta + sürekli)
- Sezon pass (ücretsiz + ücretli şerit), haftalık turnuva, etkinlik modları (dev top, düşük yerçekimi, buz zemin).
- Takımlar: sohbet, takım sandığı, takım ligi.
- Uzaktan yapılandırma (denge/ekonomi sürüm çıkarmadan değişir), OTA.
- Analitik: D1/D7/D30, maç başı süre, dönüşüm, karakter kazanma oranları.

### Faz 5 — Gelir ve yayın (2 hafta)
- AdMob ödüllü reklam (sandık hızlandır, maç sonu 2× altın) + IAP (elmas, pass, karakter paketleri).
  - Bilinen tuzaklar: `app_id` doğru yazılmalı, uygulama mağazaya bağlanmadan reklam "sınırlı" kalır.
- Gizlilik politikası (Android + iOS ayrı), UMP rıza formu.
- Yumuşak lansman (1-2 ülke) → metrik eşiği tutarsa global; çok dil.

**Toplam:** çevrimiçi + meta dahil ~4-5 ay; yalnız çevrimdışı + bot sürümüyle erken yayın ~6-8 hafta (Faz 0-1 + Faz 2'nin hafif hâli).

---

## 5. Riskler
| Risk | Önlem |
|---|---|
| Fizik hissi tutmaz | Faz 0'da yalnız buna odaklan; ayar değerleri uzaktan yapılandırmada |
| Determinizm kırılır | Float yok, sabit nokta; CI'da kayıtlı maçların hash testi |
| Çizim maliyeti | Spine/iskelet animasyon: karakter başına parça çizimi, kare kare değil |
| Öde-kazan algısı | Çevrimiçi ligde stat tavanı; gelir ağırlığı kozmetik + pass |
| Benzerlik şikâyeti | Ad, karakter, renk dili, arayüz düzeni özgün; "Kafa Topu" adı/varlığı hiçbir yerde yok |

---

## 6. Durum
- **Karar:** Cocos Creator 3.8.8. Kurulum yeri: `D:\Tools\CocosCreator-3.8.8`, Dashboard'suz zip paketi.
- **Faz 0 başladı (26 Kas):** `sim/` çekirdeği, bot, 20 dil, dokunmatik ve klavye kontrolleri, menü/duraklatma/maç sonu ekranları.
- Ölçüm: botlar dahil simülasyon adımı ~2,3 µs (60 Hz için ~7.000× pay), 8 adımlık geri sarma ~3 µs.
- Komutlar: `pnpm check` (tip denetimi + testler), `pnpm bench`, `node --import ./tools/ts-resolve.mjs tools/bot-stats.ts hard`.
- Ralli dengesi tamam: sayı başına 5-9 file geçişi; botlar file önünde smaç vuruyor.
- **26 Kas, öne çekildi: çevrimiçi 1v1.**
  - `net/rollback.ts` (GGPO tarzı), `server/` (eşleştirme, girdi aktarımı, desync tespiti), menüde "Çevrimiçi".
  - Testler: gerçek soket üzerinde iki bot 30 sn oynadı, desync olmadı. İki tarayıcıyla web testi yapıldı.
  - Ölçüm: 50 ms RTT'ye kadar geri sarma yok, 200 ms'de ortalama 4 karelik geri sarma.
- **Android:** `com.kafatenisi.app`, `pnpm build:android` APK üretiyor. Telefonda (Android 16, 120 Hz) çalıştı.
  - Bu makinede `System32\cmd.exe` yok; `tools/build.mjs` bunu `D:\Tools\cmd-shim` ile aşıyor.
  - Native'de bazı yarı saydam Graphics düğümleri çizilmiyor. Geçici çözüm `UIOpacity` ile uygulandı, cihazda doğrulanmayı bekliyor.
- Kafa Topu 2'nin kaynaklı incelemesi: `docs/KAFA-TOPU-2-ANALIZ.md`.
- **26 Kas, oynanış ve arayüz:**
  - İki vuruş düğmesi var: Sert vuruş (havada ve file üstünde smaç) ile Lob (fileye yakınken kısa top).
  - Nişan yardımı: vuruşlar fileyi otomatik geçer; testlerle kanıtlandı.
  - Zıplama tamponu ve değişken zıplama yüksekliği eklendi.
  - Kafa Topu düzeninde ana ekran, VS ekranı, skor tablosu ve sonuç ekranı yapıldı; profil ve ödüller cihazda kalıcı.
  - Çizim hattı: docs/AI-SANAT-HATTI.md.
- **Sıradaki işler:**
  - Sunucuyu internete açmak (wss + TLS).
  - İki şut düğmesi: düz vuruş ve lob.
  - Kopma kuralı: 5 sn yeniden bağlanma penceresi.
  - Ping göstergesi.
  - Gerçek karakter çizimleri ve animasyon (Faz 1).

## Kaynaklar
- Head Ball 2 mağaza sayfası: https://apps.apple.com/app/1193933380
- Masomo destek — hızlı ilerleme: https://support.masomo.com/hc/en-gb/articles/29608187289361-How-to-Progress-Quickly
- Cocos Creator 3.8 belgeleri (Cocos2d-x 2019'da durdu): https://docs.cocos.com/creator/manual/en
- Cocos2d-x bakımı: https://discuss.cocos2d-x.org/t/why-no-uodate-on-c-engine-for-last-2-yrs/59649
- 3.8 LTS duyurusu: https://discuss.cocos2d-x.org/t/cocos-creator-3-8-2-lts-has-been-released/60245
