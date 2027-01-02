#!/usr/bin/env bash
# The CoCo Pay server beside the platform (owner, 2027-01-01 and 2027-01-02): its own system user,
# database and settings, two copies (127.0.0.1:8100 and :8101) so an update or a crash of one never
# closes the payment page, pay.<BASE> in nginx for customers and phones, and 127.0.0.1:8110 for the
# platform, which goes to whichever copy answers. The release deploy brings its binary, built from
# the commit in deploy/coco-pay.version. Safe to run again. As root on the server:
#   bash add-coco-pay.sh cocoorders.com
set -euo pipefail
BASE="${1:?base domain}"
E=/etc/coco/coco-pay.env
up() { for _ in $(seq 1 30); do curl -fs "http://127.0.0.1:$1/healthz" >/dev/null && return 0; sleep 1; done; return 1; }

# --- its own user, so neither program can read the other's settings or memory
id coco-pay >/dev/null 2>&1 || useradd --system --user-group --no-create-home --shell /usr/sbin/nologin coco-pay

# --- settings and keys, made once; the API gets the same admin key
if [ ! -f $E ]; then
  install -m 600 /dev/null $E
  cat > $E <<EOT
DATABASE_URL=postgres://coco_pay:$(openssl rand -hex 24)@127.0.0.1:5432/coco_pay?sslmode=disable&pool_max_conns=20
ADMIN_KEY=$(openssl rand -hex 32)
SECRET_KEY=$(openssl rand -hex 32)
PUBLIC_URL=https://pay.$BASE
ADDR=127.0.0.1:8100
TRUST_PROXY=on
EOT
fi
chown root:root $E && chmod 600 $E # systemd reads it for the program
DBPASS=$(sed -n 's#^DATABASE_URL=postgres://coco_pay:\([^@]*\)@.*#\1#p' $E)
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<EOT
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'coco_pay') THEN CREATE ROLE coco_pay LOGIN; END IF;
END \$\$;
ALTER ROLE coco_pay PASSWORD '$DBPASS';
EOT
sudo -u postgres psql -Atc "SELECT 1 FROM pg_database WHERE datname='coco_pay'" | grep -q 1 || sudo -u postgres createdb -O coco_pay -E UTF8 -T template0 coco_pay
sudo -u postgres psql -q -d coco_pay -c "REVOKE CONNECT ON DATABASE coco_pay FROM PUBLIC"

# --- the two copies, fenced like the API's. Both work on one database safely: a payment holds its
# store's row, and each message to a store is taken by one copy.
for c in coco-pay:8100 coco-pay-b:8101; do
  sed -e "s|^Description=.*|Description=coco pay server (:${c##*:})|" -e 's|^User=.*|User=coco-pay|' -e 's|^Group=.*|Group=coco-pay|' \
    -e 's|/etc/coco/coco.env|/etc/coco/coco-pay.env|' -e 's|/opt/coco/bin/coco-api|/opt/coco/bin/coco-pay|g' \
    -e "s|^ExecStart=.*|ExecStart=/usr/bin/env ADDR=127.0.0.1:${c##*:} /opt/coco/bin/coco-pay|" \
    -e 's| redis-server.service||' -e '/^ReadWritePaths=/d' /etc/systemd/system/coco-api.service > "/etc/systemd/system/${c%%:*}.service"
done
systemctl daemon-reload
systemctl enable -q coco-pay coco-pay-b
start() { # one copy at a time; the other answers meanwhile
  [ -x /opt/coco/bin/coco-pay ] || return 0
  systemctl restart "$1" && up "$2" || { journalctl -u "$1" -n 20 --no-pager -o cat; exit 1; }
}
start coco-pay-b 8101

# --- nginx: an exact name wins over the stores' wildcard, whose certificate it uses
N=/etc/nginx/sites-available/coco-pay
[ ! -f $N ] || cp $N /root/coco-pay.nginx.before
cat > $N <<EOT
# The payment page and the phones' door (deploy/ops/add-coco-pay.sh). The page sends its own security headers.
# One visitor stays on one copy, where its tries are counted. No keepalive: a copy that is stopping
# refuses the connection, and only then may nginx give a POST to the other one.
upstream coco_pay { hash \$remote_addr consistent; server 127.0.0.1:8100 max_fails=0; server 127.0.0.1:8101 max_fails=0; }
# The platform's own door, closed from outside.
server {
    listen 127.0.0.1:8110;
    access_log off;
    location / { proxy_pass http://coco_pay; proxy_set_header X-Real-IP \$remote_addr; }
}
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
        proxy_pass http://coco_pay;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
    }
}
EOT
ln -sf /etc/nginx/sites-available/coco-pay /etc/nginx/sites-enabled/coco-pay
nginx -t 2>/dev/null || {
  nginx -t || true
  if [ -f /root/coco-pay.nginx.before ]; then cp /root/coco-pay.nginx.before $N; else rm /etc/nginx/sites-enabled/coco-pay; fi
  echo "nginx check failed: its settings were put back"; exit 1
}
systemctl reload nginx
start coco-pay 8100

# --- the API reads these at its next start (a release restarts it)
grep -q '^COCO_PAY_URL=' /etc/coco/coco.env || { echo COCO_PAY_URL=; sed -n 's/^ADMIN_KEY=/COCO_PAY_ADMIN_KEY=/p' $E; } >> /etc/coco/coco.env
sed -i 's|^COCO_PAY_URL=.*|COCO_PAY_URL=http://127.0.0.1:8110|' /etc/coco/coco.env
echo "coco-pay is set up at https://pay.$BASE"
