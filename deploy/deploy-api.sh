#!/bin/bash
# Build the koko API, the worker and the dashboard from one commit on this machine, upload them to
# the server and restart. Run from D:/koko with Git Bash:  bash deploy/deploy-api.sh [commit]
# The commit defaults to HEAD; it is built from a clean copy, so uncommitted work is never shipped.
# The API runs the database migrations itself when it starts. The previous binaries are kept as
# .old and the previous dashboard as dashboard.old, so a bad release can be put back by hand.
set -euo pipefail
export PATH="$PATH:/c/Program Files/Go/bin"
SSH=(ssh -F "D:/koko/.access/ssh_config" koko-vps)
REF="${1:-HEAD}"
SHA="$(git rev-parse --short "$REF")"
SRC=".build/release-$SHA"
OUT="$(pwd)/.build"

mkdir -p .build
# One deploy at a time (2026-12-01: two deploys run together overwrote each other's uploads and put a
# broken worker on the server). The lock is a directory, made in one step or not at all.
LOCK=".build/deploy-api.lock"
mkdir "$LOCK" 2>/dev/null || { echo "Another deploy is running ($LOCK). Wait for it, or remove the folder if none runs."; exit 1; }
rm -rf "$SRC"
git worktree add --detach "$SRC" "$REF" >/dev/null
trap 'git worktree remove --force "$SRC" >/dev/null 2>&1 || true; rmdir "$LOCK" 2>/dev/null || true' EXIT

echo "Building API and worker ($SHA)"
(cd "$SRC/services/api" && GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "$OUT/koko-api" ./cmd/api \
  && GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "$OUT/koko-worker" ./cmd/worker)

echo "Building dashboard"
# The font files are in git; copying them from this checkout keeps older commits deployable.
cp -r apps/admin-dashboard/public/fonts/. "$SRC/apps/admin-dashboard/public/fonts/"
# Given through a file: Git Bash would turn an environment value starting with / into a Windows path.
echo "VITE_API_URL=/api/v1" >"$SRC/apps/admin-dashboard/.env.production.local"
(cd "$SRC/apps/admin-dashboard" && npm ci --silent && npm run build --silent)
grep -rq "Program Files" "$SRC/apps/admin-dashboard/dist" && { echo "Build has a Windows path in it, stopping"; exit 1; }
tar -C "$SRC/apps/admin-dashboard/dist" -czf .build/dashboard.tgz .

echo "Uploading"
"${SSH[@]}" 'cat > /opt/koko/bin/koko-api.new && chmod 755 /opt/koko/bin/koko-api.new' < .build/koko-api
"${SSH[@]}" 'cat > /opt/koko/bin/koko-worker.new && chmod 755 /opt/koko/bin/koko-worker.new' < .build/koko-worker
"${SSH[@]}" 'cat > /tmp/koko-dashboard.tgz' < .build/dashboard.tgz
# Nothing is switched unless every file on the server is exactly the one built here.
SUMS="$(cd .build && sha256sum koko-api koko-worker dashboard.tgz | awk '{printf "%s ", $1}')"
REMOTE="$("${SSH[@]}" 'sha256sum /opt/koko/bin/koko-api.new /opt/koko/bin/koko-worker.new /tmp/koko-dashboard.tgz' | awk '{printf "%s ", $1}')"
[ "$SUMS" = "$REMOTE" ] || { echo "Upload does not match the build, nothing was switched"; exit 1; }

echo "Switching to the new release"
"${SSH[@]}" "set -e
cd /opt/koko/bin
for b in koko-api koko-worker; do [ -f \$b ] && mv -f \$b \$b.old; mv \$b.new \$b; done
rm -rf /var/www/koko/dashboard.new && mkdir -p /var/www/koko/dashboard.new
tar -C /var/www/koko/dashboard.new -xzf /tmp/koko-dashboard.tgz && rm -f /tmp/koko-dashboard.tgz
rm -rf /var/www/koko/dashboard.old
mv /var/www/koko/dashboard /var/www/koko/dashboard.old && mv /var/www/koko/dashboard.new /var/www/koko/dashboard
echo $SHA > /opt/koko/RELEASE
sudo -n systemctl enable koko-api koko-worker >/dev/null 2>&1
sudo -n systemctl restart koko-api
for i in \$(seq 1 30); do curl -fs http://127.0.0.1:8080/healthz >/dev/null && break; sleep 1; done
curl -fs http://127.0.0.1:8080/healthz >/dev/null || { echo 'koko-api did not start'; sudo -n journalctl -u koko-api -n 40 --no-pager; exit 1; }
sudo -n systemctl restart koko-worker
sleep 2
systemctl is-active --quiet koko-worker || { echo 'koko-worker did not start'; sudo -n journalctl -u koko-worker -n 40 --no-pager; exit 1; }
echo 'koko-api and koko-worker are up, release $SHA'"
