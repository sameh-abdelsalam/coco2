#!/bin/bash
# Checks koko every 5 minutes (koko-monitor.timer) and emails the owner when something breaks and
# again when it recovers; never more than one mail per problem. Mail goes through the server's own
# Postfix (the same one that sends sign-up codes). The address is ALERT_EMAIL in /etc/koko/ops.env.
set -uo pipefail
source /etc/koko/ops.env
STATE=/var/lib/koko/monitor
mkdir -p "$STATE"
now=$(date -u +%s)
age() { [ -f "$1" ] && echo $(( now - $(tail -1 "$1") )) || echo 999999999; }

problems=()
# A service counts as down only if it still fails 30 s later, so a deploy restart (a few seconds)
# never sends a false alarm (2026-11-30).
up() { "$@" || { sleep 30; "$@"; }; }
up curl -fs -m 10 -o /dev/null http://127.0.0.1:8080/healthz || problems+=("الـ API لا يستجيب (koko-api)")
up curl -fs -m 10 -o /dev/null http://127.0.0.1:8081/healthz || problems+=("النسخة الثانية من الـ API لا تستجيب (koko-api-b)")
up systemctl is-active --quiet koko-worker || problems+=("خدمة المهام متوقفة (koko-worker)")
# koko-done is parked (2026-12-08): checked only while enabled.
! systemctl -q is-enabled koko-done 2>/dev/null || up curl -fs -m 10 -o /dev/null http://127.0.0.1:8090/healthz || problems+=("خدمة واتساب لا تستجيب (koko-done)")
systemctl is-active --quiet postgresql@18-main || problems+=("قاعدة البيانات متوقفة (PostgreSQL)")
systemctl is-active --quiet redis-server || problems+=("Redis متوقف")
curl -fs -m 15 -o /dev/null https://cocoorders.com/ || problems+=("الموقع لا يفتح من الخارج (cocoorders.com)")
disk=$(df --output=pcent / | tail -1 | tr -dc 0-9)
[ "$disk" -lt 85 ] || problems+=("مساحة القرص ممتلئة بنسبة $disk%")
[ "$(age /var/backups/koko/LAST_OK)" -lt 93600 ] || problems+=("لم تنجح نسخة احتياطية منذ أكثر من 26 ساعة")
[ "$(age /var/backups/koko/LAST_RESTORE_OK)" -lt 691200 ] || problems+=("لم تنجح تجربة استرجاع النسخة منذ أكثر من 8 أيام")
# Only once the off-server copy is set up (rclone remote koko-offsite).
if [ -f /root/.config/rclone/rclone.conf ]; then
  [ "$(age /var/backups/koko/LAST_OFFSITE)" -lt 93600 ] || problems+=("لم تُرفع نسخة إلى التخزين الخارجي (Cloudflare R2) منذ أكثر من 26 ساعة")
fi

send() {
  printf 'To: %s\nFrom: koko <%s>\nSubject: %s\nContent-Type: text/plain; charset=UTF-8\n\n%s\n' \
    "$ALERT_EMAIL" "${MAIL_FROM:-alerts@cocoorders.com}" "$1" "$2" | /usr/sbin/sendmail -t
}

body=$(printf '%s\n' "${problems[@]:-}")
if [ ${#problems[@]} -gt 0 ]; then
  if [ "$(cat "$STATE/last" 2>/dev/null)" != "$body" ]; then
    send "koko: تنبيه من السيرفر" "$(printf 'المشاكل الحالية:\n%s\n\nالوقت: %s UTC' "$body" "$(date -u '+%F %T')")"
    printf '%s' "$body" > "$STATE/last"
  fi
elif [ -s "$STATE/last" ]; then
  send "koko: عاد كل شيء للعمل" "كل الفحوصات سليمة الآن. الوقت: $(date -u '+%F %T') UTC"
  : > "$STATE/last"
fi
exit 0
