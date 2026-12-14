# 12. Troubleshooting and recovery

> What to look at and what to do when something on the live platform breaks, from
> `.github/workflows/deploy.yml`, `deploy/` and `deploy/ops/` (checked 2026-12-03). How to reach the
> server: `10_SERVER_ACCESS.md`. **Any change on the server needs the owner's yes**; reading is free.

## 1. First look

- The monitor (`coco-monitor.sh`, every 5 minutes) emails `ALERT_EMAIL` when the API, worker, CoCo
  Done, PostgreSQL, Redis or the public site is down, when the disk fills, or when the backup or the
  restore test is too old. A service counts as down only if it still fails 30 seconds later.
- Health: `curl -s http://127.0.0.1:8080/healthz` on the server answers `{"status":"ok"}`, or
  `503 db_down` / `503 redis_down` naming what is missing.
- Services: `systemctl status coco-api coco-api-b coco-worker coco-worker-b coco-done postgresql@18-main redis-server nginx`.
- Logs: `journalctl -u coco-api -n 100 --no-pager` (same for `coco-worker`, `coco-done`); files in
  `/var/log/coco`. Every API log line carries the request id.

## 2. Common problems

| What is seen | Likely cause | What to do |
| --- | --- | --- |
| The API does not start, log says `APP_SECRET is required` or `... is not a whole number` | A missing or mistyped value in `/etc/coco/coco.env` | Fix the value (`09_ENVIRONMENT.md`), `systemctl restart coco-api coco-worker` |
| `503 db_down` | PostgreSQL stopped or full disk | `systemctl status postgresql`, `df -h`; start it or free space |
| `503 redis_down` | Redis stopped or at its 1 GB limit (`noeviction`) | `systemctl status redis-server`; `redis-cli info memory` |
| A deploy run failed at "Switch to the new release" | The new API did not answer `/healthz` within 30 s | If `coco-api` itself failed, the deploy already put the `.old` binaries back. If `coco-api-b` or a worker failed, or the web files are the problem, nothing is put back automatically: the new dashboard/store files and `RELEASE` stay. Read the printed journal lines, fix in a new pull request |
| A deploy failed at "Only ship merged pull requests" | The commit on `main` did not come from a merged pull request | Merge through a pull request; never push to `main` |
| Messages are not sent on WhatsApp | CoCo Done down, or the store's number logged out or banned | `systemctl status coco-done`; the store's WhatsApp card shows the state (`whatsapp_links`); the merchant links again |
| Image upload says not set up | One of the five `R2_*` values is missing | Set them (`09_ENVIRONMENT.md`) |
| Sign-up codes do not arrive | Postfix or the mail DNS records | `journalctl -u postfix`, `mailq`; reverse DNS must stay `mail.cocoorders.com` |
| A custom domain has no certificate | The domain does not point to the server yet | The worker retries; check the domain's DNS and `CERT_DIR` |

## 3. Going back to the previous release

Each deploy keeps the previous release: `/opt/coco/bin/coco-api.old`, `coco-worker.old`,
`/var/www/coco/dashboard.old` and `/var/www/coco/web.old`. The normal way back is a pull request that
reverts the bad change (merging deploys it). By hand, with the owner's yes: move each `.old` back in
place and `systemctl restart coco-api coco-worker`. Migrations are never undone automatically.

## 4. Restoring the database

- Backup every 6 hours into `/var/backups/coco` (14 days), and an encrypted copy in Cloudflare R2
  (rclone remote `coco-offsite`, 30 days). A restore test runs every Friday from the R2 copy.
- Restore, with the owner's yes: stop `coco-api`, `coco-api-b`, `coco-worker`, `coco-worker-b` and `coco-done`, then
  `sudo -u postgres pg_restore --clean --if-exists -d coco /var/backups/coco/coco-db-<stamp>.dump`,
  then start them again. From R2: copy the file down with `rclone copy coco-offsite:coco-backups/<file> .` first.
- The restored data is usable only with the same `APP_SECRET` (it opens the saved secrets); it is in
  the encrypted off-server copy of the settings file.

## 5. A server lost completely

1. New Ubuntu server, run `deploy/server-setup.sh` on it (safe to re-run).
2. Put back `/etc/coco/coco.env` from the encrypted backup (same `APP_SECRET`).
3. Restore the database (section 4), point the DNS of `cocoorders.com` and `dashboard.` to it, and
   update the deploy secrets `DEPLOY_HOST` and `DEPLOY_KNOWN_HOSTS` in GitHub.
4. Run the Deploy workflow by hand (Actions tab, Run workflow) and `bash deploy/deploy-coco-done.sh`.
5. Install backups and monitoring again: `bash deploy/ops/install-ops.sh <email>`.
