#!/usr/bin/env bash
# Breaks the copy of the live server (.github/actions/live-copy) one part at a time while people use it,
# and writes when to a file for loadtest -life -faults. Usage: faults.sh <file> <seconds before the first> <seconds between>
set -u
file=$1 gap=$3
broke() { echo "$(date +%s) start $1" >>"$file"; }
back() { echo "$(date +%s) end $1" >>"$file"; sleep "$gap"; }
database_up() { until docker exec pg pg_isready -U postgres >/dev/null 2>&1; do sleep 0.5; done; }
: >"$file"
sleep "$2"

n="one API killed"; broke "$n"; sudo systemctl kill -s KILL coco-api; back "$n"
n="both APIs killed together"; broke "$n"; sudo systemctl kill -s KILL coco-api coco-api-b; sleep 3; back "$n"
n="both workers killed"; broke "$n"; sudo systemctl kill -s KILL coco-worker coco-worker-b; back "$n"
# As a power cut: nothing is written down before it dies; systemd starts it again after 3 seconds.
n="database cut off like a power cut"; broke "$n"; docker kill -s KILL pg >/dev/null; sleep 3; docker start pg >/dev/null; database_up; back "$n"
n="database stands still 15 s"; broke "$n"; docker pause pg >/dev/null; sleep 15; docker unpause pg >/dev/null; back "$n"
# After a server restart the database may come last: the programs must keep trying by themselves.
n="database away 40 s, all restarted"; broke "$n"; docker stop -t 5 pg >/dev/null
sudo systemctl restart --no-block coco-api coco-api-b coco-worker coco-worker-b; sleep 40; docker start pg >/dev/null; database_up; back "$n"
n="Redis away 30 s"; broke "$n"; docker stop -t 1 redis >/dev/null; sleep 30; docker start redis >/dev/null; back "$n"
n="Redis stands still 20 s"; broke "$n"; docker pause redis >/dev/null; sleep 20; docker unpause redis >/dev/null; back "$n"
n="Meta away 60 s"; broke "$n"; sudo systemctl stop coco-graph; sleep 60; sudo systemctl start coco-graph; back "$n"
n="Meta does not answer 60 s"; broke "$n"; sudo systemctl kill -s STOP coco-graph; sleep 60; sudo systemctl kill -s CONT coco-graph; back "$n"
n="nginx restarted"; broke "$n"; sudo systemctl restart nginx; back "$n"
