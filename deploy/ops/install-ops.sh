#!/bin/bash
# Installs the backup, restore test and monitor on the server (run once, and again after changing
# anything in deploy/ops). From D:/koko in Git Bash:  bash deploy/ops/install-ops.sh <alert email>
set -euo pipefail
SSH=(ssh -F "D:/koko/.access/ssh_config" coco-vps)
EMAIL="${1:?alert email required}"
case "$EMAIL" in *[!A-Za-z0-9._%+@-]*|*@*@*|@*|*@) echo "not an email address: $EMAIL" >&2; exit 1;; esac

for f in coco-backup.sh coco-restore-test.sh coco-monitor.sh; do
  "${SSH[@]}" "sudo -n tee /usr/local/bin/$f >/dev/null && sudo -n chmod 755 /usr/local/bin/$f" < "deploy/ops/$f"
done

"${SSH[@]}" "sudo -n bash -s" <<EOF
set -e
mkdir -p /var/lib/coco /var/backups/coco
command -v rclone >/dev/null || DEBIAN_FRONTEND=noninteractive apt-get install -y -qq rclone >/dev/null
umask 077
printf 'ALERT_EMAIL=%s\n' '$EMAIL' > /etc/coco/ops.env
grep -E '^MAIL_FROM=' /etc/coco/coco.env >> /etc/coco/ops.env || true

unit() { printf '%s\n' "\$2" > /etc/systemd/system/\$1; }
unit coco-backup.service '[Unit]
Description=coco backup every hour
[Service]
Type=oneshot
ExecStart=/usr/local/bin/coco-backup.sh'
unit coco-backup.timer '[Unit]
Description=coco backup every hour at :30
[Timer]
OnCalendar=*-*-* *:30:00 Africa/Cairo
Persistent=true
[Install]
WantedBy=timers.target'
unit coco-restore-test.service '[Unit]
Description=coco weekly restore test
[Service]
Type=oneshot
ExecStart=/usr/local/bin/coco-restore-test.sh'
unit coco-restore-test.timer '[Unit]
Description=coco restore test every Friday at 04:30 Cairo
[Timer]
OnCalendar=Fri *-*-* 04:30:00 Africa/Cairo
Persistent=true
[Install]
WantedBy=timers.target'
unit coco-monitor.service '[Unit]
Description=coco health monitor
[Service]
Type=oneshot
ExecStart=/usr/local/bin/coco-monitor.sh'
unit coco-monitor.timer '[Unit]
Description=coco health monitor every 5 minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target'

systemctl daemon-reload
systemctl enable --now coco-backup.timer coco-restore-test.timer coco-monitor.timer
# One backup now: the monitor expects one younger than 3 hours.
systemctl start coco-backup.service
EOF
echo "Installed. Timers:"
"${SSH[@]}" "systemctl list-timers 'coco-*' --no-pager"
