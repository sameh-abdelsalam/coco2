#!/bin/bash
# Build the platform store (apps/storefront) once for every merchant and upload it with coco's
# intro page. Run from D:/koko with Git Bash:  bash deploy/deploy-storefront.sh [commit]
#
# Layout on the server (nginx site "coco", host cocoorders.com, root /var/www/coco/web):
#   /, /privacy       -> web/index.html and web/privacy.html, both the built page of coco's intro site
#                        (apps/landing-site); its files are under web/store/_intro/
#   /store/<slug>/... -> web/store/index.html, the one store build; it reads the store's link name
#                        from the address and gets the store's public key from GET /api/v1/stores/{slug}
#   /api/, /pay/      -> the Go API, unchanged
# The build comes from a clean copy of the commit (default HEAD), so uncommitted work is never
# shipped; the previous upload is kept as web.old. The font (Thmanyah Sans) comes from the npm package
# @dawod/thmanyah-font-web inside the build, so no font file is copied.
set -euo pipefail
SSH=(ssh -F "D:/koko/.access/ssh_config" coco-vps)
REF="${1:-HEAD}"
SHA="$(git rev-parse --short "$REF")"
SRC=".build/store-$SHA"

rm -rf "$SRC" && mkdir -p .build
git worktree add --detach "$SRC" "$REF" >/dev/null
trap 'git worktree remove --force "$SRC" >/dev/null 2>&1 || true' EXIT

echo "Building the platform store ($SHA)"
# Given through a file: Git Bash would turn an environment value starting with / into a Windows path.
# No store key: every store is found from its link name.
printf 'VITE_COCO_API_URL=/api/v1\nCOCO_STORE_BASE=/store/\n' >"$SRC/apps/storefront/.env.production.local"
(cd "$SRC/apps/storefront" && npm ci --silent && npm run build --silent)
grep -rq "Program Files" "$SRC/apps/storefront/dist" && { echo "Build has a Windows path in it, stopping"; exit 1; }
rm -rf .build/web && mkdir -p .build/web/store
cp -r "$SRC/apps/storefront/dist/." .build/web/store/
cp "$SRC/apps/coco-js/coco.js" .build/web/store/coco.js
(cd "$SRC/apps/landing-site" && npm ci --silent && npm run build --silent)
mkdir -p .build/web/store/_intro
cp -r "$SRC/apps/landing-site/dist/." .build/web/store/_intro/
cp "$SRC/apps/landing-site/dist/index.html" .build/web/index.html
cp "$SRC/apps/landing-site/dist/index.html" .build/web/privacy.html
cp "$SRC/apps/landing-site/dist/index.html" .build/web/terms.html
cp "$SRC/apps/landing-site/dist/index.html" .build/web/refund.html
cp "$SRC/apps/landing-site/dist/index.html" .build/web/data-deletion.html
tar -C .build/web -czf .build/web.tgz .

echo "Uploading"
RUN="hand-web-$SHA-$(date +%s)"
"${SSH[@]}" "mkdir -p /tmp/coco-deploy-$RUN"
"${SSH[@]}" "cat > /tmp/coco-deploy-$RUN/web.tgz" < .build/web.tgz
SUM="$(sha256sum .build/web.tgz | awk '{print $1}')"
REMOTE="$("${SSH[@]}" "sha256sum /tmp/coco-deploy-$RUN/web.tgz" | awk '{print $1}')"
[ "$SUM" = "$REMOTE" ] || { echo "Upload does not match the build, nothing was switched"; exit 1; }
"${SSH[@]}" "set -e
exec 9>/tmp/coco-deploy.lock
flock -w 900 9
trap 'rm -rf /tmp/coco-deploy-$RUN' EXIT
rm -rf /var/www/coco/web.new && mkdir -p /var/www/coco/web.new
tar -C /var/www/coco/web.new -xzf /tmp/coco-deploy-$RUN/web.tgz
rm -rf /var/www/coco/web.old
if [ -d /var/www/coco/web ]; then mv --exchange -T /var/www/coco/web.new /var/www/coco/web && mv /var/www/coco/web.new /var/www/coco/web.old; else mv /var/www/coco/web.new /var/www/coco/web; fi
echo '$SHA' > /var/www/coco/web.RELEASE
curl -fs -o /dev/null https://cocoorders.com/ && curl -fs -o /dev/null https://cocoorders.com/store/ && echo 'Up: https://cocoorders.com/ and /store/<slug> ($SHA)'"
