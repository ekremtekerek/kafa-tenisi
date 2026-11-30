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

## Sunucu
- Oyun sunucusu `/ota/` yolunu `OTA_DIR=/data/ota` klasöründen sunar (compose.yaml).
- Konum: Hetzner `/var/lib/docker/volumes/kafatenisi_data/_data/ota/android/<kod>/`.
