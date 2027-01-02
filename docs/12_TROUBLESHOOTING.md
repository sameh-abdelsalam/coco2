# 12. Troubleshooting and recovery

> What to look at and what to do when something on the live platform breaks, from
> `.github/workflows/deploy.yml`, `deploy/` and `deploy/ops/` (checked 2026-12-25). How to reach the
> server and the rules for changing it: `10_SERVER_ACCESS.md`.

## 1. First look

- The monitor (`coco-monitor.sh`, every 5 minutes) emails `ALERT_EMAIL` when the API, worker, CoCo
  Done, PostgreSQL, Redis or the public site is down, when the disk fills, or when the backup or the
  restore test is too old. A service, or the site from outside, counts as down only if it still fails
  30 seconds later; why the outside look failed is in `journalctl -u coco-monitor`.
- Restarts: `journalctl --list-boots`. At 04:15 it is ours, after a security update that needs it
  (`/etc/apt/apt.conf.d/52coco-reboot`). 2026-12-29 20:14 was the host's (Contabo security update, their
  email): cut off without a shutdown, back in 42 seconds, every service up by itself, no data lost.
- Health: `curl -s http://127.0.0.1:8080/healthz` on the server answers `{"status":"ok"}`, or
  `503 db_down` / `503 redis_down` naming what is missing.
- Services: `systemctl status coco-api coco-api-b coco-worker coco-worker-b coco-done postgresql@18-main redis-server nginx`.
- Logs: `journalctl -u coco-api -n 100 --no-pager` (same for `coco-worker`, `coco-done`); files in
  `/var/log/coco`. Every API log line carries the request id.
  Why a request failed: the `query_failed` line with the same `request_id` (`journalctl -u coco-api -u coco-api-b | grep query_failed`).

## 2. Common problems

| What is seen | Likely cause | What to do |
| --- | --- | --- |
| The API does not start, log says `APP_SECRET is required` or `... is not a whole number` | A missing or mistyped value in `/etc/coco/coco.env` | Fix the value (`09_ENVIRONMENT.md`), `systemctl restart coco-api coco-worker` |
| `503 db_down` | PostgreSQL stopped or full disk | `systemctl status postgresql`, `df -h`; start it or free space |
| `503 redis_down` | Redis stopped or at its 1 GB limit (`noeviction`) | `systemctl status redis-server`; `redis-cli info memory` |
| A deploy run failed at "Switch to the new release" | The new API did not answer `/healthz` within 30 s | The deploy already put the whole previous release back (binaries, dashboard, panel, store, `RELEASE`). Read the printed journal lines, fix in a new pull request |
| A deploy failed at "Only ship merged pull requests" | The commit on `main` did not come from a merged pull request | Merge through a pull request; never push to `main` |
| Messages are not sent on WhatsApp | The store's official number needs reconnecting, Meta refuses, or the outbox is stuck (runbook 2.3) | The channels page shows the number's state; `whatsapp_outbox` rows carry the error; CoCo Done matters only with `COCO_DONE=on` |
| Image upload says not set up | One of the five `R2_*` values is missing | Set them (`09_ENVIRONMENT.md`) |
| Sign-up codes do not arrive | Postfix or the mail DNS records | `journalctl -u postfix`, `mailq`; reverse DNS must stay `mail.cocoorders.com` |
| A custom domain has no certificate | The domain does not point to the server yet | The worker retries; check the domain's DNS and `CERT_DIR` |

### 2.1 Database down

- Symptoms: `/healthz` answers `503 db_down`; every API call fails; the monitor mails.
- Check: `systemctl status postgresql@18-main`, `df -h` (a full disk stops PostgreSQL),
  `journalctl -u postgresql@18-main -n 100 --no-pager`, connection count in `pg_stat_activity`.
- Action: start PostgreSQL or free disk space first; do not restart the API in a loop, it
  recovers when the database answers. If the data itself is damaged, restore (section 4) with
  the owner's yes. Migrations run at API start under an advisory lock, so a half-applied deploy
  migration finishes or rolls back with its transaction.

### 2.2 Redis down

- Symptoms: `/healthz` answers `503 redis_down`; live updates stop, sign-up/reset codes and
  rate limits fall back (limits count in memory; codes cannot be stored), storefront copies use
  their short-time cache. Selling continues; nothing in PostgreSQL is lost.
- Check: `systemctl status redis-server`, `redis-cli info memory` (the 1 GB `noeviction` limit),
  `journalctl -u redis-server -n 100 --no-pager`.
- Action: start Redis or free its memory; dashboards reconnect and catch up from the stream, or
  reset and read again. Codes sent while Redis was down must be requested again.

### 2.3 A stuck queue (messages, webhooks, Meta inbox)

- Symptoms: WhatsApp messages stay queued, webhook deliveries stay pending, chats do not appear,
  while the API itself answers.
- Check: `systemctl status coco-worker coco-worker-b` and their journals (job names: `wa-deliver`,
  `meta-inbound`, `meta-send`, `webhooks`, `orders-sweep`, `carts`, `carriers`, `ads`). In the
  database, count the waiting rows: `whatsapp_outbox` (`queued`/`handed`, oldest `created_at`,
  `error`), `meta_inbound` (`processed_at IS NULL`), `meta_outbox`, `webhook_deliveries`
  (`pending`, `next_at`, `error`), `ad_events` (`pending`). One worker copy runs each job
  (`db.Exclusive` advisory lock `job:<name>`); a held lock with no progress means that copy is
  stuck in the job, and its journal line names it.
- Action: fix the named error first (a revoked Meta token shows as `needs_reconnect` and only the
  merchant reconnecting fixes it). Restart the stuck worker copy with the owner's yes; the other
  copy takes the job over. Never delete outbox rows by hand: retries and `next_at` already bound
  the work (WhatsApp 6 tries, webhooks 6 attempts with growing waits).

### 2.4 A failed deploy

- Symptoms: the Deploy workflow is red, or the live site answers with the old or a broken build.
- Check: which step failed. "Only ship merged pull requests" means the commit did not come from a
  merged pull request. "Switch to the new release" prints the journal of the service that did not
  answer `/healthz` in 30 s.
- Action: when an API copy or a worker does not start, the GitHub deploy puts everything back
  together (binaries, dashboard, panel, store, `RELEASE`); fix forward with a new pull request. A
  database backup is taken before every switch (a warning in the run when it could not). The hand
  script `deploy-api.sh` puts nothing back by itself (section 3). Migrations are never
  undone automatically; a migration that already applied stays, so the fix must work with it.

### 2.5 A webhook flood

- Symptoms: many calls to `/api/v1/webhooks/meta` or a carrier hook, `meta_inbound` growing,
  nginx answering 429, or one store's webhook endpoint receiving retries in a burst.
- Check: nginx access log by path and status, `meta_inbound` unprocessed count and oldest row,
  worker journal for `meta-inbound`. Signature failures answer 401 and store nothing; valid Meta
  bodies are stored first and processed by the worker, so a flood fills the table, not the API.
- Action: let the worker drain it (it claims rows with SKIP LOCKED); nginx already limits the API
  per address. If one sender is abusive, block it at nginx with the owner's yes and tell Meta or
  the carrier through their own support; do not delete unprocessed rows, they are the only copy
  of messages not yet filed. Filed bodies are cleaned after 7 days.

### 2.6 A leaked key

- Symptoms: a store key, AI token, device key, webhook secret or server secret was shared or
  committed somewhere it should not be.
- Check: which kind it is and where it was used (store connection page shows key last use;
  `platform_actions` and the journals show platform and sign-in activity).
- Action, by kind, at once and with the owner told: store secret key: delete it in Settings >
  ربط المتجر and make a new one (the old stops at once); public key: rotate it there. AI token:
  delete it in the AI tools card. CoCo Pay phone: remove it on the CoCo Pay page. Webhook endpoint secret:
  delete the endpoint and add it again (a new secret is shown once). A merchant password: reset
  it (older tokens are refused). A server secret in `/etc/coco/coco.env` (`APP_SECRET`, Meta or
  EasyKash keys): rotate it at the vendor and in the settings file with the owner's yes, then
  restart the API and workers; rotating `APP_SECRET` makes every sealed secret in the database
  unreadable, so it is a planned operation with re-connecting Meta, carriers and domains, never
  a quick edit. A secret that reached git history stays in history: rotate it, do not only
  delete the line.

## 3. Going back to the previous release

Each deploy keeps the previous release: `/opt/coco/bin/coco-api.old`, `coco-worker.old`,
`/var/www/coco/dashboard.old` and `/var/www/coco/web.old`. The normal way back is a pull request that
reverts the bad change (merging deploys it). By hand, with the owner's yes: move each `.old` back in
place and `systemctl restart coco-api coco-worker`. Migrations are never undone automatically.

## 4. Restoring the database

- Backup every hour into `/var/backups/coco` (2 days hourly, then eight a day to 14 days; installed 2026-12-15), and an encrypted copy in Cloudflare R2
  (rclone remote `coco-offsite`, 30 days). A restore test runs every Friday from the R2 copy.
- Restore, with the owner's yes: stop `coco-api`, `coco-api-b`, `coco-worker`, `coco-worker-b` and `coco-done`, then
  `sudo -u postgres pg_restore --clean --if-exists -d coco /var/backups/coco/coco-db-<stamp>.dump`,
  and with `coco-pay` and `coco-pay-b` stopped too, `-d coco_pay` with `coco-pay-<stamp>.dump` (linked phones and waiting payments),
  then start them again. From R2: copy the file down with `rclone copy coco-offsite:coco-backups/<file> .` first.
- The restored data is usable only with the same `APP_SECRET` (it opens the saved secrets); it is in
  the encrypted off-server copy of the settings file.

## 5. A server lost completely

1. Put back `/etc/coco/coco.env` from the encrypted backup first (same `APP_SECRET`): setup and
   the first deploy read it, and a fresh secret makes the restored sealed secrets unreadable.
2. New Ubuntu server, run `deploy/server-setup.sh` on it (safe to re-run).
3. Restore the database (section 4), point the DNS of `cocoorders.com` and `dashboard.` to it, and
   update the deploy secrets `DEPLOY_HOST` and `DEPLOY_KNOWN_HOSTS` in GitHub.
4. Run the Deploy workflow by hand (Actions tab, Run workflow) and `bash deploy/deploy-coco-done.sh`.
5. Install backups and monitoring again: `bash deploy/ops/install-ops.sh <email>`.
