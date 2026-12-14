#!/usr/bin/env bash
# Runs a test or build command in full but prints only what matters (owner, 2026-11-29: tests must
# not burn tokens, without lowering their quality): every failure with its message and file line,
# panics and compile errors, then one DONE line with the result. Nothing is skipped: the command
# runs exactly as given; only the passing noise is hidden.
# Usage from D:/koko:  bash tools/test-quiet.sh <dir> <command...>
#   bash tools/test-quiet.sh services/api go test -count=1 -p 1 ./...
#   bash tools/test-quiet.sh apps/admin-dashboard npx tsc --noEmit -p tsconfig.app.json
set -uo pipefail
[ $# -ge 2 ] || { echo "usage: bash tools/test-quiet.sh <dir> <command...>" >&2; exit 2; }
DIR="$1"; shift
LOG="$(mktemp)"
START=$(date +%s)
(cd "$DIR" && "$@") >"$LOG" 2>&1
CODE=$?
# Failures and their details: Go (--- FAIL, file:line messages, panics, build errors), tsc
# (error TS), vite/npm (error lines).
grep -E '^(--- FAIL|FAIL|panic:)|^\s+[A-Za-z0-9_./-]+_test\.go:[0-9]+:|\.go:[0-9]+:[0-9]+:|error TS[0-9]+|^\s*(error|Error|ERR!)\b' "$LOG" | head -60
OK=$(grep -cE '^ok\s' "$LOG")
SKIP=$(grep -cE '^(\?|ok\s.*\[no test files\])' "$LOG")
echo "DONE exit=$CODE ok_packages=$OK no_tests=$SKIP seconds=$(( $(date +%s) - START )) log=$LOG"
exit $CODE
