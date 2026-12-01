# OTA (mağazasız güncelleme)

Oyun kodu (TypeScript) ve varlıklar (görsel, ses, metin, i18n) Play incelemesi olmadan gider.
Android tarafı (Java, izinler, SDK, simge, manifest) yine mağaza sürümü ister.

## Güncelleme yayınlamak
    KT_VERSION_CODE=7 pnpm ota
- `KT_VERSION_CODE` = telefonlardaki MAĞAZA sürüm kodu (şu an 7 = 1.1.3). Güncelleme yalnız o
  sürüme gider; yeni mağaza sürümü çıkınca numarayı onunla değiştir.
- Araç Cocos derlemesi yapar (Gradle yok), src/ + assets/'i sunucuya `<kod>/<rev>/` klasörüne,
  en son manifestleri yükler. Telefon bir sonraki açılışta yalnız değişen dosyaları indirir,
  yükleme ekranında "Güncelleniyor %n" görünür, oyun kendini yeniden başlatır.
- Yükleme ekranının sağ altı: `1.1.3 · u2` = mağaza 1.1.3 üstünde 2. güncelleme.

## Güvenlik ağları (main.js başındaki betik, tools/ota.mjs)
- Mağazadan yeni sürüm gelince eski güncelleme klasörü silinir (base.txt eşleşmez).
- Güncelleme lobiye ulaşmadan iki kez üst üste açılırsa silinir, APK'daki sürüm çalışır.
- Manifest en son yazılır: telefon dosyaları eksik bir sürümü hiç görmez. Son 3 revizyon tutulur.

## Tuzaklar (30 Kasım 2026'da yaşandı)
- **Hiç dosya değişmeyen revizyon oyunu çökertir** (Cocos 3.8.8 hatası: "bitti" olayı yanlış
  iş parçacığından JS'e gider, her açılışta SIGSEGV; açılış sayacı da kurtarmaz). Araç bu yüzden
  her revizyona `src/ota-rev.json` yazar (test/ota.test.ts). Bunu kaldırma.
- **Güncellemeyi her zaman mağaza derlemesinden YENİ koddan yayınla.** Eski koddan yayınlanan
  revizyon, telefondaki yeni APK kodunu eskisiyle ezer. Yeni mağaza sürümü çıkarırken sunucuda
  o sürüm koduna ait eski klasör kalmışsa sil.
- Bir revizyon sorun çıkarırsa hemen sunucudan sil: `rm -rf .../ota/android/<kod>` (telefonlar
  bir sonraki açılışta APK'daki sürüme döner).
- **Telefonun JS motoru tarayıcının kabul ettiği her sözdizimini kabul etmez** (1 Aralık 2026): istemcide
  `p{L}` gibi Unicode regex tek bir dosyada olsa bile tüm oyun kodu yüklenmez, güncelleme sonrası yükleme
  ekranı "%1"de kalır. Web testi bunu yakalamaz; test/native-syntax.test.ts yakalar. Yayından sonra
  gerçek telefonda aç ve `adb logcat | grep "E Cocos"` ile bak.
- Bozuk revizyonu silmek yerine kenara al: `mv .../ota/android/<kod> /srv/kafatenisi/ota-disabled/`.
  Sonraki yayın aynı numarayı (7.1) alır; inmiş telefonlarla karışmasın diye bir kez daha yayınla (7.2).
- Motor ilerlemeyi 0-100 verir ve kontrol sırasında da NaN "ilerleme" yollar; ota.ts ikisini de ele alır.

## Sunucu
- Oyun sunucusu `/ota/` yolunu `OTA_DIR=/data/ota` klasöründen sunar (compose.yaml).
- Konum: Hetzner `/var/lib/docker/volumes/kafatenisi_data/_data/ota/android/<kod>/`.
