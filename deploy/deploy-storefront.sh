#!/bin/bash
# Build the platform store (apps/storefront) once for every merchant and upload it with koko's
# intro page. Run from D:/koko with Git Bash:  bash deploy/deploy-storefront.sh [commit]
#
# Layout on the server (nginx site "koko", host cocoorders.com, root /var/www/koko/web):
#   /, /privacy       -> web/index.html and web/privacy.html, both the built page of koko's intro site
#                        (apps/landing-site); its files are under web/store/_intro/
#   /store/<slug>/... -> web/store/index.html, the one store build; it reads the store's link name
#                        from the address and gets the store's public key from GET /api/v1/stores/{slug}
#   /api/, /pay/      -> the Go API, unchanged
# The build comes from a clean copy of the commit (default HEAD), so uncommitted work is never
# shipped; the previous upload is kept as web.old. The Vodafone font files (licence confirmed by the
# owner on 2026-11-27) are in git since 2026-11-30; copying them from this checkout keeps older commits deployable; WITH_FONTS=0
# skips them.
set -euo pipefail
SSH=(ssh -F "D:/koko/.access/ssh_config" koko-vps)
REF="${1:-HEAD}"
SHA="$(git rev-parse --short "$REF")"
SRC=".build/store-$SHA"

rm -rf "$SRC" && mkdir -p .build
git worktree add --detach "$SRC" "$REF" >/dev/null
trap 'git worktree remove --force "$SRC" >/dev/null 2>&1 || true' EXIT

echo "Building the platform store ($SHA)"
if [[ "${WITH_FONTS:-1}" == "1" ]]; then
  ls apps/storefront/public/fonts/vodafone-regular-*.woff >/dev/null 2>&1 || { echo "Vodafone fonts missing in apps/storefront/public/fonts"; exit 1; }
  mkdir -p "$SRC/apps/storefront/public/fonts" && cp -r apps/storefront/public/fonts/. "$SRC/apps/storefront/public/fonts/"
  mkdir -p "$SRC/apps/landing-site/public/fonts" && cp -r apps/storefront/public/fonts/. "$SRC/apps/landing-site/public/fonts/"
fi
# Given through a file: Git Bash would turn an environment value starting with / into a Windows path.
# No store key: every store is found from its link name.
printf 'VITE_KOKO_API_URL=/api/v1\nKOKO_STORE_BASE=/store/\n' >"$SRC/apps/storefront/.env.production.local"
(cd "$SRC/apps/storefront" && npm ci --silent && npm run build --silent)
grep -rq "Program Files" "$SRC/apps/storefront/dist" && { echo "Build has a Windows path in it, stopping"; exit 1; }
rm -rf .build/web && mkdir -p .build/web/store
cp -r "$SRC/apps/storefront/dist/." .build/web/store/
cp "$SRC/apps/koko-js/koko.js" .build/web/store/koko.js
(cd "$SRC/apps/landing-site" && npm ci --silent && npm run build --silent)
mkdir -p .build/web/store/_intro
cp -r "$SRC/apps/landing-site/dist/." .build/web/store/_intro/
cp "$SRC/apps/landing-site/dist/index.html" .build/web/index.html
cp "$SRC/apps/landing-site/dist/index.html" .build/web/privacy.html
cp "$SRC/apps/landing-site/dist/index.html" .build/web/terms.html
cp "$SRC/apps/landing-site/dist/index.html" .build/web/refund.html
tar -C .build/web -czf .build/web.tgz .

echo "Uploading"
"${SSH[@]}" 'cat > /tmp/koko-web.tgz' < .build/web.tgz
"${SSH[@]}" "set -e
rm -rf /var/www/koko/web.new && mkdir -p /var/www/koko/web.new
tar -C /var/www/koko/web.new -xzf /tmp/koko-web.tgz && rm -f /tmp/koko-web.tgz
rm -rf /var/www/koko/web.old
if [ -d /var/www/koko/web ]; then mv /var/www/koko/web /var/www/koko/web.old; fi
mv /var/www/koko/web.new /var/www/koko/web
echo '$SHA' > /var/www/koko/web.RELEASE
curl -fs -o /dev/null https://cocoorders.com/ && curl -fs -o /dev/null https://cocoorders.com/store/ && echo 'Up: https://cocoorders.com/ and /store/<slug> ($SHA)'"
