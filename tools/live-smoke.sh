#!/usr/bin/env bash
# Read-only checks of the live platform (owner, 2026-12-04): every public page answers, the API is
# up, protected routes refuse without sign-in, and the deployed build is the new one. It never signs
# in and never writes. Usage: bash tools/live-smoke.sh <BASE_DOMAIN>
D="${1:?usage: bash tools/live-smoke.sh <base domain>}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
fail=0
check() { # name url expected-status [text that must be in the body]
  local code
  code=$(curl -s -m 20 -o $TMP/body -w '%{http_code}' "$2")
  if [ "$code" != "$3" ] || { [ -n "$4" ] && ! grep -aq -- "$4" $TMP/body; }; then
    echo "FAIL $1 ($2): status $code"
    fail=1
  else
    echo "ok   $1"
  fi
}
check "API health" "https://$D/healthz" 200 '"ok"'
check "intro page" "https://$D/" 200
for p in privacy coco-pay-privacy terms refund data-deletion; do check "$p page" "https://$D/$p" 200; done
check "share picture" "https://$D/store/_intro/share.png" 200 PNG
check "robots.txt" "https://$D/robots.txt" 200 "Sitemap:"
check "sitemap.xml" "https://$D/sitemap.xml" 200 "<sitemapindex"
check "dashboard" "https://dashboard.$D/" 200 '<div id="root"'
if curl -sI -m 20 "https://dashboard.$D/" | grep -qi "script-src 'self'"; then echo "ok   dashboard runs its own scripts only"; else echo "FAIL dashboard script rule missing (deploy/server-setup.sh)"; fail=1; fi
check "dashboard API health" "https://dashboard.$D/healthz" 200
# Stores live on their own subdomain (2026-12-09); the old /store/ address is closed. An unknown store
# answers 404 from the server (subdomain routing works); SMOKE_STORE (a real store, repository
# variable) must answer 200 with its head written by the server. The test store was removed 2026-12-10.
check "unknown store answers 404" "https://no-such-store-smoke.$D/" 404 "<html"
[ -z "${SMOKE_STORE:-}" ] || check "store on its subdomain" "https://$SMOKE_STORE.$D/" 200 "<link rel=\"canonical\""
[ -z "${SMOKE_STORE:-}" ] || check "missing store page answers 404" "https://$SMOKE_STORE.$D/no-such-page-smoke/x" 404 "<html"
# Link checkers and search tools ask with HEAD: the same answer as GET, never 405.
code=$(curl -sI -m 20 -o /dev/null -w '%{http_code}' "https://no-such-store-smoke.$D/")
if [ "$code" = 404 ]; then echo "ok   store pages answer HEAD"; else echo "FAIL store pages answer HEAD: status $code"; fail=1; fi
check "old store address closed" "https://$D/store/" 404
check "AI guide page" "https://$D/ai" 200
check "pay page font Regular" "https://$D/pay/fonts/thmanyahsans-Regular.woff2" 200 wOF2
check "pay page font Medium" "https://$D/pay/fonts/thmanyahsans-Medium.woff2" 200 wOF2
check "pay link that does not exist" "https://$D/pay/not-a-real-token" 404 "رابط الدفع غير صحيح"
check "CoCo Pay server" "https://pay.$D/healthz" 200 '"ok"'
check "phone link page" "https://pay.$D/pair" 200 "كوكو باي"
check "CoCo Pay stores closed from outside" "https://pay.$D/v1/stores" 404
# Protected routes must refuse without a session.
for p in reports/overview reports/money reports/profit reports/insights orders settings customers products; do
  check "no sign-in: $p" "https://dashboard.$D/api/v1/admin/$p" 401
done
# Private answers are never kept by a browser or a proxy.
if curl -s -m 20 -o /dev/null -D - "https://dashboard.$D/api/v1/admin/orders" | grep -qi '^cache-control: no-store'; then echo "ok   private answers not kept"; else echo "FAIL private answers not kept: no-store missing"; fail=1; fi
# The deployed dashboard is the new build: no old font package, and the profit report is in one of
# its chunks (pages are split into chunks the main script names).
js=$(curl -s -m 20 "https://dashboard.$D/" | grep -o 'assets/index-[^"]*\.js' | head -1)
if [ -z "$js" ]; then
  echo "FAIL dashboard script not found"
  fail=1
else
  curl -s -m 30 "https://dashboard.$D/$js" -o $TMP/dashboard.js
  if grep -q "thmanyah-font-web" $TMP/dashboard.js; then echo "FAIL old font package in the dashboard build"; fail=1; else echo "ok   no old font package"; fi
  found=0
  for c in $(grep -o 'assets/[A-Za-z0-9_.-]*\.js' $TMP/dashboard.js | sort -u); do
    if curl -s -m 20 "https://dashboard.$D/$c" | grep -q "reports/profit"; then found=1; break; fi
  done
  if [ $found = 1 ]; then echo "ok   build has the profit report"; else echo "FAIL build has no profit report (old deploy?)"; fail=1; fi
fi
echo "DONE live smoke fail=$fail"
exit $fail
