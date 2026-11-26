#!/usr/bin/env bash
# Local PostgreSQL for the Go tests (no Windows service, no admin rights, localhost only).
# Usage from D:/koko:  bash tools/testdb.sh start | stop | status
# Then, in services/api:  TEST_DATABASE_URL=postgres://koko@localhost:5433/koko_test?sslmode=disable go test -p 1 ./...
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG="$ROOT/.tools/postgres/bin"
DATA="$ROOT/.tools/postgres-data"
LOG="$ROOT/.tools/postgres.log"
PORT=5433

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
    ;;
  stop) "$PG/pg_ctl" -D "$DATA" -m fast stop ;;
  status) "$PG/pg_ctl" -D "$DATA" status ;;
  *) echo "usage: $0 start|stop|status"; exit 1 ;;
esac
