#!/bin/sh
# Builds and (re)starts the server, registers it with kamal-proxy, installs the
# nightly SQLite backup. Run on the server from /opt/kafa-tenisi/server/deploy.
#   ./install.sh <host>     e.g. kafatenisi.2-28-30-229.sslip.io
set -eu
HOST=${1:?host}
cd "$(dirname "$0")"
# The node user (uid 1000) must own the data volume.
docker compose -p kafatenisi build
docker compose -p kafatenisi run --rm --no-deps --user root --entrypoint sh api -c 'chown -R node:node /data'
docker compose -p kafatenisi up -d
for i in $(seq 1 30); do
  docker exec kafatenisi-api wget -qO- http://127.0.0.1:3720/health >/dev/null 2>&1 && break
  sleep 1
done
docker exec kamal-proxy kamal-proxy deploy kafatenisi --target kafatenisi-api:3720 --host "$HOST" --tls --health-check-path /health
install -m 755 backup.sh /usr/local/lib/kafatenisi-backup.sh
cat > /etc/systemd/system/kafatenisi-backup.service <<UNIT
[Unit]
Description=Kafa Tenisi rankings backup
[Service]
Type=oneshot
ExecStart=/usr/local/lib/kafatenisi-backup.sh
UNIT
cat > /etc/systemd/system/kafatenisi-backup.timer <<UNIT
[Unit]
Description=Kafa Tenisi rankings backup (04:45)
[Timer]
OnCalendar=*-*-* 04:45:00
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now kafatenisi-backup.timer
# Watchdog: every minute (watch.sh). Alerts need NTFY_TOPIC in /etc/kafatenisi-watch.env.
install -m 755 watch.sh /usr/local/lib/kafatenisi-watch.sh
[ -f /etc/kafatenisi-watch.env ] || echo "HOST=$HOST" > /etc/kafatenisi-watch.env
cat > /etc/systemd/system/kafatenisi-watch.service <<UNIT
[Unit]
Description=Kafa Tenisi watchdog
[Service]
Type=oneshot
ExecStart=/usr/local/lib/kafatenisi-watch.sh
UNIT
cat > /etc/systemd/system/kafatenisi-watch.timer <<UNIT
[Unit]
Description=Kafa Tenisi watchdog (every minute)
[Timer]
OnCalendar=*-*-* *:*:00
AccuracySec=5s
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now kafatenisi-watch.timer
echo "ok: https://$HOST/health"
