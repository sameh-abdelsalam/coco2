#!/usr/bin/env bash
# Empties the throwaway load-test database and lets the API apply the migrations again.
# Runs on the test server only (tools/loadtest/README.md). Never point it at a real database.
set -euo pipefail
PORT="${PORT:-5440}"
systemctl stop coco-load-api coco-load-worker 2>/dev/null || true
sudo -u postgres psql -p "$PORT" -q -c "DROP DATABASE IF EXISTS coco_load WITH (FORCE)" -c "CREATE DATABASE coco_load OWNER coco_app"
sudo -u postgres psql -p "$PORT" -d coco_load -q -c "CREATE EXTENSION pg_stat_statements; CREATE EXTENSION pg_trgm"
systemctl reset-failed coco-load-api 2>/dev/null || true
systemd-run --unit=coco-load-api --quiet --property=EnvironmentFile=/opt/coco-loadtest/env \
  --property=LimitNOFILE=65536 --working-directory=/opt/coco-loadtest /opt/coco-loadtest/coco-api
ready=0
for _ in $(seq 1 30); do
  if sudo -u postgres psql -p "$PORT" -d coco_load -tAc "SELECT to_regclass('public.orders') IS NOT NULL" 2>/dev/null | grep -q t; then ready=1; break; fi
  sleep 1
done
[ "$ready" = 1 ] || { echo "migrations did not finish: orders table missing" >&2; exit 1; }
sleep 3
echo "database ready"
