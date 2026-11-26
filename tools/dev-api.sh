#!/usr/bin/env bash
# Runs the Go API on this machine for trying the dashboard against it (http://localhost:8080).
# Needs the local services first: bash tools/testdb.sh start
# Uses its own database koko_dev (the tests use koko_test). Development secret only, never real.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export APP_ENV=development
export APP_ADDR=127.0.0.1:8080
export APP_SECRET=local-development-only-secret
export DATABASE_URL="postgres://koko@localhost:5433/koko_dev?sslmode=disable"
export REDIS_URL="redis://localhost:6380/0"
cd "$ROOT/services/api"
exec go run ./cmd/api

# The local test account (email and password) is in .tools/dev-account.txt, which is not uploaded.
