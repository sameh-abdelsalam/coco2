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
  [ -n "$NAME" ] || { echo "no dump in the offsite backup" >&2; exit 1; }
  rclone copy "coco-offsite:coco-backups/$NAME" "$OFF"
  DUMP="$OFF/$NAME"
fi
TEST=coco_restore_test

sudo -u postgres dropdb --if-exists "$TEST"
sudo -u postgres createdb "$TEST"
trap 'sudo -u postgres dropdb --if-exists "$TEST"; [ -n "${OFF:-}" ] && rm -rf "$OFF"' EXIT
# The backup folder is root-only, so the dump is read here and given to postgres on stdin.
sudo -u postgres pg_restore --exit-on-error --no-owner -d "$TEST" < "$DUMP"

checked=0
for t in tenants orders customers products; do
  live=$(sudo -u postgres psql -Atqd coco -c "select count(*) from $t" 2>/dev/null || echo skip)
  restored=$(sudo -u postgres psql -Atqd "$TEST" -c "select count(*) from $t" 2>/dev/null || echo skip)
  # No skipping: a table that cannot be counted on either side fails the test, so the
  # test can never pass vacuously. Restored may trail live by up to half (growth since
  # the dump) or exceed it (deletions since), but never be near-empty against live data.
  if [ "$live" = skip ] || [ "$restored" = skip ] || { [ "$live" -gt 0 ] && [ "$restored" -lt $((live / 2)) ]; }; then
    echo "restore check failed on $t: live $live, restored $restored"; exit 1
  fi
  checked=$((checked + 1))
  echo "$t: live $live, restored $restored"
done

[ "$checked" -eq 4 ] || { echo "restore check ran on $checked tables, want 4"; exit 1; }
date -u +%s > "$DIR/LAST_RESTORE_OK"
echo "restore test passed with $(basename "$DUMP")"
