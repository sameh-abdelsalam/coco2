#!/usr/bin/env bash
# One-time server step (owner, 2026-12-09): a second API (koko-api-b on :8081) behind the same nginx
# upstream, so a release restarts one API at a time and the site never goes down. Safe to run again.
# Run from D:/koko in PowerShell:
#   Get-Content deploy/ops/add-api-b.sh | ssh -F "D:/koko/.access/ssh_config" koko-vps "sudo bash -s"
set -euo pipefail

if ! systemctl cat koko-api-b >/dev/null 2>&1; then
  sed -e 's|^Description=koko api|Description=koko api (second, :8081)|' \
    -e 's|^ExecStart=/opt/koko/bin/koko-api|ExecStart=/usr/bin/env APP_ADDR=127.0.0.1:8081 /opt/koko/bin/koko-api|' \
    /etc/systemd/system/koko-api.service > /etc/systemd/system/koko-api-b.service
  systemctl daemon-reload
fi
systemctl enable --now koko-api-b >/dev/null 2>&1
for _ in $(seq 1 30); do curl -fs http://127.0.0.1:8081/healthz >/dev/null && break; sleep 1; done
curl -fs http://127.0.0.1:8081/healthz >/dev/null || { echo "koko-api-b did not start"; journalctl -u koko-api-b -n 40 --no-pager; exit 1; }

# nginx: add :8081 to the upstream only once it answers; a failed check puts the old file back.
N=/etc/nginx/conf.d/koko-http.conf
if ! grep -q '127.0.0.1:8081' "$N"; then
  cp "$N" /root/koko-http.conf.bak-before-api-b
  sed -i 's|server 127.0.0.1:8080; keepalive|server 127.0.0.1:8080; server 127.0.0.1:8081; keepalive|' "$N"
  if nginx -t >/dev/null 2>&1; then
    systemctl reload nginx
  else
    cp /root/koko-http.conf.bak-before-api-b "$N"
    echo "nginx check failed: upstream left as it was"
    exit 1
  fi
fi
echo "koko-api-b is up and in nginx"
