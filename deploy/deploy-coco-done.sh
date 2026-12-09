#!/bin/bash
# Build CoCo Done on this machine and upload it to the server. Run from D:/koko with Git Bash.
set -euo pipefail
export PATH="$PATH:/c/Program Files/Go/bin"
SSH=(ssh -F "D:/koko/.access/ssh_config" koko-vps)
(cd services/coco-done && GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o ../../.build/coco-done .)
"${SSH[@]}" 'cat > /opt/coco/bin/coco-done.new && chmod 755 /opt/coco/bin/coco-done.new' < .build/coco-done
"${SSH[@]}" 'sudo -n tee /etc/systemd/system/coco-done.service >/dev/null' < deploy/coco-done.service
"${SSH[@]}" 'set -e
sudo -n grep -q "^WA_TOKEN=" /etc/coco/coco.env || echo "WA_TOKEN=$(openssl rand -hex 32)" | sudo -n tee -a /etc/coco/coco.env >/dev/null
sudo -n grep -q "^WA_ADDR=" /etc/coco/coco.env || echo "WA_ADDR=127.0.0.1:8090" | sudo -n tee -a /etc/coco/coco.env >/dev/null
[ -f /opt/coco/bin/coco-done ] && mv -f /opt/coco/bin/coco-done /opt/coco/bin/coco-done.old
mv /opt/coco/bin/coco-done.new /opt/coco/bin/coco-done
sudo -n systemctl daemon-reload
sudo -n systemctl enable coco-done >/dev/null 2>&1
sudo -n systemctl restart coco-done
for i in $(seq 1 20); do curl -fs http://127.0.0.1:8090/healthz >/dev/null && { echo "coco-done is up"; exit 0; }; sleep 1; done
echo "coco-done did not start"; sudo -n journalctl -u coco-done -n 30 --no-pager; exit 1'
