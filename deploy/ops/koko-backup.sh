#!/bin/bash
# Daily backup of everything koko cannot rebuild from git: the PostgreSQL database "koko" (orders,
# customers, stores, WhatsApp sessions, ledger) and the server's nginx and systemd setup.
# Product images already live in Cloudflare R2, outside this server.
#
# Runs as root from koko-backup.timer. Keeps 14 days on the server in /var/backups/koko. When the
# rclone remote "koko-offsite" exists (/root/.config/rclone/rclone.conf, set up by the owner), every
# backup is also copied there and copies older than 30 days are removed.
set -euo pipefail
DIR=/var/backups/koko
STAMP="$(date -u +%Y%m%d-%H%M)"
mkdir -p "$DIR" && chmod 700 "$DIR"

# Custom format: compressed, and restorable table by table.
sudo -u postgres pg_dump -Fc koko > "$DIR/koko-db-$STAMP.dump"
pg_restore -l "$DIR/koko-db-$STAMP.dump" >/dev/null   # the file is a readable dump

tar -czf "$DIR/koko-config-$STAMP.tgz" -C / etc/nginx/sites-available etc/systemd/system/koko-*.service 2>/dev/null || true

find "$DIR" -maxdepth 1 -name 'koko-*' -mtime +14 -delete

if command -v rclone >/dev/null && rclone listremotes 2>/dev/null | grep -qx 'koko-offsite:'; then
  rclone copy "$DIR" koko-offsite:koko-backups --include "koko-*-$STAMP.*"
  rclone delete koko-offsite:koko-backups --min-age 30d
  echo offsite > "$DIR/LAST_OFFSITE" && date -u +%s >> "$DIR/LAST_OFFSITE"
fi

date -u +%s > "$DIR/LAST_OK"
echo "backup $STAMP done"
