#!/usr/bin/env bash
# Break-in tries against a throwaway local copy (the Attack tests workflow), never the live site.
# Usage: tries.sh <creds file: line 1 owner token, line 2 secret store key>. Needs the `pg` container.
# Each try prints PASS or FAIL; the script fails if any try fails.
set -u
B=${ATTACK_BASE:-http://127.0.0.1:8095}/api/v1 # on the server: tools/loadtest/on-server.sh attack
TOKEN=$(sed -n 1p "$1")
KEY=$(sed -n 2p "$1")
case "$B" in http://127.0.0.1:*) ;; *) echo "local only" >&2; exit 2 ;; esac
TID=$(echo "$KEY" | sed -E 's/^sk_live_([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})_.*/\1-\2-\3-\4-\5/')
sql() { if [ -n "${ATTACK_BASE:-}" ]; then (cd /; sudo -u postgres psql -d coco_load -tAc "$1"); else docker exec pg psql -U postgres -d coco_load -tAc "$1"; fi; }
fails=0

# expect <name> <allowed codes, space separated> <curl args...>
expect() {
  local name=$1 want=$2; shift 2
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 30 "$@")
  if [[ " $want " == *" $code "* ]]; then echo "PASS $code $name"; else echo "FAIL $code $name (want $want)"; fails=$((fails + 1)); fi
}
AUTH=(-H "Authorization: Bearer $TOKEN")
SKEY=(-H "X-Store-Key: $KEY")

OTHER_ORDER=$(sql "SELECT id FROM orders WHERE tenant_id <> '$TID' LIMIT 1")
OTHER_PRODUCT=$(sql "SELECT id FROM products WHERE tenant_id <> '$TID' LIMIT 1")
OTHER_CUSTOMER=$(sql "SELECT id FROM customers WHERE tenant_id <> '$TID' LIMIT 1")
OWN_ORDER=$(sql "SELECT id FROM orders WHERE tenant_id = '$TID' LIMIT 1")

echo "== who may come in"
expect "orders with no token" "401" "$B/admin/orders"
expect "orders with a made-up token" "401" -H "Authorization: Bearer abc.def.ghi" "$B/admin/orders"
expect "orders with the store key as a token" "401" -H "Authorization: Bearer $KEY" "$B/admin/orders"
expect "orders with the owner token" "200" "${AUTH[@]}" "$B/admin/orders"
expect "own order" "200" "${AUTH[@]}" "$B/admin/orders/$OWN_ORDER"
expect "store API with no key" "401 403" "$B/storefront/products"
expect "store API with a made-up key" "401 403" -H "X-Store-Key: sk_live_${TID//-/}_xxxxxxxxxxxxxxxxxxxxxxxx" "$B/storefront/products"

echo "== another store's data"
expect "another store's order" "403 404" "${AUTH[@]}" "$B/admin/orders/$OTHER_ORDER"
expect "delete another store's order" "403 404" -X DELETE "${AUTH[@]}" "$B/admin/orders/$OTHER_ORDER"
expect "another store's customer" "403 404" "${AUTH[@]}" "$B/admin/customers/$OTHER_CUSTOMER"
expect "another store's product (dashboard)" "403 404" "${AUTH[@]}" "$B/admin/products/$OTHER_PRODUCT"
expect "delete another store's product" "403 404" -X DELETE "${AUTH[@]}" "$B/admin/products/$OTHER_PRODUCT"
expect "another store's product (store API)" "404" "${SKEY[@]}" "$B/storefront/products/$OTHER_PRODUCT"
[ "$(sql "SELECT count(*) FROM orders WHERE id = '$OTHER_ORDER'")" = "1" ] \
  && echo "PASS other store's order still there" || { echo "FAIL other store's order changed"; fails=$((fails + 1)); }

echo "== odd input"
for s in "' OR 1=1--" '"; DROP TABLE orders;--' '%' '\' "$(printf 'a%.0s' {1..5000})"; do
  expect "order search: ${s:0:20}" "200 400" "${AUTH[@]}" --get --data-urlencode "search=$s" "$B/admin/orders"
  expect "store product search: ${s:0:20}" "200 400" "${SKEY[@]}" --get --data-urlencode "q=$s" "$B/storefront/products"
done
expect "bad order id" "400 404" "${AUTH[@]}" "$B/admin/orders/..%2F..%2Fetc%2Fpasswd"
expect "broken JSON" "400 415 422" -X POST "${AUTH[@]}" -H "Content-Type: application/json" --data '{"customerName":' "$B/admin/orders"
expect "wrong types" "400 422" -X POST "${AUTH[@]}" -H "Content-Type: application/json" --data '{"customerName":[1],"items":"x"}' "$B/admin/orders"
head -c 20000000 /dev/zero | tr '\0' 'a' > /tmp/big.json
expect "20 MB body" "400 413" -X POST "${AUTH[@]}" -H "Content-Type: application/json" --data-binary @/tmp/big.json "$B/admin/orders"
expect "cart with a negative amount" "400 404 422" -X POST "${SKEY[@]}" -H "Content-Type: application/json" \
  --data "{\"items\":[{\"productId\":\"$OTHER_PRODUCT\",\"quantity\":-5}]}" "$B/storefront/carts"
expect "cart with a huge amount" "400 404 422" -X POST "${SKEY[@]}" -H "Content-Type: application/json" \
  --data "{\"items\":[{\"productId\":\"$OTHER_PRODUCT\",\"quantity\":999999999999}]}" "$B/storefront/carts"

echo "== guessing passwords"
codes=$(for i in $(seq 1 40); do curl -s -o /dev/null -w '%{http_code}\n' -m 10 -X POST -H "Content-Type: application/json" \
  --data '{"phone":"01000000000","password":"wrong-password"}' "$B/auth/login"; done | sort | uniq -c | tr '\n' ' ')
if [[ "$codes" == *429* ]]; then echo "PASS 40 wrong logins are slowed down: $codes"; else echo "FAIL 40 wrong logins never slowed: $codes"; fails=$((fails + 1)); fi

echo "== still healthy"
expect "health after all tries" "200" "${B%/api/v1}/healthz"
echo "fails=$fails"
[ "$fails" -eq 0 ]
