#!/bin/sh
# Kafa Tenisi watchdog, run every minute by kafatenisi-watch.timer (install.sh).
#   - /health through the public URL (kamal-proxy + TLS, what phones use)
#   - 3 misses in a row: restart the container and alert
#   - container restarted on its own (crash): alert
#   - event-loop lag p99 over LAG_MS for 5 minutes in a row: alert (stutter)
#   - memory over RSS_MB: alert (leak)
# Alerts go to ntfy (phone push) when NTFY_TOPIC is set in /etc/kafatenisi-watch.env.
# State and a one-line-per-minute log live in /var/lib/kafatenisi-watch.
set -u
[ -f /etc/kafatenisi-watch.env ] && . /etc/kafatenisi-watch.env
HOST=${HOST:-kafatenisi.2-28-30-229.sslip.io}
CONTAINER=${CONTAINER:-kafatenisi-api}
LAG_MS=${LAG_MS:-150}
RSS_MB=${RSS_MB:-600}
DIR=/var/lib/kafatenisi-watch
mkdir -p "$DIR"
LOG="$DIR/health.log"

get() { cat "$DIR/$1" 2>/dev/null || echo "${2:-0}"; }
put() { echo "$2" > "$DIR/$1"; }

alert() {
  echo "$(date -Is) ALERT $1" >> "$LOG"
  # One alert per kind per 30 minutes (no storms).
  last=$(get "sent_$2" 0)
  now=$(date +%s)
  [ $((now - last)) -lt 1800 ] && return
  put "sent_$2" "$now"
  [ -n "${NTFY_TOPIC:-}" ] && curl -s -m 10 -H "Title: Kafa Tenisi sunucu" -H "Priority: ${3:-high}" -H "Tags: warning" \
    -d "$1" "https://ntfy.sh/$NTFY_TOPIC" >/dev/null
}

body=$(curl -s -m 8 "https://$HOST/health" || true)
if echo "$body" | grep -q '"ok":true'; then
  misses=$(get misses 0)
  [ "$misses" -ge 3 ] && alert "Sunucu yeniden cevap veriyor." up default
  put misses 0
  num() { echo "$body" | sed -n "s/.*\"$1\":\([0-9-]*\).*/\1/p"; }
  lag=$(num lagP99); rss=$(num rssMB); conn=$(num connected); matches=$(num matches); desync=$(num desyncs)
  echo "$(date -Is) ok lagP99=$lag rssMB=$rss connected=$conn matches=$matches desyncs=$desync" >> "$LOG"
  if [ "${lag:-0}" -gt "$LAG_MS" ]; then
    slow=$(( $(get slow 0) + 1 )); put slow "$slow"
    [ "$slow" -ge 5 ] && alert "Kasma: olay döngüsü gecikmesi p99 ${lag} ms (5 dakikadır > ${LAG_MS} ms), bağlı ${conn}." lag
  else
    put slow 0
  fi
  [ "${rss:-0}" -gt "$RSS_MB" ] && alert "Bellek yüksek: ${rss} MB (> ${RSS_MB} MB), bağlı ${conn}." mem
else
  misses=$(( $(get misses 0) + 1 )); put misses "$misses"
  echo "$(date -Is) MISS $misses" >> "$LOG"
  # Restart at the 3rd miss, then every 10 minutes while it stays down.
  if [ "$misses" -eq 3 ] || { [ "$misses" -gt 3 ] && [ $(( (misses - 3) % 10 )) -eq 0 ]; }; then
    docker restart "$CONTAINER" >/dev/null 2>&1
    alert "Sunucu 3 dakikadır cevap vermiyordu, yeniden başlatıldı." down urgent
  fi
fi

# Crash: Docker restarted the container on its own (restart: unless-stopped).
rc=$(docker inspect -f '{{.RestartCount}}' "$CONTAINER" 2>/dev/null || echo 0)
prev=$(get restarts "$rc")
[ "$rc" -gt "$prev" ] && alert "Sunucu çöktü ve kendiliğinden yeniden başladı (toplam ${rc})." crash urgent
put restarts "$rc"

# Keep the log small (last ~3 days of minutes).
tail -n 5000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
