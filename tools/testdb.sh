#!/usr/bin/env bash
# Local PostgreSQL and Redis for the Go tests and for running the API on this machine
# (no Windows service, no admin rights, localhost only).
# Usage from D:/koko:  bash tools/testdb.sh start | stop | status
# Redis is a community Windows build (redis-windows on GitHub), for local use only.
# Then, in services/api:  TEST_DATABASE_URL=postgres://koko@localhost:5433/koko_test?sslmode=disable go test -p 1 ./...
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG="$ROOT/.tools/postgres/bin"
DATA="$ROOT/.tools/postgres-data"
LOG="$ROOT/.tools/postgres.log"
PORT=5433
REDIS="$ROOT/.tools/redis"
REDIS_PORT=6380

case "${1:-status}" in
  start)
    if [ ! -d "$DATA" ]; then
      # Trust on localhost only: a throwaway test database with no password.
      "$PG/initdb" -D "$DATA" -U koko -A trust -E UTF8 --locale=C >/dev/null
    fi
    if ! "$PG/pg_ctl" -D "$DATA" status >/dev/null 2>&1; then
      "$PG/pg_ctl" -D "$DATA" -l "$LOG" -o "-p $PORT -c listen_addresses=localhost" -w start >/dev/null
    fi
    "$PG/psql" -h localhost -p $PORT -U koko -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='koko_test'" | grep -q 1 \
      || "$PG/psql" -h localhost -p $PORT -U koko -d postgres -qc "CREATE DATABASE koko_test"
    echo "PostgreSQL ready: postgres://koko@localhost:$PORT/koko_test?sslmode=disable"
    if [ -x "$REDIS/redis-server.exe" ] && ! "$REDIS/redis-cli.exe" -p $REDIS_PORT ping >/dev/null 2>&1; then
      (cd "$REDIS" && nohup ./redis-server.exe --port $REDIS_PORT --bind 127.0.0.1 --save "" --appendonly no >"$ROOT/.tools/redis.log" 2>&1 &)
      sleep 1
    fi
    "$REDIS/redis-cli.exe" -p $REDIS_PORT ping >/dev/null 2>&1 && echo "Redis ready: redis://localhost:$REDIS_PORT/0"
    ;;
  stop)
    "$PG/pg_ctl" -D "$DATA" -m fast stop
    "$REDIS/redis-cli.exe" -p $REDIS_PORT shutdown nosave >/dev/null 2>&1 || true
    ;;
  status)
    "$PG/pg_ctl" -D "$DATA" status
    "$REDIS/redis-cli.exe" -p $REDIS_PORT ping
    ;;
  *) echo "usage: $0 start|stop|status"; exit 1 ;;
esac
