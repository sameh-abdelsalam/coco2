#!/bin/bash
# Backup every 6 hours (2026-12-08; at most 6 hours of orders lost) of everything koko cannot rebuild from git: the PostgreSQL database "koko" (orders,
# customers, stores, WhatsApp sessions, ledger), the server's nginx and systemd setup, and the last 6 hours' logs.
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

# The last 6 hours' logs (koko services and nginx), so a problem can be traced after the server is lost.
{ journalctl -u 'koko-*' --since '-6 hours' --no-pager; cat /var/log/nginx/error.log /var/log/nginx/access.log 2>/dev/null; } |
  gzip > "$DIR/koko-logs-$STAMP.txt.gz" || true

# The settings file holds APP_SECRET, the only key that opens the stored secrets (carrier accounts,
# ad keys): without it a restored database cannot be used (audit A71). It leaves the server only to
# an encrypted rclone remote (type crypt); otherwise it is kept here and the log says so.
if [ -f /etc/koko/koko.env ]; then
  if command -v rclone >/dev/null && rclone config show koko-offsite 2>/dev/null | grep -q "^type = crypt"; then
    install -m 600 /etc/koko/koko.env "$DIR/koko-env-$STAMP.env"
  else
    echo "koko.env not copied offsite: the koko-offsite remote is not encrypted (type crypt)" >&2
  fi
fi

find "$DIR" -maxdepth 1 -name 'koko-*' -mtime +14 -delete

if command -v rclone >/dev/null && rclone listremotes 2>/dev/null | grep -qx 'koko-offsite:'; then
  rclone copy "$DIR" koko-offsite:koko-backups --include "koko-*-$STAMP.*"
  rclone delete koko-offsite:koko-backups --min-age 30d
  echo offsite > "$DIR/LAST_OFFSITE" && date -u +%s >> "$DIR/LAST_OFFSITE"
fi

date -u +%s > "$DIR/LAST_OK"
echo "backup $STAMP done"
