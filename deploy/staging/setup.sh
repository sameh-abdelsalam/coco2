#!/bin/bash
# The staging copy at staging.<BASE> (owner, 2026-12-25): the release that is live now, on the same
# server, set up from the live units and nginx files themselves, so both stay alike. Everything it
# keeps is its own: user, secrets, database, Redis, pictures, certificate. Nothing it does leaves the
# server (IPAddressDeny; standins.py answers for Meta, mail and the picture storage), and it may take
# at most a third of the processors and 2 GB. Run again to bring the newest live release.
# As root on the server, with standins.py beside it:  bash setup.sh cocoorders.com
set -euo pipefail
BASE="${1:?base domain}"; ST="staging.$BASE"
HERE=$(cd "$(dirname "$0")" && pwd)
E=/etc/coco-staging; L=/var/lib/coco-staging; W=/var/www/coco-staging; B=/opt/coco-staging/bin

# --- user and folders
id coco-staging >/dev/null 2>&1 || useradd --system --home /opt/coco-staging --shell /usr/sbin/nologin coco-staging
install -d -m 755 /opt/coco-staging $B $W
install -d -o root -g coco-staging -m 750 $E
install -d -o coco-staging -g coco-staging -m 751 $L
install -d -o coco-staging -g coco-staging -m 755 $L/pictures
install -d -o coco-staging -g coco-staging -m 750 $L/out $L/certs $L/redis /var/log/coco-staging
install -m 755 "$HERE/standins.py" /opt/coco-staging/standins.py

# --- secrets of its own, made once
if [ ! -f $E/coco.env ]; then
  install -o root -g coco-staging -m 640 /dev/null $E/coco.env
  DBPASS=$(openssl rand -hex 24); REDISPASS=$(openssl rand -hex 24)
  cat > $E/coco.env <<EOF
APP_ENV=production
APP_ADDR=127.0.0.1:8180
APP_SECRET=$(openssl rand -hex 32)
BASE_DOMAIN=$ST
DATABASE_URL=postgres://coco_staging:$DBPASS@127.0.0.1:5432/coco_staging?sslmode=disable&pool_max_conns=12
REDIS_URL=redis://:$REDISPASS@127.0.0.1:6479/0
STORE_INDEX_FILE=$W/web/store/index.html
CERT_DIR=$L/certs
SMTP_HOST=127.0.0.1
SMTP_PORT=1025
R2_ENDPOINT=https://objects.$ST
R2_IMAGES_ACCESS_KEY_ID=staging
R2_IMAGES_SECRET_ACCESS_KEY=staging
R2_IMAGES_BUCKET=images
R2_IMAGES_PUBLIC_URL=https://images.$ST
META_APP_SECRET=$(openssl rand -hex 24)
META_VERIFY_TOKEN=$(openssl rand -hex 16)
META_SYSTEM_TOKEN=staging-stand-in
PLATFORM_WA_PHONE_ID=100000000000001
PLATFORM_WA_GRAPH_URL=http://127.0.0.1:8196
PLATFORM_ADMIN_EMAILS=admin@$ST
EOF
fi
DBPASS=$(sed -n 's#^DATABASE_URL=postgres://coco_staging:\([^@]*\)@.*#\1#p' $E/coco.env)
REDISPASS=$(sed -n 's#^REDIS_URL=redis://:\([^@]*\)@.*#\1#p' $E/coco.env)

# --- database: its own role, which owns nothing of the live database; few connections, so the live pools always fit
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<EOF
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'coco_staging') THEN CREATE ROLE coco_staging LOGIN; END IF;
END \$\$;
ALTER ROLE coco_staging PASSWORD '$DBPASS' CONNECTION LIMIT 55;
EOF
sudo -u postgres psql -Atc "SELECT 1 FROM pg_database WHERE datname='coco_staging'" | grep -q 1 || sudo -u postgres createdb -O coco_staging -E UTF8 -T template0 coco_staging
sudo -u postgres psql -q -d coco_staging -c "CREATE EXTENSION IF NOT EXISTS pg_stat_statements; CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE EXTENSION IF NOT EXISTS citext; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT ALL ON SCHEMA public TO coco_staging; REVOKE CONNECT ON DATABASE coco_staging FROM PUBLIC;"

# --- Redis of its own: live events cross the numbered databases of one Redis
cat > $E/redis.conf <<EOF
bind 127.0.0.1
port 6479
requirepass $REDISPASS
maxmemory 256mb
maxmemory-policy noeviction
appendonly yes
appendfsync everysec
dir $L/redis
daemonize no
EOF
chown root:coco-staging $E/redis.conf; chmod 640 $E/redis.conf

# --- the live release, copied (cp -a over the old copy: old page files stay beside the new ones, as on the live site)
for b in coco-api coco-worker; do install -m 755 /opt/coco/bin/$b $B/$b.new && mv -f $B/$b.new $B/$b; done
for d in dashboard platform web; do mkdir -p $W/$d; cp -a /var/www/coco/$d/. $W/$d/; done
cp /opt/coco/RELEASE /opt/coco-staging/RELEASE

# --- services, from the live ones
cat > /etc/systemd/system/coco-staging.slice <<'EOF'
[Unit]
Description=coco staging copy: never more than this
[Slice]
CPUQuota=200%
MemoryMax=2G
CPUWeight=20
EOF
fence='Slice=coco-staging.slice\nIPAddressDeny=any\nIPAddressAllow=localhost'
for s in api api-b worker worker-b; do
  sed -E -e 's/^(Description=)coco /\1coco staging /' -e 's/^(User|Group)=coco$/\1=coco-staging/' \
    -e "s#/etc/coco/#$E/#; s#/opt/coco/#/opt/coco-staging/#g; s#/var/lib/coco#$L#; s#/var/log/coco#/var/log/coco-staging#" \
    -e 's/127\.0\.0\.1:8081/127.0.0.1:8181/' -e 's/redis-server\.service/coco-staging-redis.service coco-staging-standins.service/' \
    -e "s/^\[Service\]/[Service]\n$fence/" /etc/systemd/system/coco-$s.service > /etc/systemd/system/coco-staging-$s.service
done
small() { printf '[Unit]\nDescription=coco staging %s\n[Service]\nUser=coco-staging\nGroup=coco-staging\n%b\nExecStart=%s\nRestart=always\nRestartSec=2\nNoNewPrivileges=yes\nPrivateTmp=yes\nProtectSystem=strict\nProtectHome=yes\nReadWritePaths=%s\n[Install]\nWantedBy=multi-user.target\n' \
  "$1" "$fence" "$2" "$L" > /etc/systemd/system/coco-staging-$1.service; }
small redis "/usr/bin/redis-server $E/redis.conf"
small standins "/usr/bin/python3 -I /opt/coco-staging/standins.py"
systemctl daemon-reload
systemctl enable -q coco-staging-{redis,standins,api,api-b,worker,worker-b}
systemctl restart coco-staging-redis coco-staging-standins; sleep 1
for p in api:8180 api-b:8181; do
  systemctl restart coco-staging-${p%%:*}
  for i in $(seq 1 40); do curl -fs http://127.0.0.1:${p##*:}/healthz >/dev/null && break; sleep 0.5; done
  curl -fs http://127.0.0.1:${p##*:}/healthz >/dev/null || { journalctl -u coco-staging-${p%%:*} -n 20 --no-pager -o cat; exit 1; }
done
systemctl restart coco-staging-worker coco-staging-worker-b

# --- certificate (the live wildcard covers one level only)
[ -d /etc/letsencrypt/live/$ST ] || certbot certonly -n --agree-tos --register-unsafely-without-email --dns-cloudflare \
  --dns-cloudflare-credentials /etc/letsencrypt/cloudflare.ini --dns-cloudflare-propagation-seconds 30 --cert-name "$ST" -d "$ST" -d "*.$ST"

# --- nginx, from the live files
N=/etc/nginx
turn() { sed -E -e "s#/live/(dashboard\.|wild\.)?${BASE//./\\.}/#/live/@CERT@/#g" -e "s#${BASE//./\\.}#$ST#g; s#@CERT@#$ST#g" \
  -e "s#coco_api#coco_staging_api#g; s#/var/www/coco/#$W/#g; s#snippets/coco-(api|headers)\.conf#snippets/coco-staging-\1.conf#g; s#snippets/coco-platform\*\.conf#snippets/coco-staging-platform.conf#g" "$1"; }
grep -E '^(limit_req_zone|upstream)' $N/conf.d/coco-http.conf | sed -E 's/coco_api/coco_staging_api/g; s/:8080/:8180/; s/:8081/:8181/' > $N/conf.d/coco-staging-http.conf
turn $N/snippets/coco-api.conf > $N/snippets/coco-staging-api.conf
{ cat $N/snippets/coco-headers.conf; echo 'add_header X-Robots-Tag "noindex, nofollow" always;'; } > $N/snippets/coco-staging-headers.conf
echo "location ^~ /panel/ { alias $W/platform/; index platform.html; add_header Cache-Control \"no-cache\"; add_header Content-Security-Policy \"script-src 'self' https://static.cloudflareinsights.com\" always; include $N/snippets/coco-staging-headers.conf; }" > $N/snippets/coco-staging-platform.conf
{ turn $N/sites-available/coco; turn $N/sites-available/coco-subdomains
  cat <<EOF
server {
    listen 443 ssl; listen [::]:443 ssl; http2 on;
    server_name images.$ST;
    ssl_certificate /etc/letsencrypt/live/$ST/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$ST/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    root $L/pictures/images;
    location / { try_files \$uri =404; add_header Access-Control-Allow-Origin "*"; add_header X-Robots-Tag "noindex" always; }
}
# The picture storage: the API wants an https address, so it is asked by name, from this server only.
server {
    listen 443 ssl; http2 on;
    server_name objects.$ST;
    ssl_certificate /etc/letsencrypt/live/$ST/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$ST/privkey.pem;
    allow 127.0.0.1; deny all;
    location / { proxy_pass http://127.0.0.1:8197; proxy_set_header Host \$host; }
}
EOF
} > $N/sites-available/coco-staging
grep -q " objects.$ST" /etc/hosts || echo "127.0.0.1 objects.$ST" >> /etc/hosts
ln -sf $N/sites-available/coco-staging $N/sites-enabled/coco-staging
# A mistake here must never stay in the live nginx's way: the site and its settings are switched off again.
nginx -t || { mv $N/sites-enabled/coco-staging $N/sites-available/coco-staging.failed; mv $N/conf.d/coco-staging-http.conf $N/conf.d/coco-staging-http.conf.failed; exit 1; }
systemctl reload nginx
echo "staging runs release $(cat /opt/coco-staging/RELEASE) at https://dashboard.$ST"
