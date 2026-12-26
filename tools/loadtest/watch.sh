#!/usr/bin/env bash
# Memory (MB), open files and database connections every 30 seconds, for the long test. Usage: watch.sh <file>
echo "minute,api,api_b,worker,worker_b,api_files,api_b_files,db_connections,db_size_mb,redis_mb,load" >"$1"
began=$(date +%s)
pid() { systemctl show "$1" -p MainPID --value; }
mem() { awk '/VmRSS/{printf "%d", $2/1024}' "/proc/$(pid "$1")/status" 2>/dev/null || echo 0; }
files() { sudo ls "/proc/$(pid "$1")/fd" 2>/dev/null | wc -l; }
while true; do
  db=$(docker exec pg psql -U postgres -d coco_load -AtF, -c "SELECT (SELECT count(*) FROM pg_stat_activity WHERE usename='coco_app'), pg_database_size('coco_load')/1048576" 2>/dev/null || echo 0,0)
  redis=$(docker exec redis redis-cli info memory 2>/dev/null | awk -F: '/^used_memory:/{printf "%d", $2/1048576}')
  echo "$((($(date +%s) - began) / 60)),$(mem coco-api),$(mem coco-api-b),$(mem coco-worker),$(mem coco-worker-b),$(files coco-api),$(files coco-api-b),$db,${redis:-0},$(cut -d' ' -f1 /proc/loadavg)" >>"$1"
  sleep 30
done
