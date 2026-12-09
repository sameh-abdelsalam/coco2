#!/bin/bash
# Backup every 6 hours (2026-12-08; at most 6 hours of orders lost) of everything coco cannot rebuild from git: the PostgreSQL database "coco" (orders,
# customers, stores, WhatsApp sessions, ledger), the server's nginx and systemd setup, and the last 6 hours' logs.
# Product images already live in Cloudflare R2, outside this server.
#
# Runs as root from coco-backup.timer. Keeps 14 days on the server in /var/backups/coco. When the
# rclone remote "coco-offsite" exists (/root/.config/rclone/rclone.conf, set up by the owner), every
# backup is also copied there and copies older than 30 days are removed.
set -euo pipefail
DIR=/var/backups/coco
STAMP="$(date -u +%Y%m%d-%H%M)"
mkdir -p "$DIR" && chmod 700 "$DIR"

# Custom format: compressed, and restorable table by table.
sudo -u postgres pg_dump -Fc coco > "$DIR/coco-db-$STAMP.dump"
pg_restore -l "$DIR/coco-db-$STAMP.dump" >/dev/null   # the file is a readable dump

tar -czf "$DIR/coco-config-$STAMP.tgz" -C / etc/nginx/sites-available etc/systemd/system/coco-*.service 2>/dev/null || true

# The last 6 hours' logs (coco services and nginx), so a problem can be traced after the server is lost.
{ journalctl -u 'coco-*' --since '-6 hours' --no-pager; cat /var/log/nginx/error.log /var/log/nginx/access.log 2>/dev/null; } |
  gzip > "$DIR/coco-logs-$STAMP.txt.gz" || true

# The settings file holds APP_SECRET, the only key that opens the stored secrets (carrier accounts,
# ad keys): without it a restored database cannot be used (audit A71). It leaves the server only to
# an encrypted rclone remote (type crypt); otherwise it is kept here and the log says so.
if [ -f /etc/coco/coco.env ]; then
  if command -v rclone >/dev/null && rclone config show coco-offsite 2>/dev/null | grep -q "^type = crypt"; then
    install -m 600 /etc/coco/coco.env "$DIR/coco-env-$STAMP.env"
  else
    echo "coco.env not copied offsite: the coco-offsite remote is not encrypted (type crypt)" >&2
  fi
fi

find "$DIR" -maxdepth 1 -name 'coco-*' -mtime +14 -delete

if command -v rclone >/dev/null && rclone listremotes 2>/dev/null | grep -qx 'coco-offsite:'; then
  rclone copy "$DIR" coco-offsite:coco-backups --include "coco-*-$STAMP.*"
  rclone delete coco-offsite:coco-backups --min-age 30d
  echo offsite > "$DIR/LAST_OFFSITE" && date -u +%s >> "$DIR/LAST_OFFSITE"
fi

date -u +%s > "$DIR/LAST_OK"
echo "backup $STAMP done"
