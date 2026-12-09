#!/usr/bin/env bash
# Opens every store at <slug>.<BASE> (2026-12-09): one wildcard certificate by Cloudflare DNS check
# (certbot renews it by itself) and an nginx site that serves the store build for any subdomain.
# Needs /etc/letsencrypt/cloudflare.ini (mode 600, a token that may only edit this zone's DNS)
# and the DNS record "*" -> the server (DNS only). Run as root: bash add-subdomains.sh cocoorders.com
set -euo pipefail
BASE="${1:?base domain}"
INI=/etc/letsencrypt/cloudflare.ini
[ -f "$INI" ] || { echo "missing $INI"; exit 1; }
chmod 600 "$INI"

certbot certonly -n --agree-tos --register-unsafely-without-email --dns-cloudflare \
  --dns-cloudflare-credentials "$INI" --dns-cloudflare-propagation-seconds 30 \
  --cert-name "wild.$BASE" -d "*.$BASE" --deploy-hook "systemctl reload nginx"

cat > /etc/nginx/sites-available/coco-subdomains <<EOF
# Every store at <slug>.$BASE (deploy/ops/add-subdomains.sh). Named hosts (dashboard, www) keep
# their own sites: an exact name wins over this wildcard.
server {
    listen 443 ssl; listen [::]:443 ssl; http2 on;
    server_name *.$BASE;
    ssl_certificate /etc/letsencrypt/live/wild.$BASE/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/wild.$BASE/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    include /etc/nginx/snippets/coco-headers.conf;
    include /etc/nginx/snippets/coco-api.conf;
    root /var/www/coco/web;
    location ^~ /store/assets/ { expires 1y; add_header Cache-Control "public, immutable"; include /etc/nginx/snippets/coco-headers.conf; }
    location = /robots.txt { rewrite ^ /seo/robots.txt break; proxy_pass http://coco_api; proxy_set_header Host \$host; }
    location = /sitemap.xml { rewrite ^ /seo/sitemap.xml break; proxy_pass http://coco_api; proxy_set_header Host \$host; proxy_set_header X-Original-URI \$request_uri; }
    location ^~ /store/ { try_files \$uri =404; include /etc/nginx/snippets/coco-headers.conf; }
    # Store pages: the API writes the page head (title, description, preview, JSON-LD); the plain file if the API is down.
    location / { rewrite ^ /seo/page break; proxy_pass http://coco_api; proxy_set_header Host \$host; proxy_set_header X-Original-URI \$request_uri; proxy_intercept_errors on; error_page 500 502 503 504 = @store_file; include /etc/nginx/snippets/coco-headers.conf; }
    location @store_file { try_files /store/index.html =404; add_header Cache-Control "no-cache"; include /etc/nginx/snippets/coco-headers.conf; }
}
EOF
ln -sf /etc/nginx/sites-available/coco-subdomains /etc/nginx/sites-enabled/coco-subdomains
nginx -t && systemctl reload nginx
echo "subdomains on for *.$BASE"
