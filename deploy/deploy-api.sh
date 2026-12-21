#!/bin/bash
# Build the coco API, the worker and the dashboard from one commit on this machine, upload them to
# the server and restart. Run from D:/koko with Git Bash:  bash deploy/deploy-api.sh [commit]
# The commit defaults to HEAD; it is built from a clean copy, so uncommitted work is never shipped.
# The API runs the database migrations itself when it starts. The previous binaries are kept as
# .old and the previous dashboard as dashboard.old, so a bad release can be put back by hand.
set -euo pipefail
export PATH="$PATH:/c/Program Files/Go/bin"
SSH=(ssh -F "D:/koko/.access/ssh_config" coco-vps)
REF="${1:-HEAD}"
SHA="$(git rev-parse --short "$REF")"
SRC=".build/release-$SHA"
OUT="$(pwd)/.build"

# GitHub deploys every merge into main by itself (.github/workflows/deploy.yml, working again since
# 2026-12-01). This script is only for when that deploy is off; it refuses while a GitHub deploy runs.
if command -v gh >/dev/null && [ -n "$(gh run list --workflow Deploy --status in_progress --json databaseId --jq '.[].databaseId' 2>/dev/null)" ]; then
  echo "A GitHub deploy is running now. Wait for it; merging into main already deploys."; exit 1
fi

mkdir -p .build
# One deploy at a time (2026-12-01: two deploys run together overwrote each other's uploads and put a
# broken worker on the server). The lock is a directory, made in one step or not at all.
LOCK=".build/deploy-api.lock"
mkdir "$LOCK" 2>/dev/null || { echo "Another deploy is running ($LOCK). Wait for it, or remove the folder if none runs."; exit 1; }
rm -rf "$SRC"
git worktree add --detach "$SRC" "$REF" >/dev/null
trap 'git worktree remove --force "$SRC" >/dev/null 2>&1 || true; rmdir "$LOCK" 2>/dev/null || true' EXIT

echo "Building API and worker ($SHA)"
(cd "$SRC/services/api" && GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "$OUT/coco-api" ./cmd/api \
  && GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "$OUT/coco-worker" ./cmd/worker)

echo "Building dashboard"
# Given through a file: Git Bash would turn an environment value starting with / into a Windows path.
echo "VITE_API_URL=/api/v1" >"$SRC/apps/admin-dashboard/.env.production.local"
(cd "$SRC/apps/admin-dashboard" && npm ci --silent && npm run build --silent)
grep -rq "Program Files" "$SRC/apps/admin-dashboard/dist" && { echo "Build has a Windows path in it, stopping"; exit 1; }
tar -C "$SRC/apps/admin-dashboard/dist" -czf .build/dashboard.tgz .

echo "Uploading"
# Its own upload folder (2026-12-02: this script and the GitHub deploy wrote the same file names at
# once and broke the API), and nothing is switched unless every file arrived exactly as built.
RUN="hand-$SHA-$(date +%s)"
"${SSH[@]}" "mkdir -p /tmp/coco-deploy-$RUN"
for f in coco-api coco-worker dashboard.tgz; do "${SSH[@]}" "cat > /tmp/coco-deploy-$RUN/$f" < ".build/$f"; done
SUMS="$(cd .build && sha256sum coco-api coco-worker dashboard.tgz | awk '{printf "%s ", $1}')"
REMOTE="$("${SSH[@]}" "cd /tmp/coco-deploy-$RUN && sha256sum coco-api coco-worker dashboard.tgz" | awk '{printf "%s ", $1}')"
[ "$SUMS" = "$REMOTE" ] || { echo "Upload does not match the build, nothing was switched"; exit 1; }

echo "Switching to the new release"
"${SSH[@]}" "set -e
# One switch at a time on the server, whoever deploys (this script or the GitHub deploy).
exec 9>/tmp/coco-deploy.lock
flock -w 900 9
U=/tmp/coco-deploy-$RUN
trap 'rm -rf \$U' EXIT
cd /opt/coco/bin
for b in coco-api coco-worker; do install -m 755 \$U/\$b \$b.new; [ -f \$b ] && mv -f \$b \$b.old; mv \$b.new \$b; done
rm -rf /var/www/coco/dashboard.new && mkdir -p /var/www/coco/dashboard.new
tar -C /var/www/coco/dashboard.new -xzf \$U/dashboard.tgz
rm -rf /var/www/coco/dashboard.old
if [ -d /var/www/coco/dashboard ]; then mv --exchange -T /var/www/coco/dashboard.new /var/www/coco/dashboard && mv /var/www/coco/dashboard.new /var/www/coco/dashboard.old; else mv /var/www/coco/dashboard.new /var/www/coco/dashboard; fi
echo $SHA > /opt/coco/RELEASE
for u in coco-api coco-api-b coco-worker coco-worker-b; do systemctl cat \$u >/dev/null 2>&1 && sudo -n systemctl enable \$u >/dev/null 2>&1 || true; done
# One API at a time: nginx sends every request to the one still up, so a deploy never takes the site down.
for unit in coco-api:8080 coco-api-b:8081; do
  name=\${unit%%:*}; port=\${unit##*:}
  sudo -n systemctl restart \$name
  for i in \$(seq 1 30); do curl -fs http://127.0.0.1:\$port/healthz >/dev/null && break; sleep 1; done
  curl -fs http://127.0.0.1:\$port/healthz >/dev/null || { echo \$name did not start; sudo -n journalctl -u \$name -n 40 --no-pager; exit 1; }
done
sudo -n systemctl restart coco-worker
sleep 2
systemctl is-active --quiet coco-worker || { echo 'coco-worker did not start'; sudo -n journalctl -u coco-worker -n 40 --no-pager; exit 1; }
# The second worker (C8) after the first is up, so one copy always runs the jobs.
if systemctl cat coco-worker-b >/dev/null 2>&1; then
  sudo -n systemctl restart coco-worker-b
  sleep 2
  systemctl is-active --quiet coco-worker-b || { echo 'coco-worker-b did not start'; sudo -n journalctl -u coco-worker-b -n 40 --no-pager; exit 1; }
fi
echo 'coco-api, coco-api-b and the workers are up, release $SHA'"
