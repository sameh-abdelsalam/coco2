#!/bin/bash
# Checks coco every 5 minutes (coco-monitor.timer) and emails the owner when something breaks and
# again when it recovers; never more than one mail per problem. Mail goes through the server's own
# Postfix (the same one that sends sign-up codes). The address is ALERT_EMAIL in /etc/coco/ops.env.
set -uo pipefail
source /etc/coco/ops.env
STATE=/var/lib/coco/monitor
mkdir -p "$STATE"
now=$(date -u +%s)
age() { local v; v=$(tail -1 "$1" 2>/dev/null); case "$v" in (*[!0-9]*|"") echo 999999999;; (*) echo $(( now - v ));; esac; }

problems=()
# A service counts as down only if it still fails 30 s later, so a deploy restart (a few seconds)
# never sends a false alarm (2026-11-30). The site from outside too: one cut on the way to Cloudflare
# mailed "the site is down" (2026-12-30); why it failed is in the journal (curl -S).
up() { "$@" || { sleep 30; "$@"; }; }
up curl -fs -m 10 -o /dev/null http://127.0.0.1:8080/healthz || problems+=("الـ API لا يستجيب (coco-api)")
! systemctl -q is-enabled coco-api-b 2>/dev/null || up curl -fs -m 10 -o /dev/null http://127.0.0.1:8081/healthz || problems+=("النسخة الثانية من الـ API لا تستجيب (coco-api-b)")
up systemctl is-active --quiet coco-worker || problems+=("خدمة المهام متوقفة (coco-worker)")
! systemctl -q is-enabled coco-worker-b 2>/dev/null || up systemctl is-active --quiet coco-worker-b || problems+=("خدمة المهام الثانية متوقفة (coco-worker-b)")
! systemctl -q is-enabled coco-pay 2>/dev/null || up curl -fs -m 10 -o /dev/null http://127.0.0.1:8100/healthz || problems+=("خدمة كوكو باي لا تستجيب (coco-pay)")
! systemctl -q is-enabled coco-pay-b 2>/dev/null || up curl -fs -m 10 -o /dev/null http://127.0.0.1:8101/healthz || problems+=("النسخة الثانية من كوكو باي لا تستجيب (coco-pay-b)")
# coco-done is parked (2026-12-08): checked only while enabled.
! systemctl -q is-enabled coco-done 2>/dev/null || up curl -fs -m 10 -o /dev/null http://127.0.0.1:8090/healthz || problems+=("خدمة واتساب لا تستجيب (coco-done)")
systemctl is-active --quiet postgresql@18-main || problems+=("قاعدة البيانات متوقفة (PostgreSQL)")
systemctl is-active --quiet redis-server || problems+=("Redis متوقف")
up curl -fsS -m 15 -o /dev/null https://cocoorders.com/ || problems+=("الموقع لا يفتح من الخارج (cocoorders.com)")
# Load and capacity (PLAN_realtime C10, 2026-12-10): each warns before the server stops answering.
memfree=$(awk '/MemTotal/{t=$2} /MemAvailable/{a=$2} END{print int(a*100/t)}' /proc/meminfo)
[ "$memfree" -ge 10 ] || problems+=("الذاكرة المتاحة $memfree% فقط")
load=$(awk '{print int($3)}' /proc/loadavg)
[ "$load" -le $(( $(nproc) * 2 )) ] || problems+=("ضغط المعالج مرتفع منذ 15 دقيقة (load $load)")
conns=$(sudo -u postgres psql -tAc "SELECT count(*) * 100 / current_setting('max_connections')::int FROM pg_stat_activity" 2>/dev/null || echo fail)
[ "$conns" != fail ] && [ "${conns:-0}" -lt 80 ] || problems+=("اتصالات قاعدة البيانات $conns% من الحد")
rpass=$(awk '/^requirepass /{print $2}' /etc/redis/coco.conf 2>/dev/null)
rmem=$(redis-cli -a "$rpass" --no-auth-warning info memory 2>/dev/null | awk -F: '/^used_memory:/{u=$2} /^maxmemory:/{m=$2} END{if(m>0) print int(u*100/m); else print 0}')
[ "${rmem:-0}" -lt 80 ] || problems+=("ذاكرة Redis $rmem% من الحد")
# Server errors in the last 5000 requests: more than 50 and over 5% means something fails.
read -r total errs < <(tail -n 5000 /var/log/nginx/access.log | awk '{n++; if($9 ~ /^5/) e++} END{print n+0, e+0}')
[ "$errs" -le 50 ] || [ $(( errs * 100 / (total > 0 ? total : 1) )) -le 5 ] || problems+=("أخطاء من السيرفر: $errs من آخر $total طلب")
# A job that keeps failing (messages, webhooks, sweeps) answers no visitor, so only the services' own
# log tells it: the same error in at least 5 of the last hour's 10-minute slots (2026-12-25), so a
# burst is not a problem and a job run every 5 minutes is seen. Not seen: jobs that run every few
# hours. A message Meta refuses is the store's matter, shown in its own log.
stuck=$(journalctl -u coco-api -u coco-api-b -u coco-worker -u coco-worker-b -u coco-pay -u coco-pay-b --since '1 hour ago' --no-pager -o cat 2>/dev/null |
  grep '"level":"ERROR"' | grep -v '"msg":"whatsapp official send failed"' |
  sed -nE 's/^\{"time":"([0-9-]+T[0-9]+:[0-9]).*"msg":"([^"]*)".*/\1\t\2/p' | sort -u | cut -f2 | sort | uniq -c | awk '$1 >= 5 {sub(/^ *[0-9]+ /, ""); print}' | paste -sd, -)
[ -z "$stuck" ] || problems+=("خطأ متكرر منذ ساعة في خدمات المنصة: $stuck")
# Waves of suspect orders in several stores at once (orders/flood.go rings one bell an hour per store).
waves=$(sudo -u postgres psql -d coco -tAc "SELECT count(DISTINCT tenant_id) FROM notifications WHERE ref LIKE 'flood:%' AND created_at > now() - interval '1 hour'" 2>/dev/null || echo 0)
[ "${waves:-0}" -lt 3 ] || problems+=("موجات طلبات غير معتادة في $waves متاجر خلال ساعة")
disk=$(df --output=pcent / | tail -1 | tr -dc 0-9)
[ "$disk" -lt 85 ] || problems+=("مساحة القرص ممتلئة بنسبة $disk%")
[ "$(age /var/backups/coco/LAST_OK)" -lt 10800 ] || problems+=("لم تنجح نسخة احتياطية منذ أكثر من 3 ساعات")
[ "$(age /var/backups/coco/LAST_RESTORE_OK)" -lt 691200 ] || problems+=("لم تنجح تجربة استرجاع النسخة منذ أكثر من 8 أيام")
# The certificates as nginx really serves them (a renewed file it never loaded shows here too):
# renewal starts 30 days before the end, so under 14 days it is stuck.
for h in cocoorders.com dashboard.cocoorders.com store.cocoorders.com; do
  echo | timeout 10 openssl s_client -connect 127.0.0.1:443 -servername "$h" 2>/dev/null | openssl x509 -noout -checkend 1209600 >/dev/null 2>&1 ||
    problems+=("شهادة الأمان تنتهي خلال أقل من أسبوعين ($h)")
done
# Only once the off-server copy is set up (rclone remote coco-offsite).
if [ -f /root/.config/rclone/rclone.conf ]; then
  [ "$(age /var/backups/coco/LAST_OFFSITE)" -lt 10800 ] || problems+=("لم تُرفع نسخة إلى التخزين الخارجي (Cloudflare R2) منذ أكثر من 3 ساعات")
fi

send() {
  printf 'To: %s\nFrom: coco <%s>\nSubject: %s\nContent-Type: text/plain; charset=UTF-8\n\n%s\n' \
    "$ALERT_EMAIL" "${MAIL_FROM:-alerts@cocoorders.com}" "$1" "$2" | /usr/sbin/sendmail -t
}

body=$(printf '%s\n' "${problems[@]:-}")
# Dedupe on the problem kinds, not the changing numbers inside them (disk 86% -> 87%
# is the same problem, not a new mail every 5 minutes).
key=$(printf '%s' "$body" | tr -d '0-9')
if [ ${#problems[@]} -gt 0 ]; then
  if [ "$(cat "$STATE/last" 2>/dev/null)" != "$key" ]; then
    # State is saved only after the mail actually leaves, so a sendmail failure
    # retries next run instead of swallowing the alert for ever.
    if send "coco: تنبيه من السيرفر" "$(printf 'المشاكل الحالية:\n%s\n\nالوقت: %s UTC' "$body" "$(date -u '+%F %T')")"; then
      printf '%s' "$key" > "$STATE/last"
    fi
  fi
elif [ -s "$STATE/last" ]; then
  if send "coco: عاد كل شيء للعمل" "كل الفحوصات سليمة الآن. الوقت: $(date -u '+%F %T') UTC"; then
    : > "$STATE/last"
  fi
fi
exit 0
