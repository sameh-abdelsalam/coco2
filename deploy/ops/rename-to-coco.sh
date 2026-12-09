#!/usr/bin/env bash
# One-time switch of the server from koko to coco names (owner, 2026-12-09: no koko anywhere).
# Run as root BEFORE the release that uses the coco names is deployed:
#   Get-Content deploy/ops/rename-to-coco.sh | ssh -F "D:/koko/.access/ssh_config" koko-vps "sudo bash -s"
# Order: database backup, coco copies next to the koko ones, a short switch (services stopped,
# database and role renamed, coco services started), health check. The koko folders stay until
# the coco release is live (then: deploy/ops/rename-to-coco.sh cleanup). Safe to stop half way:
# nothing koko is removed before the switch.
set -euo pipefail
STAMP=$(date +%Y%m%d-%H%M%S)
OLD=/root/koko-old-$STAMP

if [ "${1:-}" = cleanup ]; then
  # After the coco release is live: remove the koko copies (the database backup stays).
  rm -rf /opt/koko /var/www/koko /var/lib/koko /var/log/koko
  mkdir -p /root/koko-etc && mv /etc/koko /root/koko-etc/ 2>/dev/null || true
  echo "koko folders removed"
  exit 0
fi

mkdir -p "$OLD" /var/backups
echo "1. database backup"
sudo -u postgres pg_dump -Fc koko > "/var/backups/before-coco-rename-$STAMP.dump"

echo "2. coco copies of the folders"
for d in /opt /var/www /var/lib /var/log; do
  [ -d $d/koko ] && rsync -a $d/koko/ $d/coco/
done
cd /opt/coco/bin
for b in koko-api koko-worker koko-done; do
  for s in "" .old; do [ -f $b$s ] && mv -f $b$s ${b/koko/coco}$s; done
done
rsync -a /etc/koko/ /etc/coco/
mv /etc/coco/koko.env /etc/coco/coco.env
sed -i -E '/^DATABASE_URL=/{s#//koko:#//coco:#; s#/koko(\?|$)#/coco\1#}; s#/(opt|var/www|var/lib|var/log|etc)/koko#/\1/coco#g; s/^KOKO_/COCO_/' /etc/coco/coco.env
sed -i 's/koko/coco/g' /etc/coco/ops.env

echo "3. coco services (not started yet)"
for f in /etc/systemd/system/koko-*.service /etc/systemd/system/koko-*.timer; do
  sed 's/koko/coco/g' "$f" > "${f/koko-/coco-}"
done

echo "4. nginx coco files"
cd /etc/nginx
for f in sites-available/koko sites-available/koko-domains sites-available/koko-subdomains snippets/koko-api.conf snippets/koko-headers.conf snippets/koko-platform.conf conf.d/koko-http.conf; do
  [ -f $f ] && sed 's/koko/coco/g' $f > ${f/koko/coco}
done

echo "5. small settings"
[ -f /etc/redis/koko.conf ] && cp /etc/redis/koko.conf /etc/redis/coco.conf && sed -i 's#include /etc/redis/koko.conf#include /etc/redis/coco.conf#' /etc/redis/redis.conf
[ -f /etc/postgresql/18/main/conf.d/10-koko.conf ] && mv /etc/postgresql/18/main/conf.d/10-koko.conf /etc/postgresql/18/main/conf.d/10-coco.conf
[ -f /etc/apt/apt.conf.d/52koko-reboot ] && mv /etc/apt/apt.conf.d/52koko-reboot /etc/apt/apt.conf.d/52coco-reboot
# Backup remote labels only; the folders on the drive keep their names (old backups stay readable).
sed -i 's/koko-\(gdrive\|offsite\|r2\)/coco-\1/g' /root/.config/rclone/rclone.conf

echo "6. switch (the site pauses for a few seconds)"
systemctl stop koko-backup.timer koko-monitor.timer koko-restore-test.timer || true
systemctl stop koko-worker koko-api-b koko-api
sudo -u postgres psql -q -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'koko' AND pid <> pg_backend_pid()" >/dev/null
sudo -u postgres psql -q -c "ALTER DATABASE koko RENAME TO coco"
sudo -u postgres psql -q -c "ALTER ROLE koko RENAME TO coco"
usermod -l coco -d /opt/coco koko
groupmod -n coco koko
chown -R coco:coco /var/lib/coco /var/log/coco  # /opt/coco stays deploy-owned: releases are installed by deploy
chown root:coco /etc/coco /etc/coco/coco.env
# Old units and nginx files out of the way, so nothing koko starts again.
for f in /etc/systemd/system/koko-*; do systemctl disable "$(basename $f)" >/dev/null 2>&1 || true; mv "$f" "$OLD/"; done
for f in sites-enabled/koko*; do [ -e "$f" ] && ln -sfn /etc/nginx/sites-available/$(basename ${f/koko/coco}) ${f/koko/coco} && rm -f "$f"; done
mkdir -p "$OLD/nginx" && mv conf.d/koko-http.conf "$OLD/nginx/" 2>/dev/null || true
systemctl daemon-reload
nginx -t
systemctl enable --now coco-api coco-api-b coco-worker coco-backup.timer coco-monitor.timer coco-restore-test.timer
systemctl reload nginx

echo "7. check"
for i in $(seq 1 30); do curl -fs http://127.0.0.1:8080/healthz >/dev/null && break; sleep 1; done
curl -fs http://127.0.0.1:8080/healthz >/dev/null && echo "coco-api healthy" || { echo "coco-api NOT healthy"; journalctl -u coco-api -n 30 --no-pager; exit 1; }
systemctl is-active coco-worker coco-api-b
echo "done: old unit files in $OLD, backup /var/backups/before-coco-rename-$STAMP.dump"
