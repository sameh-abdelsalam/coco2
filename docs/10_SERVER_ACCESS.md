# 10. Server access and what runs there

Last checked line by line on 2026-12-21 ("Server review" at the end). The access files were copied once from the owner's older
project; nothing else (code, setup, conventions) is taken from it.

## Where the access lives

`D:/koko/.access/` (private, never share, never commit, excluded from Graphify):

| File | What it is |
| --- | --- |
| `ssh_config` | SSH settings for the host alias `coco-vps` (address, user, key, known hosts) |
| `coco_vps` | Private SSH key (the only way in; there is no password login) |
| `coco_vps.pub` | Its public key (already on the server) |
| `known_hosts` | The server's fingerprint, so a fake server is refused |

Connect: `ssh -F "D:/koko/.access/ssh_config" coco-vps`, or run one command with
`ssh -F "D:/koko/.access/ssh_config" coco-vps "<command>"`. User `deploy`, key only; system changes
need `sudo`.

## Rules

- Never write the server address, the key, passwords or tokens in chat, docs or logs. The address is
  only in `ssh_config`.
- Reading and checking on the server is free; any change (install, restart, config, delete, deploy)
  needs the owner's yes first.
- If the key is lost, stop and tell the owner; never ask for a password in chat.
- Before real orders: off-server backups with a tested restore, and monitoring with alerts (see
  "Starting on one server" in `01_ARCHITECTURE.md`). Set up: see "Backups and monitoring" below.

## The server

Load test (2026-12-09, `tools/loadtest`, `docs/17`): PostgreSQL cluster `18/load` on port 5440 (starts by hand only, `start.conf` manual since 2026-12-13, stopped when not in use: `sudo pg_ctlcluster 18 load start`), files, env and Go in `/opt/coco-loadtest`; the test API runs as `coco-load-api` (systemd-run) on 127.0.0.1:8095.


Contabo VPS, Ubuntu 26.04.1 LTS, 96 GB disk (about 8% used, 2026-12-07), 11 GB memory. Wiped on 2026-11-25 at the
owner's request and set up for CoCo Orders by `deploy/server-setup.sh` (safe to re-run:
`ssh -F "D:/koko/.access/ssh_config" coco-vps 'sudo bash -s' < deploy/server-setup.sh`). No Go,
Node.js or PHP on it: everything is built on the developer machine and uploaded.

| Piece | Details |
| --- | --- |
| `coco-api.service` | `/opt/coco/bin/coco-api` on 127.0.0.1:8080, runs the migrations at start (one at a time: advisory lock) |
| `coco-api-b.service` | The same binary on 127.0.0.1:8081 (2026-12-09, `deploy/ops/add-api-b.sh`); nginx upstream `coco_api` holds both, a release restarts one at a time, so a deploy never takes the site down |
| Automatic updates | `unattended-upgrades` daily at 03:45 Cairo (`apt-daily-upgrade.timer.d/coco.conf`; it may restart nginx, PostgreSQL and Redis); reboots by itself at 04:15 Cairo only when an update needs it (`/etc/apt/apt.conf.d/52coco-reboot`) |
| `coco-worker.service` | `/opt/coco/bin/coco-worker` (timers, WhatsApp outbox, transfer matching) |
| `coco-worker-b.service` | A second copy of the worker (C8); every job runs in one copy at a time (`db.Exclusive`) |
| `coco-done.service` | `/opt/coco/bin/coco-done`, WhatsApp, internal only on 127.0.0.1:8090 with `WA_TOKEN`; sessions in the `coco` database (`whatsmeow_*`, `wa_sessions`) |
| PostgreSQL 18 | Database `coco`, role `coco` (password, localhost only); extensions `pg_stat_statements`, `pgcrypto`, `citext`; tuning in `/etc/postgresql/18/main/conf.d/10-coco.conf` |
| Redis 8 | `/etc/redis/coco.conf`: localhost only, password, 1 GB, `noeviction`, append-only |
| nginx site `coco` | See below; shared pieces in `/etc/nginx/snippets/coco-api.conf` and `coco-headers.conf` |
| Certificates | Certbot for `cocoorders.com` (with www) and `dashboard.cocoorders.com`, renewed automatically; `/etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh` makes nginx use every renewed one |
| Email | Postfix (local only) with OpenDKIM for `cocoorders.com` (selector `mail`); sends the sign-up code |
| Protection | ufw (SSH, 80, 443), fail2ban, SSH key only with root login off, automatic security updates, sysstat |

Service user `coco` (no login); binaries owned by `deploy`; data in `/var/lib/coco`, logs in
`/var/log/coco`. Each deploy keeps the previous binary as `.old`.

Secrets: `/etc/coco/coco.env` (root:coco, 640), made on the server; `coco-backup.sh` copies it every 6 h only to the encrypted rclone remote `coco-offsite` (type crypt on R2; checked 2026-12-12: latest copy equals the live file). Old `.bak` copies were removed 2026-12-12. Every
variable it may hold is in `09_ENVIRONMENT.md` (checked against the server 2026-12-07).

### nginx

- HTTP goes to HTTPS on every host. HSTS and security headers on, nginx version hidden.
- On both hosts: `/api/` to the API (per-address limit in `coco-http.conf`: 100 requests a second, burst 200, the same on the server and in `deploy/server-setup.sh` since 2026-12-21; 20 MB uploads),
  `/api/v1/events` the live stream (no buffering, 1 hour), `/healthz`, and `/pay/` the customer
  payment page.
- `cocoorders.com`: root `/var/www/coco/web`. `/` (`web/index.html`) and `/privacy` (`web/privacy.html`, linked from
  Google's OAuth branding for the backup app) are both the built page of the intro site `apps/landing-site`, whose files
  are under `/store/_intro/`; `/store/` the platform store
  (any path falls back to `/store/index.html`), `/store/assets/` cached a year, anything else 404.
- `dashboard.cocoorders.com`: root `/var/www/coco/dashboard`, assets cached a year, `index.html`
  never cached.
- Site `coco-subdomains` (`deploy/ops/add-subdomains.sh`, 2026-12-09): `*.cocoorders.com` with the wildcard certificate `wild.cocoorders.com` (certbot DNS check, token in `/etc/letsencrypt/cloudflare.ini`, mode 600), serves the store build; exact names (dashboard, www) win over it.
- Site `coco-domains` (applied 2026-11-28): the default server for any other host, so stores on their
  own domains. Port 80 sends `/.well-known/acme-challenge/` to the API and the rest to https; port 443
  reads the certificate named after the host from `/var/lib/coco/certs` (written by coco-worker,
  `CERT_DIR`; nginx is in the `coco` group to read it) and serves the store build at the root.
- Backups of earlier site files: `/etc/nginx/sites-available/coco.bak-before-store`,
  `coco.bak-before-web` and `coco.bak-before-cocoorders`.

- Server name (checked 2026-12-12): hostname `mail.cocoorders.com`, the same as reverse DNS and mail.
### Cloudflare in front (2026-12-20, owner's go-ahead)

- Proxied (orange): `cocoorders.com`, `www`, `dashboard`, `*` (store subdomains). DNS only on purpose:
  `stores` (`DOMAIN_TARGET`: merchants' own domains point at it and the API reads its address), `mail`
  (Postfix), MX and TXT. Deploys and `ssh` reach the server by its address, not by name.
- The server was ready: `/etc/nginx/conf.d/cloudflare-realip.conf` (visitor address from
  `CF-Connecting-IP`, all Cloudflare ranges), the live stream sends a ping every 25 s (Cloudflare closes at
  100 s), certificates still renew (`certbot renew --dry-run` passed: webroot through the proxy, the
  wildcard by DNS check).
- Zone settings: SSL Full (strict), minimum TLS 1.2, HTTP/3, Brotli, early hints, Speed Brain, Smart Tiered
  Cache; email obfuscation and browser integrity check off (they rewrite store pages and can stop Meta,
  EasyKash and CoCo Pay). Always Use HTTPS off at the edge (nginx redirects and keeps `/.well-known/`).
- Rules: custom firewall rule "coco: machine callers" skips browser checks for `/api/v1/webhooks/`,
  `/api/v1/carrier-hooks/`, `/api/v1/pay-devices/`, `/api/v1/mcp`; Cloudflare Free Managed Ruleset on;
  rate limit 30 requests / 10 s per address on `/api/v1/auth/`; cache rule: `/api/`, `/pay/`, `/m/`,
  `/healthz` never cached at the edge. Hashed assets and pictures are cached by their own headers.
- Pictures: bucket `koko-images` answers at `https://images.cocoorders.com` (R2 custom domain, cached at the
  edge); `R2_IMAGES_PUBLIC_URL` points there since 2026-12-20 (env backup
  `/etc/coco/coco.env.bak-before-images-domain-2026-12-20`). The old `pub-...r2.dev` address stays on, so
  pictures saved before keep working.
- DMARC reports go to Cloudflare DMARC Management (record unchanged otherwise: `p=none`).
- Not used: Bot Fight Mode (would stop webhooks and the app), DNSSEC (needs a DS record at LCN).
- Undo: set `proxied: false` on the four records (one API call each).
- Tokens: `.access/cloudflare.env` (DNS only, certbot); `.access/cloudflare-setup.env` (every zone
  permission on `cocoorders.com`, made 2026-12-20, expires 2026-12-27; the owner replaces it).

### Domain move (2026-11-30, owner's go-ahead)

CoCo Orders moved from `kokoorders.online` to `cocoorders.com`; the old names no longer answer (they fall to
`coco-domains`, which has no certificate for them). What changed on the server:
- Certbot (webroot `/var/www/html`): certificates `cocoorders.com` (with www) and
  `dashboard.cocoorders.com`. The old `kokoorders.online` certificates, zone and DKIM keys were removed 2026-12-07.
- nginx site `coco`: every `kokoorders.online` name replaced by `cocoorders.com`.
- `/etc/coco/coco.env`: `MAIL_FROM=no-reply@cocoorders.com`, `BASE_DOMAIN=cocoorders.com`, plus
  `STORE_HOST`, `PUBLIC_URL`, `PAY_URL` with the same values (redundant since #132 was deployed).
- OpenDKIM: `Domain cocoorders.com`, key copied to `/etc/opendkim/keys/cocoorders.com/` (same key as
  before, selector `mail`); the old key folder is still there.
- Postfix: `myhostname mail.cocoorders.com`, `mydomain` and `myorigin` `cocoorders.com`;
  `/etc/mailname` `mail.cocoorders.com`.
What is left (CoCo Pay build, merchant records, Zoho, dropping the old zone): `07_CURRENT_STATE.md`
section 9.

## Releases (what runs now)

| What | Where the running commit is written | Now |
| --- | --- | --- |
| API, worker, dashboard | `/opt/coco/RELEASE` | written by every GitHub deploy; the live commit is in `D:/koko/NOW.md` ("LIVE NOW") and in the Deploy run's log line "Release <sha> is live" |
| Store and intro page | `/var/www/coco/web.RELEASE` | written by the same GitHub deploy |
| CoCo Done | (no release file; binary dated 2026-11-26) | built from `services/coco-done` |

Release history is the list of merged pull requests (each merge into `main` is deployed). The API runs
every migration in `services/api/migrations` at start.

Leftovers no longer served (checked 2026-12-07): `/var/www/coco/store`, `store.old`, `store.RELEASE`
(the earlier one-store deploy) and `/opt/coco/bin/coco-worker.broken` (2026-12-01).

## Deploy (owner's yes each time, from `D:/koko` in Git Bash)

- `bash deploy/deploy-api.sh [commit]`: builds API, worker and dashboard from one commit in a clean
  copy (uncommitted work is never shipped), uploads, keeps `.old` and `dashboard.old`, restarts, health
- `.github/workflows/deploy.yml` keeps the previous releases' `assets/` files (dashboard, platform panel, store) next to the new ones for 7 days (`keep_assets`), so a tab opened before a deploy still finds its page files and never reloads to a white screen (owner 2026-12-10).
  check, writes `/opt/coco/RELEASE`.
- `bash deploy/deploy-storefront.sh`: builds the store for `/store/` and copies the intro page into
  `/var/www/coco/web` (previous upload kept as `web.old`). The font comes from an npm package inside
  the build (`docs/14` section 3).
- `bash deploy/deploy-coco-done.sh`: builds CoCo Done, uploads, restarts, health check.
- Deploys never collide (2026-12-02, root cause found): GitHub deploys every merge into `main` again
  (Actions work since 2026-12-01), and each time a deploy by hand ran too, both wrote the same file
  names and broke the API or worker twice. Now each deploy (GitHub or `deploy-api.sh`) uploads into
  its own folder `/tmp/coco-deploy-<run>`, checks every file byte for byte, and switches under one
  server lock (`flock /tmp/coco-deploy.lock`); `deploy-api.sh` also refuses while a GitHub deploy
  runs, keeps its local lock `.build/deploy-api.lock`, and is only for when the GitHub deploy is off.
  A merge into `main` is the normal way to deploy.

### Automatic deploy from GitHub (owner, 2026-11-27)

```mermaid
flowchart LR
    PR["Pull request"] --> CI["CI: Go and web checks,
vulnerabilities, formatting"]
    CI -->|green, merged| Main["main"]
    Main --> Check["Deploy: came from a
merged pull request?"]
    Check -->|no| Stop["Stop"]
    Check -->|yes| Build["Build API, worker,
dashboard, store, intro"]
    Build --> Up["Upload under server lock"]
    Up --> Switch["Switch, keep .old"]
    Switch --> Health{"/healthz ok
in 30 s?"}
    Health -->|yes| Live["Release is live"]
    Health -->|no| Back["Put .old back, restart"]
```

- `.github/workflows/deploy.yml` ships `main` after the CI run on it passes: API and worker,
  dashboard, store and intro page, with the same switch, `.old` copies and health check as the
  scripts above. It can also be started by hand from the Actions tab (Run workflow).
- CoCo Done is not deployed automatically (a release must never restart the linked WhatsApp numbers);
  it keeps `deploy-coco-done.sh`.
- It needs four repository secrets set by the owner: `DEPLOY_HOST`, `DEPLOY_USER` (`deploy`),
  `DEPLOY_SSH_KEY` (a key pair used only for deploys, its public key added to the server) and
  `DEPLOY_KNOWN_HOSTS` (set 2026-11-27; the key pair is `.access/github_deploy_key`). A commit that
  did not come from a merged pull request is never shipped (the first step of the workflow checks it).

### Backups and monitoring (`deploy/ops/`, install with `bash deploy/ops/install-ops.sh <email>`)

After renaming or changing a script, install it again (the rename of 2026-12-09 left the units pointing at missing scripts until the production review installed them).

- `coco-backup.sh`, every hour at :30 (installed 2026-12-15) and before every deploy: `pg_dump` of the `coco` database (everything, WhatsApp
  sessions included) and the server's settings (nginx, systemd, SSH, fail2ban, mail with its DKIM key) into `/var/backups/coco`, 14 days kept (hourly for 2 days, then eight a day). With the
  rclone remote `coco-offsite` set up (encrypted by rclone crypt, stored in Cloudflare R2 since 2026-12-03) each
  backup is also copied off the server and copies older than 30 days are removed. Product images
  are already in Cloudflare R2.
- `coco-restore-test.sh`, every Friday: downloads the newest copy from R2 (through `coco-offsite`),
  restores it into a throwaway database and compares row counts with the live one; without the
  remote it uses the newest copy on the server. Proved by hand on 2026-12-03 (74 tables, the store back).
- `coco-monitor.sh`, every 5 minutes: API, worker, WhatsApp service, PostgreSQL, Redis, the public
  site, the same error in the services' log for about an hour (2026-12-25), disk use, backup age, restore-test age and the served certificates (under 14 days). One email per problem (and one when it is fixed)
  to `ALERT_EMAIL` in `/etc/coco/ops.env`, sent by the server's Postfix.
- Off-server copy (2026-12-03, quality S03): rclone remote `coco-r2` (Cloudflare R2, the private
  backup bucket from `.access/r2.env`, S3 keys that never expire) under the crypt remote
  `coco-offsite` (`coco-r2:<bucket>/coco`; the crypt password is only with the owner and on the server,
  without it the copies cannot be opened). It replaced Google Drive, whose sign-in could end and stop
  the copies; the old `coco-gdrive` remote is unused. Config: `/root/.config/rclone/rclone.conf`.
  R2 answers the first upload try of every run with 501 (rclone 1.60 from apt; checked 2026-12-05,
  `no_check_bucket` is already set); rclone retries and the second try passes, so every copy lands.
  A newer rclone from rclone.org would likely end it; not done (owner's call).
- Security headers (2026-12-03, quality S03): `coco-headers.conf` also sends
  `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'` (scripts are
  not limited: the store loads ad pixels and themes; the dashboard's own block adds
  `script-src 'self' https://static.cloudflareinsights.com; worker-src 'self' blob:` and the platform panel's block the same `script-src`, both 2026-12-25; the files before: `/root/coco-nginx-before-script-lock-20251225`, `/root/coco-platform-before-csp-20251225.conf`) and a `Permissions-Policy` turning off camera,
  microphone, location, payment and USB. SSH: the stray `PermitRootLogin yes` line in
  `sshd_config` is commented; the effective value (`sshd -T`) is `no` from `sshd_config.d/00-coco.conf`.
- Restore by hand: `sudo -u postgres pg_restore --clean --if-exists -d coco /var/backups/coco/coco-db-<stamp>.dump`
  (stop `coco-api`, `coco-api-b`, `coco-worker`, `coco-worker-b` and `coco-done` first, and start them again after).

## Staging copy (`staging.cocoorders.com`, 2026-12-25, owner's yes)

`deploy/staging/setup.sh` builds, from the live units and nginx files, a separate copy of the release that is live, to try everything by hand. Run it again to bring the newest live release (both files in one folder on the server, as root: `bash setup.sh cocoorders.com`).

- Addresses: `dashboard.staging.`, `<store>.staging.`, `images.staging.cocoorders.com`, the platform panel at `staging.cocoorders.com/panel/`. DNS only (Cloudflare's certificate covers one level), own Let's Encrypt certificate, `noindex`. No store may take the link `staging`.
- Its own: Linux user `coco-staging`, `/etc/coco-staging`, `/opt/coco-staging`, `/var/lib/coco-staging`, `/var/www/coco-staging`, database and role `coco_staging` (55 connections at most), Redis on 6479, services `coco-staging-*` in `coco-staging.slice` (2 processors, 2 GB).
- Nothing leaves the server (`IPAddressDeny`): `standins.py` answers for Meta, mail and the picture storage and writes every message and code to `/var/lib/coco-staging/out/`.
- Different from live: no Cloudflare in front, no EasyKash payment, no real message or Meta link, pictures on the server.
- Test accounts: `.access/staging-accounts.env` (outside git). nginx before it: `/root/coco-nginx-before-staging-20251225.tgz`.

## Accounts

New stores sign up at the dashboard (`?signup=1`) with a 6-digit code emailed through the local
Postfix (`/api/v1/auth/signup/start` and `/verify`: 10 minutes, 5 tries, limits per client and per
email). The old open `/api/v1/auth/register` route is gone.

## Wipe of all stores (2026-12-01, owner's yes)

Every store and account was deleted on the owner's word ("الكل ع السيرفر الحقيقي"): 10 stores, 20
accounts, 27 orders, 11 products, 21 customers (`TRUNCATE tenants CASCADE`), and the linked WhatsApp
phone of the deleted store (`wa_sessions` and the `whatsmeow_*` tables, CoCo Done restarted).
Kept: `schema_migrations`, `acme_account` (certificates), product images in R2 (now unused). A full
`pg_dump` taken right before is on the owner's computer at `D:/koko-backups/coco-before-wipe-20261201.dump`
(outside git; it holds secrets) and on the server at `/tmp/coco-before-wipe-20261201.dump`; it was
restored into a throwaway database with the same counts before the wipe.

## Wipe of all stores (2026-12-10, owner's yes)

Every store and account deleted again on the owner's word; only the platform admin is left.
Backup right before (checked with `pg_restore -l`): `/var/backups/before-delete-all-stores-20261210.dump`.

## Live nginx checked against the code (2026-12-10)

The live `/etc/nginx/sites-available/coco` had lost two lines of `deploy/server-setup.sh` in the
rename: the platform panel include (`snippets/coco-platform*.conf`) and `location = /data-deletion`
(the Meta data deletion page answered 404). Both re-added (backups `/etc/nginx/coco.bak-before-*`).
The panel's path is set only in `/etc/nginx/snippets/coco-platform.conf` (owner's choice, kept out
of git; ask the owner). Checked live: intro pages, `/robots.txt`, `/sitemap.xml`, `/healthz`,
`dashboard.`, `<slug>.cocoorders.com`, `/m/`, `/pay/<ref>`, `stores.cocoorders.com` (custom domain
target, resolves to the server).

## Capacity settings (C9 and C10, 2026-12-10, owner: the current server for 10-20 merchants, up to 1,000 orders a second)

- nginx: `worker_connections 16384`, `worker_rlimit_nofile 65536`, systemd `LimitNOFILE=65536`
  (`/etc/systemd/system/nginx.service.d/nofile.conf`); API rate per visitor address `60r/s` (was 30; 100 since 2026-12-21) in
  `/etc/nginx/conf.d/coco-http.conf`. Backups of the old files: `/etc/nginx/nginx.conf.bak-20261210-*`,
  `/var/backups/coco-http.conf.bak-20261210-*`.
- Kernel already `somaxconn 8192`, `tcp_max_syn_backlog 8192`; PostgreSQL `max_connections 200`
  (3 programs x 24 connections), `idle_in_transaction_session_timeout 60s`.
- Monitor (`deploy/ops/coco-monitor.sh`, every 5 minutes, mail to the owner) also warns on: memory under
  10%, 15-minute load over 2 x cores, database connections over 80%, Redis memory over 80%, more than 50
  server errors (over 5%) in the last 5,000 requests.
- Restore test ran by hand 2026-12-10 after the rename (success); weekly on Fridays.

## Server review (2026-12-21)

Everything read on the server itself: system, users, SSH, firewall, units, nginx, PostgreSQL, Redis, logs, disk,
certificates, backups, monitoring. Healthy: 99.5% idle, 0.9 of 11.9 GB memory, disk 15%, no failed unit, no server
error to a visitor since 2026-12-10, PostgreSQL 99.98% from memory with no invalid index or bloat, weekly restore passes.

Changed on the server (old files in `/root/server-pro-20261221`):

| Change | Why | Undo |
| --- | --- | --- |
| `renewal-hooks/deploy/reload-nginx.sh` | two of three certificates renewed without nginx using the new one | delete the file |
| `/etc/cron.hourly/free` and `fstrim` not executable | the host image emptied the disk cache every hour; `fstrim.timer` trims weekly | `chmod +x` |
| nginx `max_fails=0`, limit 100 a second, burst 200 | a restarting API was banned 10 s while the other restarted; the limit now equals the repo | copy the two files back, `nginx -t`, reload |
| updates at 03:45 | they ran 06:00 to 07:00 and restart nginx, PostgreSQL and Redis | delete `apt-daily-upgrade.timer.d/coco.conf`, `daemon-reload` |
| `snapd`, `multipathd`, `open-iscsi`, `fwupd`, `motd-news.timer` off | nothing uses them | `systemctl enable --now <name>` |
| new `coco-backup.sh` and `coco-monitor.sh` (`install-ops.sh`, after #225 and #227) | shorter backup, more settings in it, certificate check | copy the `coco-*.sh` and units back from the same folder, `daemon-reload` |

Before and after, read on the live server with almost no visitors (after: nine minutes on 2026-12-21, 08:44 to 08:53, main `e0909553`):

| What | Before | After |
| --- | --- | --- |
| Database transactions a minute | 519 | 287 |
| Database statements a minute | about 800 | 250 |
| Processor busy | 0.5% (average since start) | 0.26% (these nine minutes) |
| Hourly backup | 65 s | 2.3 s |
| Requests failed during a deploy (drill on GitHub) | 164 of 1308 | 0 of 1286 |

Both live deploys that day: no 5xx and no cut request in nginx's log, under light traffic. A change reaches an open page in 3 ms (p50) and 53 ms (p99) in the drill;
the live site was not written to for this, only the store stream was opened (it answers through Cloudflare). A store's
data is read within 0.36 s of a repeat visit, once. API response times after the change are not known yet: 94 requests
since the deploy, against 18,391 in 21 days before it (p50 5 ms, p95 85 ms, p99 299 ms). The lists of `0124` were empty
with nothing waiting; no webhook or ad event has passed through them live yet.

Known and left: rclone 1.60's first upload try gets 501 (the second passes); the deploy key's user may run
everything with sudo (a user of its own with only the deploy's commands is the tighter choice).

Unused and left for the owner to decide: the stopped PostgreSQL 16 cluster (65 MB), the load-test cluster `18/load`
(5.9 GB) and `/opt/coco-loadtest` (about 1 GB), old web folders `/var/www/coco/store*`, `/root/koko-*`, one old
`coco.env` copy, the old dumps in `/var/backups/koko` and `/var/lib/postgresql/coco-before-*.dump`.

### Single points of failure

| What | If it fails | To close it |
| --- | --- | --- |
| The machine or its network | the site is down until it is back or restored elsewhere (up to one hour of orders lost) | a second server with a live PostgreSQL copy and a switch: about one more server a month, plus setup work |
| PostgreSQL, Redis, nginx (one copy each) | a restart is a few seconds of errors, only in the 03:45 to 04:15 window | the same second server |
| The last hour of data | hourly backup | sending every change to R2 as it happens (minutes instead of an hour): little storage (R2 gives 10 GB free), one short PostgreSQL restart |
| The monitor lives on the same machine | it cannot say the machine is down | `uptime.yml` looks from GitHub every 15 minutes (free); a paid monitor looks every minute |
