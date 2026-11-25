#!/bin/bash
# Build Koko Done on this machine and upload it to the server. Run from D:/koko with Git Bash.
set -euo pipefail
export PATH="$PATH:/c/Program Files/Go/bin"
SSH=(ssh -F "D:/koko/.access/ssh_config" koko-vps)
(cd services/koko-done && GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o ../../.build/koko-done .)
"${SSH[@]}" 'cat > /opt/koko/bin/koko-done.new && chmod 755 /opt/koko/bin/koko-done.new' < .build/koko-done
"${SSH[@]}" 'sudo -n tee /etc/systemd/system/koko-done.service >/dev/null' < deploy/koko-done.service
"${SSH[@]}" 'set -e
sudo -n grep -q "^WA_TOKEN=" /etc/koko/koko.env || echo "WA_TOKEN=$(openssl rand -hex 32)" | sudo -n tee -a /etc/koko/koko.env >/dev/null
sudo -n grep -q "^WA_ADDR=" /etc/koko/koko.env || echo "WA_ADDR=127.0.0.1:8090" | sudo -n tee -a /etc/koko/koko.env >/dev/null
[ -f /opt/koko/bin/koko-done ] && mv -f /opt/koko/bin/koko-done /opt/koko/bin/koko-done.old
mv /opt/koko/bin/koko-done.new /opt/koko/bin/koko-done
sudo -n systemctl daemon-reload
sudo -n systemctl enable koko-done >/dev/null 2>&1
sudo -n systemctl restart koko-done
for i in $(seq 1 20); do curl -fs http://127.0.0.1:8090/healthz >/dev/null && { echo "koko-done is up"; exit 0; }; sleep 1; done
echo "koko-done did not start"; sudo -n journalctl -u koko-done -n 30 --no-pager; exit 1'
