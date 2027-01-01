#!/usr/bin/env bash
# The CoCo Pay server beside the API (owner, 2027-01-01): its own program on 127.0.0.1:8100, its own
# database and settings, and pay.<BASE> in nginx. The release deploy brings its binary, built from the
# commit in deploy/coco-pay.version. Safe to run again. As root on the server:
#   bash add-coco-pay.sh cocoorders.com
set -euo pipefail
BASE="${1:?base domain}"
E=/etc/coco/coco-pay.env

# --- settings and keys, made once; the API gets the same admin key
if [ ! -f $E ]; then
  install -o root -g coco -m 640 /dev/null $E
  cat > $E <<EOT
DATABASE_URL=postgres://coco_pay:$(openssl rand -hex 24)@127.0.0.1:5432/coco_pay?sslmode=disable&pool_max_conns=20
ADMIN_KEY=$(openssl rand -hex 32)
SECRET_KEY=$(openssl rand -hex 32)
PUBLIC_URL=https://pay.$BASE
ADDR=127.0.0.1:8100
TRUST_PROXY=on
EOT
fi
DBPASS=$(sed -n 's#^DATABASE_URL=postgres://coco_pay:\([^@]*\)@.*#\1#p' $E)
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<EOT
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'coco_pay') THEN CREATE ROLE coco_pay LOGIN; END IF;
END \$\$;
ALTER ROLE coco_pay PASSWORD '$DBPASS';
EOT
sudo -u postgres psql -Atc "SELECT 1 FROM pg_database WHERE datname='coco_pay'" | grep -q 1 || sudo -u postgres createdb -O coco_pay -E UTF8 -T template0 coco_pay
sudo -u postgres psql -q -d coco_pay -c "REVOKE CONNECT ON DATABASE coco_pay FROM PUBLIC"

# --- the service, fenced like the API's
sed -e 's|^Description=.*|Description=coco pay server|' -e 's|/etc/coco/coco.env|/etc/coco/coco-pay.env|' -e 's|/opt/coco/bin/coco-api|/opt/coco/bin/coco-pay|g' \
  -e 's| redis-server.service||' -e '/^ReadWritePaths=/d' /etc/systemd/system/coco-api.service > /etc/systemd/system/coco-pay.service
systemctl daemon-reload
systemctl enable -q coco-pay
if [ -x /opt/coco/bin/coco-pay ]; then
  systemctl restart coco-pay
  for _ in $(seq 1 30); do curl -fs http://127.0.0.1:8100/healthz >/dev/null && break; sleep 1; done
  curl -fs http://127.0.0.1:8100/healthz >/dev/null || { journalctl -u coco-pay -n 20 --no-pager -o cat; exit 1; }
fi

# --- nginx: an exact name wins over the stores' wildcard, whose certificate it uses
cat > /etc/nginx/sites-available/coco-pay <<EOT
# The payment page and the phones' door (deploy/ops/add-coco-pay.sh). The page sends its own security headers.
server {
    listen 443 ssl; listen [::]:443 ssl; http2 on;
    server_name pay.$BASE;
    ssl_certificate /etc/letsencrypt/live/wild.$BASE/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/wild.$BASE/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    # Stores and their payments are made from this server only.
    location /v1/stores { return 404; }
    location / {
        limit_req zone=coco_api burst=60 nodelay;
        proxy_pass http://127.0.0.1:8100;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
    }
}
EOT
ln -sf /etc/nginx/sites-available/coco-pay /etc/nginx/sites-enabled/coco-pay
nginx -t 2>/dev/null || { rm /etc/nginx/sites-enabled/coco-pay; echo "nginx check failed: pay.$BASE left off"; exit 1; }
systemctl reload nginx

# --- the API reads these at its next start (a release restarts it)
grep -q '^COCO_PAY_URL=' /etc/coco/coco.env || { echo COCO_PAY_URL=http://127.0.0.1:8100; sed -n 's/^ADMIN_KEY=/COCO_PAY_ADMIN_KEY=/p' $E; } >> /etc/coco/coco.env
echo "coco-pay is set up at https://pay.$BASE"
