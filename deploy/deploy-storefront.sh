#!/bin/bash
# Build the main store (apps/storefront) for one koko store account and serve it at
# https://kokoorders.online/ . Run from D:/koko with Git Bash:
#   bash deploy/deploy-storefront.sh <store-slug> [commit]
# The store's public key is read from the server's database (it is made the first time the owner
# opens Settings > ربط المتجر) and is never printed. The build comes from a clean copy of the
# commit (default HEAD), so uncommitted work is never shipped. The previous build is kept as
# store.old. The Vodafone font files (licence confirmed by the owner on 2026-11-27 for use on the
# store) are kept out of git, so they are copied from this checkout; WITH_FONTS=0 skips them.
set -euo pipefail
SSH=(ssh -F "D:/koko/.access/ssh_config" koko-vps)
SLUG="${1:?store slug, for example sam}"
[[ "$SLUG" =~ ^[a-z0-9-]+$ ]] || { echo "Bad slug"; exit 1; }
REF="${2:-HEAD}"
SHA="$(git rev-parse --short "$REF")"
SRC=".build/store-$SHA"

KEY="$("${SSH[@]}" "sudo -u postgres psql -d koko -Atc \"SELECT k.display FROM store_keys k JOIN tenants t ON t.id = k.tenant_id WHERE t.slug = '$SLUG' AND k.kind = 'public' AND k.revoked_at IS NULL\"")"
[[ "$KEY" == pk_live_* ]] || { echo "Store '$SLUG' has no public key yet: open Settings > ربط المتجر once in its dashboard."; exit 1; }

rm -rf "$SRC" && mkdir -p .build
git worktree add --detach "$SRC" "$REF" >/dev/null
trap 'git worktree remove --force "$SRC" >/dev/null 2>&1 || true' EXIT

echo "Building the store ($SHA) for '$SLUG'"
if [[ "${WITH_FONTS:-1}" == "1" ]]; then
  ls apps/storefront/public/fonts/vodafone-regular-*.woff >/dev/null 2>&1 || { echo "Vodafone fonts missing in apps/storefront/public/fonts"; exit 1; }
  mkdir -p "$SRC/apps/storefront/public/fonts" && cp -r apps/storefront/public/fonts/. "$SRC/apps/storefront/public/fonts/"
fi
# Given through a file: Git Bash would turn an environment value starting with / into a Windows path.
printf 'VITE_KOKO_API_URL=/api/v1\nVITE_KOKO_STORE_KEY=%s\nKOKO_STORE_BASE=/\n' "$KEY" >"$SRC/apps/storefront/.env.production.local"
(cd "$SRC/apps/storefront" && npm ci --silent && npm run build --silent)
grep -rq "Program Files" "$SRC/apps/storefront/dist" && { echo "Build has a Windows path in it, stopping"; exit 1; }
tar -C "$SRC/apps/storefront/dist" -czf .build/store.tgz .

echo "Uploading"
"${SSH[@]}" 'cat > /tmp/koko-store.tgz' < .build/store.tgz
"${SSH[@]}" "set -e
rm -rf /var/www/koko/store.new && mkdir -p /var/www/koko/store.new
tar -C /var/www/koko/store.new -xzf /tmp/koko-store.tgz && rm -f /tmp/koko-store.tgz
rm -rf /var/www/koko/store.old
[ -d /var/www/koko/store ] && mv /var/www/koko/store /var/www/koko/store.old
mv /var/www/koko/store.new /var/www/koko/store
echo '$SLUG $SHA' > /var/www/koko/store.RELEASE
curl -fs -o /dev/null https://kokoorders.online/ && echo 'Store is up: https://kokoorders.online/ ($SLUG, $SHA)'"
