#!/bin/bash
# Installs the backup, restore test and monitor on the server (run once, and again after changing
# anything in deploy/ops). From D:/koko in Git Bash:  bash deploy/ops/install-ops.sh <alert email>
set -euo pipefail
SSH=(ssh -F "D:/koko/.access/ssh_config" koko-vps)
EMAIL="${1:?alert email required}"

for f in koko-backup.sh koko-restore-test.sh koko-monitor.sh; do
  "${SSH[@]}" "sudo -n tee /usr/local/bin/$f >/dev/null && sudo -n chmod 755 /usr/local/bin/$f" < "deploy/ops/$f"
done

"${SSH[@]}" "sudo -n bash -s" <<EOF
set -e
mkdir -p /var/lib/koko /var/backups/koko
command -v rclone >/dev/null || DEBIAN_FRONTEND=noninteractive apt-get install -y -qq rclone >/dev/null
umask 077
printf 'ALERT_EMAIL=%s\n' '$EMAIL' > /etc/koko/ops.env
grep -E '^MAIL_FROM=' /etc/koko/koko.env >> /etc/koko/ops.env || true

unit() { printf '%s\n' "\$2" > /etc/systemd/system/\$1; }
unit koko-backup.service '[Unit]
Description=koko backup every 6 hours
[Service]
Type=oneshot
ExecStart=/usr/local/bin/koko-backup.sh'
unit koko-backup.timer '[Unit]
Description=koko backup at 03:30, 09:30, 15:30, 21:30 Cairo
[Timer]
OnCalendar=*-*-* 03,09,15,21:30:00 Africa/Cairo
Persistent=true
[Install]
WantedBy=timers.target'
unit koko-restore-test.service '[Unit]
Description=koko weekly restore test
[Service]
Type=oneshot
ExecStart=/usr/local/bin/koko-restore-test.sh'
unit koko-restore-test.timer '[Unit]
Description=koko restore test every Friday at 04:30 Cairo
[Timer]
OnCalendar=Fri *-*-* 04:30:00 Africa/Cairo
Persistent=true
[Install]
WantedBy=timers.target'
unit koko-monitor.service '[Unit]
Description=koko health monitor
[Service]
Type=oneshot
ExecStart=/usr/local/bin/koko-monitor.sh'
unit koko-monitor.timer '[Unit]
Description=koko health monitor every 5 minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target'

systemctl daemon-reload
systemctl enable --now koko-backup.timer koko-restore-test.timer koko-monitor.timer
EOF
echo "Installed. Timers:"
"${SSH[@]}" "systemctl list-timers 'koko-*' --no-pager"
