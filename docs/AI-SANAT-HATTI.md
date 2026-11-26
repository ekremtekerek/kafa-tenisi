# Yapay Zekâ Destekli Çizim ve Animasyon Hattı

Karar (26 Kas 2026): karakterler, arayüz ve sahneler yapay zekâ ile üretilecek. Animasyon kare kare çizilmeyecek; parçalı sprite'lar + kodla (prosedürel) animasyon kullanılacak.

## Neden parçalı sprite + prosedürel animasyon

Kafa Topu türünde karakter **büyük kafa + küçük gövde + ayakkabı**dan oluşur. Bu yapının iki büyük avantajı var:
- Hareketin büyük kısmı parçaların yer değiştirmesinden, dönmesinden ve basılıp uzamasından ibaret. Bunlar zaten `game/character.ts` ve `MatchView.animate()` içinde kodla yapılıyor: koşu sekmesi, zıplama uzaması, iniş basıklığı, vuruşta eğilme.
- Yapay zekânın en zayıf olduğu iş, kareler arası tutarlılık. Bu yaklaşımda hiç kare üretilmiyor; karakter başına **sabit 4-6 parça** üretiliyor. Tutarlılık sorunu ortadan kalkıyor.

Performans tarafında: tüm parçalar tek bir atlasa paketlenir (Cocos Auto Atlas), bütün sahne 1-3 draw call'a iner. Şu anki vektör sürümde bu sayı 30'un üzerinde.

## Karakter başına üretilecek parçalar

| Parça | Boyut (px, @2x) | Not |
|---|---|---|
| Kafa, nötr | 256×256 | Sağa 3/4 bakış; sola bakan taraf yatay aynalama ile |
| Kafa, efor | 256×256 | Vuruş / zıplama anı |
| Kafa, sevinç | 256×256 | Sayı / zafer |
| Kafa, üzgün | 256×256 | Sayı kaybı / yenilgi |
| Gövde (forma) | 128×128 | Takım rengi ayrı katman: renk kodla değişir |
| Ayakkabı | 96×96 | Vuruş ayağı |
| Göz kırpma (isteğe bağlı) | — | Kodla: göz kapağı şekli |

Bağlantı noktaları (anchor) `sim/constants.ts`'ten gelir: `HEAD_OY`, `BODY_OY`, `FOOT_*`. Parçalar bu noktalara oturacak şekilde kırpılır.

## Hat

1. **Stil kılavuzu:** 1 sayfa, renk paleti, çizgi kalınlığı, ışık yönü ve 3 örnek görsel. Bütün üretimler bu referansla yapılır.
2. **Üretim:** karakter başına bir "kimlik kartı" (yaş, köken, saç, aksesuar) ve sabit bir prompt şablonu. Üretim, stil referansı ile tek seferde yapılır.
3. **Temizleme:** arka plan kaldırma, kenar yumuşatma, otomatik kırpma ve ölçek. Yerel betik: `tools/art/ingest.mjs`.
4. **Doğrulama:** betik her parçanın boyut, şeffaflık ve bağlantı noktası hizasını denetler. Tüm karakterler yan yana bir önizleme PNG'sine basılır.
5. **Paketleme:** `client/assets/art/characters/<id>/` klasörü + Auto Atlas. `character.ts` vektör yerine sprite parçası kullanır; oyun kodu değişmez.
6. **Arayüz sanatı:** düğme, panel, simge ve sahne arka planları için aynı stil kılavuzu ve aynı temizleme adımı. 9-slice paneller.

## Özgünlük kuralları

- Kafa Topu'nun ya da başka bir oyunun karakterleri, isimleri, çizimleri prompt'a referans **olarak verilmez**.
- Gerçek kişi ve sporcu benzerliği yok; marka logosu yok.
- Üretilen her görsel, ticari kullanım izni olan bir araçla ve hesapla üretilir. Kullanılan araç ve tarih `docs/LISANS-SANAT.md`'ye yazılır.

## Açık karar

Hangi yapay zekâ görsel aracına erişim var? Bu, otomasyon düzeyini belirliyor:
- **API'li bir araç** (OpenAI görsel API'si, Scenario, Leonardo): üretim → temizleme → paketleme tamamen betikle, tek komutla.
- **Yalnız arayüzü olan bir araç** (Midjourney vb.): üretimi elle yapıp dosyaları bir klasöre bırakırsın; geri kalanı betikle.
