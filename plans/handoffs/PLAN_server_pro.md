# Plan: server review, clean, fast, live, no downtime (owner, 2026-12-21)

Branch `ops/server-pro`, worktree `D:/koko-wt-server`. Constraints: tests on GitHub only, no load on the
live server, reload rather than restart, a restart of PostgreSQL or a reboot waits for the owner's yes.

- [x] S1 Read-only audit from the server, before numbers
- [x] S2 Live events end to end, polling and repeated work
- [x] S3 No downtime: deploy, restart, reload, migration; single points of failure
- [x] S4 Fixes, smallest first, one at a time, each with an undo step
- [ ] S5 Docs, pull request, after numbers, report

## Findings (evidence: live server and code, 2026-12-21)

F1 API stop cancels every running request, not only live streams (cmd/api/main.go BaseContext + RegisterOnShutdown).
F2 nginx upstream has max_fails=1/10 s per worker; deploy restarts 8081 one second after 8080: "no live upstreams" possible (1 in the log, 2026-12-09).
F3 Migrations run with lock_timeout=0: one waiting ALTER can block every query behind it.
F4 Certificates cocoorders.com and dashboard renew without an nginx reload (only wild has a hook).
F5 /etc/cron.hourly/free drops the whole disk cache every hour; hourly fstrim on top of the weekly timer and discard mount.
F6 Monitor does not check certificate expiry and cannot report a dead machine.
F7 Backup lacks the DKIM key, fail2ban, sshd and sysctl files.
F8 Automatic updates run about 06:30, not in the quiet hour; they restart nginx, PostgreSQL, Redis.
F9 Unused: PostgreSQL 16 cluster (65 MB), load cluster (5.9 GB), /opt/coco-loadtest (987 MB), old web folders (owner decides).
F10 Worker looks for Meta messages every 2 s and WhatsApp sends every 15 s (delay and idle work).

Before: CPU 0.5% busy, memory 0.9 of 11.9 GB, disk 15%, no 5xx since 2026-12-10 except one 501.

## Changes made on the server (undo)

Table with undo steps: `docs/10_SERVER_ACCESS.md` "Server review (2026-12-21)"; old files in `/root/server-pro-20261221`.

## Progress log
- 2026-12-21: started.
- 2026-12-21: live server settings fixed (live smoke fail=0 before and after); code, drill and docs in PR 225; code review: 4 findings, fixed.
- 2026-12-21: drill green on PR 225 (old programs 164 of 1308 requests failed, new 0 of 1286). Unit 2 in PR 227 (due lists 0124, customers' pages live, early store reads); review findings fixed. Left: merge both (owner), live smoke, `install-ops.sh`, after numbers, report.
- Left: drill and CI green, owner's yes to merge, live smoke, `install-ops.sh` again, after numbers, report.
