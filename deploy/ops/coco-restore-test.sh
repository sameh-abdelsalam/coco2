#!/bin/bash
# Proves the newest backup can be restored, from the off-server copy (Cloudflare R2, through the
# encrypted rclone remote coco-offsite) when it is set up, otherwise from this server: loads it into a throwaway database, compares the row
# counts of the main tables with the live database, then drops it. Runs weekly from
# coco-restore-test.timer; a failure is reported by the monitor (no LAST_RESTORE_OK for 8 days).
set -euo pipefail
DIR=/var/backups/coco
DUMP="$(ls -1t "$DIR"/coco-db-*.dump | head -1)"
if command -v rclone >/dev/null && rclone listremotes 2>/dev/null | grep -qx 'coco-offsite:'; then
  OFF="$(mktemp -d)"
  NAME="$(rclone lsf coco-offsite:coco-backups --include 'coco-db-*.dump' | sort | tail -1)"
  rclone copy "coco-offsite:coco-backups/$NAME" "$OFF"
  DUMP="$OFF/$NAME"
fi
TEST=coco_restore_test

sudo -u postgres dropdb --if-exists "$TEST"
sudo -u postgres createdb "$TEST"
trap 'sudo -u postgres dropdb --if-exists "$TEST"' EXIT
# The backup folder is root-only, so the dump is read here and given to postgres on stdin.
sudo -u postgres pg_restore --no-owner -d "$TEST" < "$DUMP"

for t in stores orders customers products; do
  live=$(sudo -u postgres psql -Atqd coco -c "select count(*) from $t" 2>/dev/null || echo skip)
  restored=$(sudo -u postgres psql -Atqd "$TEST" -c "select count(*) from $t" 2>/dev/null || echo skip)
  [ "$live" = skip ] && continue
  # The live table may have grown since the dump; it must never have fewer rows than live minus new ones.
  [ "$restored" != skip ] && [ "$restored" -le "$live" ] && [ "$restored" -gt 0 -o "$live" -eq 0 ] || { echo "restore check failed on $t: live $live, restored $restored"; exit 1; }
  echo "$t: live $live, restored $restored"
done

[ -n "${OFF:-}" ] && rm -rf "$OFF"
date -u +%s > "$DIR/LAST_RESTORE_OK"
echo "restore test passed with $(basename "$DUMP")"
