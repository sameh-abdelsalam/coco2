#!/bin/bash
# koko server setup: PostgreSQL, Redis, service user, systemd units, nginx. Safe to re-run.
set -euo pipefail

# --- service user and folders
id koko >/dev/null 2>&1 || useradd --system --home /opt/koko --shell /usr/sbin/nologin koko
install -d -o deploy -g deploy -m 755 /opt/koko /opt/koko/bin /opt/koko/releases
install -d -o root -g koko -m 750 /etc/koko
install -d -o koko -g koko -m 750 /var/lib/koko /var/log/koko
# Certificates of the stores' own domains, written by koko-worker (internal/domains) and read by
# nginx by name; nginx joins the koko group to read them.
install -d -o koko -g koko -m 750 /var/lib/koko/certs
chmod 751 /var/lib/koko
usermod -aG koko www-data
install -d -o deploy -g deploy -m 755 /var/www/koko /var/www/koko/dashboard

# --- secrets (generated once, kept only in /etc/koko/koko.env)
ENV=/etc/koko/koko.env
if [ ! -f "$ENV" ]; then
  DBPASS=$(openssl rand -hex 24); REDISPASS=$(openssl rand -hex 24); APPKEY=$(openssl rand -hex 32)
  cat > "$ENV" <<EOF
APP_ENV=production
APP_ADDR=127.0.0.1:8080
APP_SECRET=$APPKEY
DATABASE_URL=postgres://koko:$DBPASS@127.0.0.1:5432/koko?sslmode=disable
REDIS_URL=redis://:$REDISPASS@127.0.0.1:6379/0
SMTP_HOST=127.0.0.1
SMTP_PORT=25
MAIL_FROM=no-reply@cocoorders.com
MAIL_FROM_NAME=koko
EOF
  chown root:koko "$ENV"; chmod 640 "$ENV"
fi
DBPASS=$(sed -n 's#^DATABASE_URL=postgres://koko:\([^@]*\)@.*#\1#p' "$ENV")
REDISPASS=$(sed -n 's#^REDIS_URL=redis://:\([^@]*\)@.*#\1#p' "$ENV")

# --- PostgreSQL 18
# Sizes follow the machine (quality P02), so a bigger server is used fully by running this again:
# a fifth of the memory for shared_buffers (Redis and the programs share the rest), half for the
# cache estimate, every CPU for parallel work, and room for the API and worker pools
# (internal/db.PoolSize: 4 per CPU each) plus Koko Done and maintenance.
CPUS=$(nproc)
MEM_MB=$(( $(awk '/MemTotal/ {print $2}' /proc/meminfo) / 1024 ))
PG_SHARED_MB=$(( MEM_MB / 5 ))
PG_CACHE_MB=$(( MEM_MB / 2 ))
PG_CONNS=$(( 8 * CPUS + 100 > 200 ? 8 * CPUS + 100 : 200 ))
PG_GATHER=$(( CPUS / 4 > 2 ? CPUS / 4 : 2 ))
cat > /etc/postgresql/18/main/conf.d/10-koko.conf <<EOF
# koko tuning for $CPUS CPUs and $MEM_MB MB of memory (written by deploy/server-setup.sh).
listen_addresses = 'localhost'
max_connections = $PG_CONNS
shared_buffers = ${PG_SHARED_MB}MB
effective_cache_size = ${PG_CACHE_MB}MB
work_mem = 16MB
maintenance_work_mem = 512MB
wal_compression = on
max_wal_size = 4GB
min_wal_size = 1GB
checkpoint_completion_target = 0.9
random_page_cost = 1.1
effective_io_concurrency = 200
max_worker_processes = $CPUS
max_parallel_workers = $CPUS
max_parallel_workers_per_gather = $PG_GATHER
password_encryption = scram-sha-256
shared_preload_libraries = 'pg_stat_statements'
log_min_duration_statement = 500ms
log_lock_waits = on
log_temp_files = 0
idle_in_transaction_session_timeout = 60s
timezone = 'UTC'
EOF
systemctl restart postgresql@18-main
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<EOF
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'koko') THEN
    CREATE ROLE koko LOGIN PASSWORD '$DBPASS';
  ELSE
    ALTER ROLE koko LOGIN PASSWORD '$DBPASS';
  END IF;
END \$\$;
EOF
sudo -u postgres psql -Atc "SELECT 1 FROM pg_database WHERE datname='koko'" | grep -q 1 || \
  sudo -u postgres createdb -O koko -E UTF8 -T template0 koko
sudo -u postgres psql -q -d koko -c "CREATE EXTENSION IF NOT EXISTS pg_stat_statements; CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE EXTENSION IF NOT EXISTS citext; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT ALL ON SCHEMA public TO koko;"

# --- Redis 8: queues and stock must never be evicted, and must survive a restart
mkdir -p /etc/redis/conf.d
cat > /etc/redis/koko.conf <<EOF
# koko settings (included from redis.conf)
bind 127.0.0.1 -::1
protected-mode yes
requirepass $REDISPASS
maxmemory 1gb
maxmemory-policy noeviction
appendonly yes
appendfsync everysec
EOF
chown redis:redis /etc/redis/koko.conf; chmod 640 /etc/redis/koko.conf
grep -q '^include /etc/redis/koko.conf' /etc/redis/redis.conf || echo 'include /etc/redis/koko.conf' >> /etc/redis/redis.conf
systemctl restart redis-server

# --- security updates reboot by themselves only when needed, at 04:15 Cairo
cat > /etc/apt/apt.conf.d/52koko-reboot <<'EOF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-WithUsers "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:15";
EOF

# --- systemd units (enabled only once the binaries are uploaded)
for svc in api worker; do
cat > /etc/systemd/system/koko-$svc.service <<EOF
[Unit]
Description=koko $svc
After=network-online.target postgresql@18-main.service redis-server.service
Wants=network-online.target
ConditionPathExists=/opt/koko/bin/koko-$svc

[Service]
User=koko
Group=koko
EnvironmentFile=/etc/koko/koko.env
ExecStart=/opt/koko/bin/koko-$svc
Restart=always
RestartSec=2
LimitNOFILE=65536
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=/var/lib/koko /var/log/koko
ProtectKernelTunables=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes

[Install]
WantedBy=multi-user.target
EOF
done
# A second API on :8081 behind the same nginx upstream, so a deploy restarts one at a time (no downtime).
sed -e "s|^Description=koko api|Description=koko api (second, :8081)|" -e "s|^ExecStart=/opt/koko/bin/koko-api|ExecStart=/usr/bin/env APP_ADDR=127.0.0.1:8081 /opt/koko/bin/koko-api|" \n  /etc/systemd/system/koko-api.service > /etc/systemd/system/koko-api-b.service
systemctl daemon-reload

# --- nginx
cat > /etc/nginx/conf.d/koko-http.conf <<'EOF'
# koko shared http settings
server_tokens off;
client_max_body_size 20m;
gzip_comp_level 5;
gzip_min_length 1024;
gzip_proxied any;
gzip_types text/css application/javascript application/json image/svg+xml text/plain;
# Many mobile customers in Egypt share one address, so the limit per address is generous; the API
# limits each store's visitors and each store itself (audit A72).
limit_req_zone $binary_remote_addr zone=koko_api:20m rate=100r/s;
limit_req_status 429;
upstream koko_api { server 127.0.0.1:8080; server 127.0.0.1:8081; keepalive 64; }
EOF
# Behind the Cloudflare proxy the visitor's address comes from CF-Connecting-IP, trusted only from
# Cloudflare's own ranges; a direct request keeps its own address.
{ for v in 4 6; do curl -fsS https://www.cloudflare.com/ips-v$v | sed 's/^/set_real_ip_from /;s/$/;/'; echo; done
  echo 'real_ip_header CF-Connecting-IP;'; } | grep -v '^$' > /etc/nginx/conf.d/cloudflare-realip.conf
cat > /etc/nginx/snippets/koko-api.conf <<'EOF'
# Live events (SSE): no buffering, long-lived connection.
location /api/v1/events {
    proxy_pass http://koko_api;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 1h;
}
location /api/ {
    limit_req zone=koko_api burst=200 nodelay;
    proxy_pass http://koko_api;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 60s;
}
location = /healthz { proxy_pass http://koko_api; }
# WhatsApp template buttons (internal/msglinks): /m/<token> answers a redirect.
location /m/ {
    limit_req zone=koko_api burst=30 nodelay;
    proxy_pass http://koko_api;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
# The customer's payment page (internal/paypage), served by the API.
location /pay/ {
    limit_req zone=koko_api burst=30 nodelay;
    proxy_pass http://koko_api;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
EOF
cat > /etc/nginx/snippets/koko-headers.conf <<'EOF'
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header X-Frame-Options "DENY" always;
# No page may be framed, change its base address or load plugins; scripts are not limited here,
# because the store loads the merchant's ad pixels and themes (2026-12-03, quality S03).
add_header Content-Security-Policy "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" always;
# Camera, microphone, location, payment and USB are never used by koko pages.
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;
EOF
cat > /etc/nginx/sites-available/koko <<'EOF'
server {
    listen 80; listen [::]:80;
    server_name cocoorders.com www.cocoorders.com dashboard.cocoorders.com;
    location /.well-known/acme-challenge/ { root /var/www/html; }
    location / { return 301 https://$host$request_uri; }
}
# Central API (storefronts and integrations use cocoorders.com/api/), koko's intro page at /,
# and the one platform store for every merchant at /store/<slug>/ (deploy/deploy-storefront.sh).
server {
    listen 443 ssl; listen [::]:443 ssl; http2 on;
    server_name cocoorders.com www.cocoorders.com;
    ssl_certificate /etc/letsencrypt/live/cocoorders.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/cocoorders.com/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    include /etc/nginx/snippets/koko-headers.conf;
    include /etc/nginx/snippets/koko-api.conf;
    root /var/www/koko/web;
    location ^~ /store/assets/ { expires 1y; add_header Cache-Control "public, immutable"; include /etc/nginx/snippets/koko-headers.conf; }
    # Store pages ask the API first (internal/domains/gate.go): a store with an active domain answers a
    # permanent 301 to the same page on its domain (keeps its Google ranking); others get index.html.
    location ^~ /store/ {
        # Each store's sitemap at /store/<slug>/sitemap.xml (internal/seo).
        location ~ ^/store/[a-z0-9-]+/sitemap.xml$ { rewrite ^ /seo/sitemap.xml break; proxy_pass http://koko_api; proxy_set_header Host $host; proxy_set_header X-Original-URI $request_uri; }
        try_files $uri @store_page;
        include /etc/nginx/snippets/koko-headers.conf;
    }
    # robots.txt and the sitemap index of the stores (internal/seo).
    location = /robots.txt { rewrite ^ /seo/robots.txt break; proxy_pass http://koko_api; proxy_set_header Host $host; }
    location = /sitemap.xml { rewrite ^ /seo/sitemap.xml break; proxy_pass http://koko_api; proxy_set_header Host $host; proxy_set_header X-Original-URI $request_uri; }
    location @store_page {
        rewrite ^ /store-gate break;
        proxy_pass http://koko_api;
        proxy_set_header Host $host;
        proxy_set_header X-Original-URI $request_uri;
        proxy_pass_request_body off;
        proxy_set_header Content-Length "";
    }
    location = /_koko_store_index { internal; default_type text/html; alias /var/www/koko/web/store/index.html; add_header Cache-Control "no-cache"; include /etc/nginx/snippets/koko-headers.conf; }
    location = / { try_files /index.html =404; add_header Cache-Control "no-cache"; include /etc/nginx/snippets/koko-headers.conf; }
    location = /privacy { try_files /privacy.html /index.html =404; add_header Cache-Control "no-cache"; include /etc/nginx/snippets/koko-headers.conf; }
    location = /terms { try_files /terms.html /index.html =404; add_header Cache-Control "no-cache"; include /etc/nginx/snippets/koko-headers.conf; }
    location = /refund { try_files /refund.html /index.html =404; add_header Cache-Control "no-cache"; include /etc/nginx/snippets/koko-headers.conf; }
    location = /data-deletion { try_files /data-deletion.html /index.html =404; add_header Cache-Control "no-cache"; include /etc/nginx/snippets/koko-headers.conf; }
    # The platform admin panel at a secret path, kept on the server only, never in git:
    # location ^~ /<secret>/ { alias /var/www/koko/platform/; index platform.html; add_header Cache-Control "no-cache"; include /etc/nginx/snippets/koko-headers.conf; }
    include /etc/nginx/snippets/koko-platform*.conf;
    location / { return 404; }
}
# Merchant dashboard (static Vite build) + the same API
server {
    listen 443 ssl; listen [::]:443 ssl; http2 on;
    server_name dashboard.cocoorders.com;
    ssl_certificate /etc/letsencrypt/live/dashboard.cocoorders.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/dashboard.cocoorders.com/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    include /etc/nginx/snippets/koko-headers.conf;
    include /etc/nginx/snippets/koko-api.conf;
    root /var/www/koko/dashboard;
    location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; include /etc/nginx/snippets/koko-headers.conf; }
    location / { try_files $uri /index.html =404; add_header Cache-Control "no-cache"; include /etc/nginx/snippets/koko-headers.conf; }
}
EOF
# Stores on their own domains (custom domains, 2026-11-28). Any host that is not one of koko's own
# lands here: port 80 answers Let's Encrypt's check through the API and sends the rest to https;
# port 443 reads the certificate named after the host from /var/lib/koko/certs (written by
# koko-worker, no reload needed) and serves the same store build at the root of the domain.
cat > /etc/nginx/sites-available/koko-domains <<'EOF'
server {
    listen 80 default_server; listen [::]:80 default_server;
    server_name _;
    location /.well-known/acme-challenge/ { proxy_pass http://koko_api; proxy_set_header Host $host; }
    location / { return 301 https://$host$request_uri; }
}
server {
    listen 443 ssl default_server; listen [::]:443 ssl default_server; http2 on;
    server_name _;
    ssl_certificate /var/lib/koko/certs/$ssl_server_name.crt;
    ssl_certificate_key /var/lib/koko/certs/$ssl_server_name.key;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    include /etc/nginx/snippets/koko-headers.conf;
    include /etc/nginx/snippets/koko-api.conf;
    root /var/www/koko/web;
    location ^~ /store/assets/ { expires 1y; add_header Cache-Control "public, immutable"; include /etc/nginx/snippets/koko-headers.conf; }
    location = /robots.txt { rewrite ^ /seo/robots.txt break; proxy_pass http://koko_api; proxy_set_header Host $host; }
    location = /sitemap.xml { rewrite ^ /seo/sitemap.xml break; proxy_pass http://koko_api; proxy_set_header Host $host; proxy_set_header X-Original-URI $request_uri; }
    location ^~ /store/ { try_files $uri =404; include /etc/nginx/snippets/koko-headers.conf; }
    location / { try_files /store/index.html =404; add_header Cache-Control "no-cache"; include /etc/nginx/snippets/koko-headers.conf; }
}
EOF
ln -sf /etc/nginx/sites-available/koko-domains /etc/nginx/sites-enabled/koko-domains
rm -f /etc/nginx/sites-enabled/default
sed -i 's/^\(\s*server_tokens build;.*\)$/\t# server_tokens set in conf.d\/koko-http.conf/' /etc/nginx/nginx.conf
nginx -t
systemctl reload nginx
systemctl enable --now certbot.timer >/dev/null 2>&1 || true
echo SETUP_OK
