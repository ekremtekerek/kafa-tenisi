# İzleme ve yük testi

## Canlı sunucu bekçisi (Hetzner)
- `server/deploy/watch.sh`, systemd `kafatenisi-watch.timer` ile dakikada bir çalışır (install.sh kurar).
- Herkese açık `https://<host>/health` adresini yoklar: 3 dakika cevap yoksa konteyneri yeniden başlatır.
  Docker kendiliğinden yeniden başlattıysa (çökme), gecikme p99 5 dakika boyunca 150 ms'yi aşarsa (kasma)
  ya da bellek 600 MB'ı aşarsa (sızıntı) uyarır.
- Uyarılar ntfy ile telefona gider. Kanal `/etc/kafatenisi-watch.env` içindeki `NTFY_TOPIC` (depoda yok).
- Dakikalık kayıt: `/var/lib/kafatenisi-watch/health.log`.
- `/health` alanları: uptimeS, rssMB, heapMB, lagP50/lagP99/lagMax (ms, son okumadan beri), connected,
  queued, matches, desyncs, relayed, rooms. Ölçüm aralığı 10 ms; boştaki sunucu ~10 ms gösterir.

## Yük testi
    pnpm loadtest -- --pairs 100 --seconds 40          # kendi sunucusunu ayrı süreçte açar
    pnpm loadtest -- --url ws://127.0.0.1:39900        # hazır bir TEST sunucusuna karşı
- Canlı sunucuya karşı çalışmaz (test oyuncuları gerçek sıralamaya girer); araç bunu reddeder.
- Linux'ta ölçmek için üretim imajı yerelde: `docker build -f server/deploy/Dockerfile -t kt-server-load .`
  sonra `docker run -d --name kt-loadsrv -p 39900:3720 -e RESIDENT_BOTS=0 -e NEWBIES=0 -e DB_FILE=/tmp/load.db kt-server-load`.
- Windows'ta zamanlayıcı tabanı ~16 ms; araç yerel Windows sunucusunda eşiğe bunu ekler.
- Profil: `KT_PROF=<klasör> pnpm loadtest ...` sunucunun .cpuprofile dosyasını yazar.

## Ölçümler (30 Kas 2026, üretim imajı, Docker/Linux)
- 200 oyuncu / 100 eşzamanlı maç: hepsi eşleşti, kopma ve senkron bozulması yok, bellek 103 MB,
  oyun sırasında gecikme p99 11-19 ms (taban 10).
- 200 bağlantının aynı saniyede gelmesi tek seferlik ~0,8 s takılma yaratıyor (el sıkışma + ilk mesajlar).
  İstemci kendiliğinden yeniden bağlanmadığı için bugün gerçekçi bir senaryo değil.
- CPU'nun çoğu girdi başına ayrı ağ yazması (writev). Röle artık her mesaja ayrı tampon veriyor
  (ortak tampon, tıkanan sokette kuyruktaki girdiyi bozabiliyordu).

## Telefon çökmeleri
- Play Console > Android vitals (çökme / ANR oranı) otomatik toplanır.

## Oyuncu listesi (yalnız sahip)
- https://kafatenisi.2-28-30-229.sslip.io/admin — gerçek oyuncular (botlar hariç), şifreli.
- Şifre sunucuda `/opt/kafa-tenisi/server/deploy/.env` (ADMIN_TOKEN), yerelde `D:/Tools/kafatenisi-admin.txt`. Depoya girmez.
- Yanlış şifre: dakikada 10 denemeden sonra 429.
