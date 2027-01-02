#!/bin/bash
# Backup every hour (2026-12-15; at most one hour of orders lost) of everything coco cannot rebuild from git: the PostgreSQL database "coco" (orders,
# customers, stores, WhatsApp sessions, ledger), the server's nginx and systemd setup, and the last hour's logs.
# Product images already live in Cloudflare R2, outside this server.
#
# Runs as root from coco-backup.timer. Keeps every hour of the last 2 days and eight a day for 14 days in /var/backups/coco. When the
# rclone remote "coco-offsite" exists (/root/.config/rclone/rclone.conf, set up by the owner), every
# backup is also copied there and copies older than 30 days are removed.
set -euo pipefail
DIR=/var/backups/coco
STAMP="$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$DIR" && chmod 700 "$DIR"
exec 9>"$DIR/.lock"; flock -n 9 || { echo "another backup is running" >&2; exit 1; }
# The plaintext settings copy below must not survive a failed run.
trap 'rm -f "$DIR"/coco-env-*.env' EXIT

# Custom format: compressed, and restorable table by table.
# Write to a temp name and rename only after the dump proves readable, so a killed
# run never leaves a partial file that looks like the newest backup.
sudo -u postgres pg_dump -Fc coco > "$DIR/.coco-db-$STAMP.dump.tmp"
pg_restore -l "$DIR/.coco-db-$STAMP.dump.tmp" >/dev/null   # the file is a readable dump
mv "$DIR/.coco-db-$STAMP.dump.tmp" "$DIR/coco-db-$STAMP.dump"
(cd "$DIR" && sha256sum "coco-db-$STAMP.dump" > "coco-db-$STAMP.dump.sha256")
# The CoCo Pay server's own database: linked phones, payments and transfers.
if sudo -u postgres psql -Atc "SELECT 1 FROM pg_database WHERE datname='coco_pay'" | grep -q 1; then
  sudo -u postgres pg_dump -Fc coco_pay > "$DIR/.coco-pay-$STAMP.dump.tmp"
  pg_restore -l "$DIR/.coco-pay-$STAMP.dump.tmp" >/dev/null
  mv "$DIR/.coco-pay-$STAMP.dump.tmp" "$DIR/coco-pay-$STAMP.dump"
fi

tar --ignore-failed-read -czf "$DIR/coco-config-$STAMP.tgz" -C / etc/nginx/sites-available etc/nginx/conf.d etc/nginx/snippets etc/systemd/system/coco-*.service etc/systemd/system/coco-*.timer etc/redis/coco.conf etc/postgresql/18/main/conf.d etc/apt/apt.conf.d/52coco-reboot etc/systemd/system/apt-daily-upgrade.timer.d etc/ssh/sshd_config.d etc/fail2ban/jail.d etc/sysctl.d/99-coco.conf etc/letsencrypt/renewal-hooks etc/postfix/main.cf etc/opendkim.conf etc/opendkim

# The last hour's logs (coco services and nginx), so a problem can be traced after the server is lost.
{ journalctl -u coco-api -u coco-api-b -u coco-worker -u coco-worker-b -u coco-pay -u coco-pay-b -u coco-done -u coco-backup -u coco-monitor --since '-1 hour' --no-pager; cat /var/log/nginx/error.log /var/log/nginx/access.log 2>/dev/null; } |
  gzip > "$DIR/coco-logs-$STAMP.txt.gz" || true

# The settings file holds APP_SECRET, the only key that opens the stored secrets (carrier accounts,
# ad keys): without it a restored database cannot be used (audit A71). It leaves the server only to
# an encrypted rclone remote (type crypt); otherwise it is kept here and the log says so.
if [ -f /etc/coco/coco.env ]; then
  if command -v rclone >/dev/null && rclone config show coco-offsite 2>/dev/null | grep -q "^type = crypt"; then
    install -m 600 /etc/coco/coco.env "$DIR/coco-env-$STAMP.env"
    [ ! -f /etc/coco/coco-pay.env ] || install -m 600 /etc/coco/coco-pay.env "$DIR/coco-env-pay-$STAMP.env"
  else
    echo "coco.env not copied offsite: the coco-offsite remote is not encrypted (type crypt)" >&2
  fi
fi

find "$DIR" -maxdepth 1 -name 'coco-*' -mtime +14 -delete
# Older than 2 days: eight a day stay (UTC hours below, read from the name, so the server and the
# offsite copy thin alike and a rebuilt, empty server never removes offsite files it does not hold).
thin() { while read -r f; do case "$f" in
  *-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-0[0167]*|*-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-1[2389]*) ;;
  *-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9]*) echo "$f" ;;
esac; done; }
find "$DIR" -maxdepth 1 -name 'coco-*' -mtime +1 -printf '%f\n' | thin | while read -r f; do rm -f "$DIR/$f"; done

if command -v rclone >/dev/null && rclone listremotes 2>/dev/null | grep -qx 'coco-offsite:'; then
  # --s3-no-head: after each upload this rclone asks for the object by its version, which R2 answers
  # with 501, so every hour logged a failed first try of files that had arrived (2026-12-30). R2 still
  # checks each file's MD5 as it receives it.
  rclone copy "$DIR" coco-offsite:coco-backups --s3-no-head --include "coco-*-$STAMP.*"
  # --use-server-modtime: the upload time comes with the list; without it rclone asks R2 about every
  # file one by one (45 s of each hour's 65, 2026-12-21).
  rclone delete coco-offsite:coco-backups --use-server-modtime --min-age 30d
  echo offsite > "$DIR/LAST_OFFSITE" && date -u +%s >> "$DIR/LAST_OFFSITE"
  # The plaintext settings copy was only a vehicle to the encrypted remote.
  rm -f "$DIR/coco-env-$STAMP.env" "$DIR/coco-env-pay-$STAMP.env"
  # Thinning is housekeeping: a failure here never makes a good backup look failed.
  { rclone lsf coco-offsite:coco-backups --use-server-modtime --include 'coco-*' --min-age 2d | thin | while read -r f; do
    rclone deletefile "coco-offsite:coco-backups/$f"; done; } || true
fi

date -u +%s > "$DIR/LAST_OK"
echo "backup $STAMP done"
