#!/usr/bin/env bash
# Empties the throwaway load-test database and lets the API apply the migrations again.
# Runs on the test server only (tools/loadtest/README.md). Never point it at a real database.
set -euo pipefail
PORT="${PORT:-5440}"
systemctl stop koko-load-api koko-load-worker 2>/dev/null || true
sudo -u postgres psql -p "$PORT" -q -c "DROP DATABASE IF EXISTS koko_load WITH (FORCE)" -c "CREATE DATABASE koko_load OWNER koko_app"
sudo -u postgres psql -p "$PORT" -d koko_load -q -c "CREATE EXTENSION pg_stat_statements; CREATE EXTENSION pg_trgm"
systemctl reset-failed koko-load-api 2>/dev/null || true
systemd-run --unit=koko-load-api --quiet --property=EnvironmentFile=/opt/koko-loadtest/env \
  --property=LimitNOFILE=65536 --working-directory=/opt/koko-loadtest /opt/koko-loadtest/koko-api
for _ in $(seq 1 30); do
  sudo -u postgres psql -p "$PORT" -d koko_load -tAc "SELECT to_regclass('public.orders') IS NOT NULL" 2>/dev/null | grep -q t && break
  sleep 1
done
sleep 3
echo "database ready"
