#!/bin/bash
# Proves the newest backups can be restored, from the off-server copy (Cloudflare R2, through the
# encrypted rclone remote coco-offsite) when it is set up, otherwise from this server: loads each into a throwaway database, compares the row
# counts of the main tables with the live database, then drops it. Runs weekly from
# coco-restore-test.timer; a failure is reported by the monitor (no LAST_RESTORE_OK for 8 days).
set -euo pipefail
DIR=/var/backups/coco
TEST=coco_restore_test
OFF="$(mktemp -d)"
trap 'sudo -u postgres dropdb --if-exists "$TEST"; rm -rf "$OFF"' EXIT

# prove <live database> <start of its dumps' names> <tables to count>...
prove() {
  local db="$1" name="$2" dump live restored t; shift 2
  if command -v rclone >/dev/null && rclone listremotes 2>/dev/null | grep -qx 'coco-offsite:'; then
    dump="$(rclone lsf coco-offsite:coco-backups --include "$name-*.dump" | sort | tail -1)"
    [ -n "$dump" ] || { echo "no $name dump in the offsite backup" >&2; exit 1; }
    rclone copy "coco-offsite:coco-backups/$dump" "$OFF"
    dump="$OFF/$dump"
  else
    dump="$(ls -1t "$DIR/$name"-*.dump | head -1)"
  fi
  sudo -u postgres dropdb --if-exists "$TEST"
  sudo -u postgres createdb "$TEST"
  # The backup folder is root-only, so the dump is read here and given to postgres on stdin.
  sudo -u postgres pg_restore --exit-on-error --no-owner -d "$TEST" < "$dump"
  for t in "$@"; do
    live=$(sudo -u postgres psql -Atqd "$db" -c "select count(*) from $t" 2>/dev/null || echo skip)
    restored=$(sudo -u postgres psql -Atqd "$TEST" -c "select count(*) from $t" 2>/dev/null || echo skip)
    # No skipping: a table that cannot be counted on either side fails the test, so the
    # test can never pass vacuously. Restored may trail live by up to half (growth since
    # the dump) or exceed it (deletions since), but never be near-empty against live data.
    if [ "$live" = skip ] || [ "$restored" = skip ] || { [ "$live" -gt 0 ] && [ "$restored" -lt $((live / 2)) ]; }; then
      echo "restore check failed on $db.$t: live $live, restored $restored"; exit 1
    fi
    echo "$db.$t: live $live, restored $restored"
  done
  echo "restore test passed with $(basename "$dump")"
}

prove coco coco-db tenants orders customers products
if sudo -u postgres psql -Atc "SELECT 1 FROM pg_database WHERE datname='coco_pay'" | grep -q 1; then
  prove coco_pay coco-pay stores devices payments transfers
fi
date -u +%s > "$DIR/LAST_RESTORE_OK"
