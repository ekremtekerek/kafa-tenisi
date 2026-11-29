# Play Console — Veri güvenliği formu cevapları (Kafa Tenisi, Android)

Gizlilik politikası: `docs/store/privacy.html` (yayınlanacak adres: `https://ekremtekerek.github.io/kafatenisi-privacy.html`).

## Genel
- Uygulama kullanıcı verisi topluyor veya paylaşıyor mu? **Evet**
- Toplanan tüm veriler aktarım sırasında şifreleniyor mu? **Evet** (wss/TLS)
- Kullanıcılar verilerinin silinmesini isteyebilir mi? **Evet** — uygulama içinden (Ayarlar → Hesap ve Yedek → Hesabımı sil) ve e-postayla.
- Hesap oluşturma: Uygulama kendiliğinden anonim bir oyun hesabı oluşturur (kullanıcı adı/şifre yok). Hesap silme bağlantısı istenirse: gizlilik politikası sayfasındaki "Silme" bölümü.

## Toplanan veri türleri
| Tür | Toplanıyor | Paylaşılıyor | Amaç | Zorunlu mu |
|---|---|---|---|---|
| Kişisel bilgi → Kullanıcı kimlikleri (rastgele oyuncu kimliği) | Evet | Hayır | Uygulama işlevi, hesap yönetimi | Zorunlu |
| Kişisel bilgi → Ad (oyun içi takma ad) | Evet | Hayır | Uygulama işlevi (sıralama/maçta görünür) | Zorunlu |
| Konum → Yaklaşık konum | **Hayır** (ülke kodu cihazın bölge ayarından gelir, konum izni yok) | — | — | — |
| Uygulama etkinliği → Uygulama içi etkileşimler (maç sonuçları, ilerleme yedeği) | Evet | Hayır | Uygulama işlevi | Zorunlu |
| Cihaz veya diğer kimlikler → Reklam kimliği | Evet (AdMob SDK) | Evet (Google, reklam) | Reklam | Zorunlu değil (onay/ayarlar) |
| Uygulama bilgileri ve performansı → Kilitlenme günlükleri, tanılama | AdMob SDK'nın topladığı kadar | Google | Analiz/reklam | — |
| Finansal bilgi → Satın alma geçmişi | Google Play Faturalandırma işler; biz ödeme bilgisi görmeyiz | — | — | — |

## Reklam
- Uygulama reklam içeriyor mu? **Evet** (AdMob; AEA/İngiltere/İsviçre'de UMP onay formu).

## Hedef kitle ve içerik
- Hedef yaş grubu: **13+** (Aile programı değil; 13 yaş altı hedeflenmiyor).
- İçerik derecelendirme anketi: şiddet yok, kullanıcılar arası iletişim **sınırlı** (yalnızca hazır emoji/kalıp sözler, serbest metin yok), konum paylaşımı yok, uygulama içi satın alma var.

## Uygulama erişimi
- Tüm işlevler giriş gerektirmeden kullanılabilir.

## Notlar
- Eşleşme bulunamadığında rakipler bilgisayar tarafından yönetilebilir; bu yüzden mağaza metinlerinde "gerçek oyuncular" iddiası kullanılmadı (yanıltıcı beyan riskine karşı).
