#!/bin/bash
# Load test on the real server (owner, 2027-01-02: every measurement is taken there), against a copy
# of the live release with a throwaway database of fake stores. Nothing of the live platform is read
# or written, nothing leaves the server (IPAddressDeny), and a guard stops the load when the live site
# answers slowly or memory or disk runs low. As root, with seed.sql, top.sql, deploy/staging/standins.py
# and the coco-loadtest program (in the files of a loadtest.yml run) beside it:
#   bash on-server.sh start              copies, database, fake stores (some minutes)
#   bash on-server.sh run <mix> <at once> <seconds>     mix: store, admin, all, probe
#   bash on-server.sh life <people:time,...> [faults]   people who browse and buy; faults breaks the copy's parts meanwhile
#   bash on-server.sh attack           the break-in tries of tools/attack/tries.sh (beside it)
#   bash on-server.sh pay              CoCo Pay: its own tests and its load (coco-pay-tests beside it), on a database of its own
#   bash on-server.sh stop               everything it made is removed
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
L=/var/lib/coco-load; BIN=${BIN:-/opt/coco/bin} # BIN: programs not live yet, from the files of a loadtest.yml run
 U="api api-b worker worker-b redis standins nginx"
sql() { (cd /; sudo -u postgres psql -v ON_ERROR_STOP=1 "$@"); }
# The live services weigh more, so they are served first when the processors are full.
unit() { local n=$1 user=$2; shift 2; systemd-run -q --collect --unit="coco-load-$n" --slice=coco-load.slice -p User="$user" \
  -p IPAddressDeny=any -p IPAddressAllow=localhost -p LimitNOFILE=65536 -p NoNewPrivileges=yes -p CPUWeight=50 -p MemoryMax=3G "$@"; }
serve() { unit "$1" coco-staging -p Restart=always -p RestartSec=2 "${@:2}"; }
cpu() { awk '/^usage_usec/{print int($2/1000)}' "/sys/fs/cgroup$(systemctl show "$1" -p ControlGroup --value)/cpu.stat" 2>/dev/null || echo 0; }

stop() {
  for u in run faults $U; do systemctl stop "coco-load-$u" 2>/dev/null || true; done
  sql -qc 'DROP DATABASE IF EXISTS coco_load WITH (FORCE)'
  sql -qc 'DROP ROLE IF EXISTS coco_load_tool' -c 'DROP ROLE IF EXISTS coco_load'
  rm -rf "$L"
}

start() {
  [ "$(df --output=avail -BG / | tail -1 | tr -dc 0-9)" -ge 30 ] || { echo "less than 30 GB free"; exit 1; }
  stop
  install -d -o coco-staging -g coco-staging -m 755 "$L" "$L"/{out,pictures,certs,redis}
  install -m 755 "$BIN/coco-api" "$BIN/coco-worker" "$HERE/coco-loadtest" "$L/"
  sed -e 's#/var/lib/coco-staging#/var/lib/coco-load#; s/8196/8296/; s/8197/8297/; s/1025/1125/' \
    -e 's#^\( *\)mid = f"wamid.*#\1if row.get("to"): open("/var/lib/coco-load/out/sent.txt", "a").write(f"{row[\x27to\x27]} {row.get(\x27template\x27, {}).get(\x27name\x27)}\\n")\n&#' "$HERE/standins.py" > "$L/standins.py"
  local pass; pass=$(openssl rand -hex 24)
  install -o root -g coco-staging -m 640 /dev/null "$L/env"
  cat > "$L/env" <<ENV
APP_ENV=production
APP_ADDR=127.0.0.1:8280
APP_SECRET=$(openssl rand -hex 32)
BASE_DOMAIN=coco-load.test
DATABASE_URL=postgres://coco_load:$pass@127.0.0.1:5432/coco_load?sslmode=disable
REDIS_URL=redis://127.0.0.1:6579/0
SMTP_HOST=127.0.0.1
SMTP_PORT=1125
CERT_DIR=$L/certs
META_APP_SECRET=$(openssl rand -hex 24)
META_SYSTEM_TOKEN=load-stand-in
PLATFORM_WA_GRAPH_URL=http://127.0.0.1:8296
ENV
  # The pools of the live set-up (two APIs, two workers, 24 each) and a little over.
  sql -qc "CREATE ROLE coco_load LOGIN PASSWORD '$pass' CONNECTION LIMIT 100" -c 'CREATE DATABASE coco_load OWNER coco_load'
  tool_role
  sql -qd coco_load -c 'CREATE EXTENSION pg_stat_statements; CREATE EXTENSION pg_trgm; CREATE EXTENSION pgcrypto; CREATE EXTENSION citext; REVOKE CONNECT ON DATABASE coco_load FROM PUBLIC'
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=coco-load.test -keyout "$L/key" -out "$L/crt" 2>/dev/null
  chown coco-staging "$L/key"
  # 8290: plain, for the raw load. 8291: https with the live rules and limits for each visitor, for the people.
  cat > "$L/nginx.conf" <<NGINX
worker_processes auto; worker_rlimit_nofile 65536; pid $L/nginx.pid; error_log $L/nginx.log; daemon off;
events { worker_connections 8192; }
http { access_log off; client_body_temp_path $L/b; proxy_temp_path $L/p; fastcgi_temp_path $L/f; uwsgi_temp_path $L/u; scgi_temp_path $L/s;
  $(grep -E '^limit_req' /etc/nginx/conf.d/coco-http.conf)
  upstream coco_api { server 127.0.0.1:8280 max_fails=0; server 127.0.0.1:8281 max_fails=0; keepalive 64; }
  server { listen 127.0.0.1:8290; location / { proxy_pass http://coco_api; proxy_http_version 1.1; proxy_set_header Connection ""; proxy_set_header Host \$host; } }
  server { listen 127.0.0.1:8291 ssl backlog=4096; http2 on; ssl_certificate $L/crt; ssl_certificate_key $L/key; include /etc/nginx/snippets/coco-api.conf; } }
NGINX
  serve redis /usr/bin/redis-server --bind 127.0.0.1 --port 6579 --dir "$L/redis" --appendonly yes --maxmemory 512mb
  serve standins /usr/bin/python3 -I "$L/standins.py"
  sleep 1
  serve api -p EnvironmentFile="$L/env" "$L/coco-api"
  wait_for 8280
  serve api-b -p EnvironmentFile="$L/env" /usr/bin/env APP_ADDR=127.0.0.1:8281 "$L/coco-api"
  wait_for 8281
  serve nginx /usr/sbin/nginx -c "$L/nginx.conf"
  sql -qd coco_load -v stores="${STORES:-1000}" -v big="${BIG:-5}" -v big_orders="${BIG_ORDERS:-200000}" -v small_orders=300 -v big_products=10000 -v small_products=60 < "$HERE/seed.sql"
  sql -qd coco_load -c 'VACUUM ANALYZE'
  serve worker -p EnvironmentFile="$L/env" "$L/coco-worker"
  serve worker-b -p EnvironmentFile="$L/env" "$L/coco-worker"
  sql -Atd coco_load -c "SELECT 'ready: ' || (SELECT count(*) FROM orders) || ' orders, ' || pg_size_pretty(pg_database_size('coco_load'))"
}
# The test program reads every fake store, so it passes the row rules; it owns nothing else.
tool_role() {
  local pass; pass=$(openssl rand -hex 24)
  sql -qc "CREATE ROLE coco_load_tool LOGIN BYPASSRLS PASSWORD '$pass' CONNECTION LIMIT 20 IN ROLE coco_load"
  echo "postgres://coco_load_tool:$pass@127.0.0.1:5432/coco_load?sslmode=disable" > "$L/tool"; chmod 600 "$L/tool"
}
wait_for() { for _ in $(seq 1 120); do curl -fs "http://127.0.0.1:$1/healthz" >/dev/null && return; sleep 0.5; done; journalctl -u 'coco-load-api*' -n 30 --no-pager -o cat; exit 1; }

# As faults.sh, on the copy's own parts only. PostgreSQL itself is the live one: here it refuses the copy and cuts its connections.
faults() {
  local f=$L/faults.txt
  step() { local n=$1; echo "$(date +%s) start $n" >> "$f"; "$2"; echo "$(date +%s) end $n" >> "$f"; sleep 30; }
  one() { systemctl kill -s KILL coco-load-api; }
  both() { systemctl kill -s KILL coco-load-api coco-load-api-b; sleep 3; }
  workers() { systemctl kill -s KILL coco-load-worker coco-load-worker-b; }
  cut() { sql -qc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = 'coco_load'" >/dev/null; }
  away() { sql -qc 'ALTER ROLE coco_load NOLOGIN'; cut; systemctl restart --no-block coco-load-api coco-load-api-b coco-load-worker coco-load-worker-b; sleep 30; sql -qc 'ALTER ROLE coco_load LOGIN'; }
  redis() { systemctl kill -s STOP coco-load-redis; sleep 20; systemctl kill -s CONT coco-load-redis; }
  redis_dies() { systemctl kill -s KILL coco-load-redis; }
  meta() { systemctl kill -s STOP coco-load-standins; sleep 30; systemctl kill -s CONT coco-load-standins; }
  : > "$f"; chmod 644 "$f"; sleep 60
  step "one API killed" one; step "both APIs killed together" both; step "both workers killed" workers
  step "every database connection cut" cut; step "database away 30 s, all restarted" away
  step "Redis killed" redis_dies; step "Redis stands still 20 s" redis; step "Meta does not answer 30 s" meta
}

run() {
  local mix=$1 args before=() after=() names=(postgresql@18-main coco-load-api coco-load-api-b coco-load-worker coco-load-worker-b coco-load-redis coco-load-nginx coco-load-run)
  case "$mix" in
    probe) args=(-base http://127.0.0.1:8290/api/v1 -probe) ;;
    life) args=(-base https://127.0.0.1:8291/api/v1 -keys 40 -life "$2" -sent "$L/out/sent.txt"); [ -z "${3:-}" ] || args+=(-faults "$L/faults.txt") ;;
    *) args=(-base http://127.0.0.1:8290/api/v1 -c "$2" -d "${3}s" -mix "$mix") ;;
  esac
  sql -qAtd coco_load -c "SELECT pg_stat_statements_reset(0, (SELECT oid FROM pg_database WHERE datname = 'coco_load'), 0)" >/dev/null
  for n in "${names[@]}"; do before+=("$(cpu "$n")"); done
  local began; began=$(date +%s%3N)
  : > "$L/result.txt"; chown coco-staging "$L/result.txt"
  unit run coco-staging -p EnvironmentFile="$L/env" -p StandardOutput=append:"$L/result.txt" -p StandardError=append:"$L/result.txt" \
    "$L/coco-loadtest" -db "$(cat "$L/tool")" "${args[@]}"
  [ "$mix" != life ] || [ -z "${3:-}" ] || { faults & }
  local slow=0 worst=0 t used=0
  while systemctl -q is-active coco-load-run; do
    used=$(cpu coco-load-run)
    t=$(curl -s -m 5 -o /dev/null -w '%{http_code} %{time_total}' http://127.0.0.1:8080/healthz | awk '{print $1 == 200 ? int($2 * 1000) : 9999}')
    [ "$t" -le "$worst" ] || worst=$t
    if [ "$t" -gt 2000 ]; then slow=$((slow + 1)); else slow=0; fi
    if [ "$slow" -ge 3 ] || [ "$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)" -lt 1500 ] || [ "$(df --output=pcent / | tail -1 | tr -dc 0-9)" -ge 80 ]; then
      systemctl stop coco-load-run; echo "STOPPED by the guard: live site $t ms, or memory or disk low"
    fi
    sleep 1
  done
  local took=$(( $(date +%s%3N) - began )) i=0
  for n in "${names[@]}"; do after+=("$(cpu "$n")"); done
  after[-1]=$used; before[-1]=0
  cat "$L/result.txt"
  printf 'processors used (of %s):' "$(nproc)"
  for n in "${names[@]}"; do printf ' %s %s' "${n#coco-load-}" "$(awk -v a="${after[$i]}" -v b="${before[$i]}" -v t=$took 'BEGIN{printf "%.2f", (a-b)/t}')"; i=$((i + 1)); done
  printf '\nlive API slowest answer %s ms, memory left %s MB, load %s\n' "$worst" "$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)" "$(cut -d' ' -f1 /proc/loadavg)"
  sql -d coco_load -f - <<<"$(sed 's/FROM pg_stat_statements/FROM pg_stat_statements WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())/' "$HERE/top.sql")"
}

attack() {
  unit run coco-staging -p EnvironmentFile="$L/env" -p StandardOutput=append:"$L/out/attack.txt" -p StandardError=append:"$L/out/attack.txt" \
    "$L/coco-loadtest" -base http://127.0.0.1:8290/api/v1 -db "$(cat "$L/tool")" -keys 1 -creds "$L/out/creds"
  while systemctl -q is-active coco-load-run; do sleep 0.5; done
  ATTACK_BASE=http://127.0.0.1:8290 bash "$HERE/tries.sh" "$L/out/creds"
}

pay() {
  local pass code=0; pass=$(openssl rand -hex 24)
  drop_pay
  sql -qc "CREATE ROLE coco_pay_load LOGIN PASSWORD '$pass' CONNECTION LIMIT 60" -c 'CREATE DATABASE coco_pay_load OWNER coco_pay_load'
  install -d -o root -g coco-staging -m 750 "$L-pay"; install -m 755 "$HERE/coco-pay-tests" "$L-pay/"
  echo "TEST_DATABASE_URL=postgres://coco_pay_load:$pass@127.0.0.1:5432/coco_pay_load?sslmode=disable" > "$L-pay/env"; chmod 600 "$L-pay/env"
  unit pay coco-staging --pipe --wait -p EnvironmentFile="$L-pay/env" "$L-pay/coco-pay-tests" -test.v || code=$?
  unit pay coco-staging --pipe --wait -p EnvironmentFile="$L-pay/env" /usr/bin/env LOAD=on "$L-pay/coco-pay-tests" -test.run TestLoad -test.v || code=$?
  drop_pay
  return $code
}
drop_pay() { sql -qc 'DROP DATABASE IF EXISTS coco_pay_load WITH (FORCE)' -c 'DROP ROLE IF EXISTS coco_pay_load'; rm -rf "$L-pay"; }

case "${1:-}" in
  start) start ;;
  run) run "${2:-store}" "${3:-100}" "${4:-60}" ;;
  life) run life "${2:-200:1m}" "${3:-}" ;;
  attack) attack ;;
  pay) pay ;;
  tool) tool_role ;;
  stop) stop ;;
  *) sed -n 2,14p "$0"; exit 2 ;;
esac
