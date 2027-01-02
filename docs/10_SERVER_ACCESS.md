# 10. Server access and what runs there

What is on the server and how to reach it, read on the server itself on 2026-12-30. When something breaks:
`12_TROUBLESHOOTING.md`.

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
- Reading is free. For a change a task needs (owner, 2026-12-07): say first what will be done, keep a copy of the old file, then do it. Deleting data always needs the owner's yes.
- If the key is lost, stop and tell the owner; never ask for a password in chat.

## The server

Contabo VPS, Ubuntu 26.04 LTS, 6 processors, 11 GB memory, 96 GB disk (8% used). Set up by `deploy/server-setup.sh`
(safe to re-run: `ssh -F "D:/koko/.access/ssh_config" coco-vps 'sudo bash -s' < deploy/server-setup.sh`). Nothing is
built on it: GitHub builds and uploads. Clock: Cairo.

| Piece | Details |
| --- | --- |
| `coco-api.service` | `/opt/coco/bin/coco-api` on 127.0.0.1:8080, runs the migrations at start (one at a time: advisory lock) |
| `coco-api-b.service` | The same binary on 127.0.0.1:8081 (2026-12-09, `deploy/ops/add-api-b.sh`); nginx upstream `coco_api` holds both, a release restarts one at a time, so a deploy never takes the site down |
| Automatic updates | `unattended-upgrades` daily at 03:45 Cairo (`apt-daily-upgrade.timer.d/coco.conf`; it may restart nginx, PostgreSQL and Redis); reboots by itself at 04:15 Cairo only when an update needs it (`/etc/apt/apt.conf.d/52coco-reboot`) |
| `coco-worker.service` | `/opt/coco/bin/coco-worker` (timers, WhatsApp outbox, transfer matching) |
| `coco-worker-b.service` | A second copy of the worker (C8); every job runs in one copy at a time (`db.Exclusive`) |
| `coco-pay.service`, `coco-pay-b.service` | `/opt/coco/bin/coco-pay`, two copies on 127.0.0.1:8100 and :8101 (2027-01-02), nginx upstream `coco_pay`: payment page and phones' door at `pay.cocoorders.com`, and 127.0.0.1:8110 for the platform. Its own system user `coco-pay`, database and role `coco_pay`, settings in `/etc/coco/coco-pay.env` (root only, 600). A release restarts one copy at a time. Set up by `deploy/ops/add-coco-pay.sh`; a release builds it from the commit in `deploy/coco-pay.version` |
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
- `cocoorders.com`: root `/var/www/coco/web`. `/` (`web/index.html`) and `/privacy` (`web/privacy.html`) are both the built page of the intro site `apps/landing-site`, whose files
  are under `/store/_intro/`; `/store/` the platform store
  (any path falls back to `/store/index.html`), `/store/assets/` cached a year, anything else 404.
- `dashboard.cocoorders.com`: root `/var/www/coco/dashboard`, assets cached a year, `index.html`
  never cached.
- Site `coco-subdomains` (`deploy/ops/add-subdomains.sh`, 2026-12-09): `*.cocoorders.com` with the wildcard certificate `wild.cocoorders.com` (certbot DNS check, token in `/etc/letsencrypt/cloudflare.ini`, mode 600), serves the store build; exact names (dashboard, www) win over it.
- Site `coco-domains` (applied 2026-11-28): the default server for any other host, so stores on their
  own domains. Port 80 sends `/.well-known/acme-challenge/` to the API and the rest to https; port 443
  reads the certificate named after the host from `/var/lib/coco/certs` (written by coco-worker,
  `CERT_DIR`; nginx is in the `coco` group to read it) and serves the store build at the root.
- Limits: `worker_connections 16384`, `worker_rlimit_nofile 65536`, `LimitNOFILE=65536`; `max_fails=0` on both APIs, so a
  restarting one is never banned.
- The platform panel's path is set only in `/etc/nginx/snippets/coco-platform.conf` (kept out of git; ask the owner).
- Server name: hostname `mail.cocoorders.com`, the same as reverse DNS and mail.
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
  `/api/v1/carrier-hooks/`, `/api/v1/mcp`; Cloudflare Free Managed Ruleset on;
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

## Releases (what runs now)

| What | Where the running commit is written | Now |
| --- | --- | --- |
| API, worker, dashboard | `/opt/coco/RELEASE` | written by every GitHub deploy; the live commit is in `D:/koko/NOW.md` ("LIVE NOW") and in the Deploy run's log line "Release <sha> is live" |
| Store and intro page | `/var/www/coco/web.RELEASE` | written by the same GitHub deploy |
| CoCo Done | (no release file; binary dated 2026-11-26) | built from `services/coco-done` |

Release history is the list of merged pull requests (each merge into `main` is deployed). The API runs
every migration in `services/api/migrations` at start.

## Deploy

A merge into `main` is the way to deploy. By hand, from `D:/koko` in Git Bash and with the owner's yes, only when the
GitHub deploy is off:

- `bash deploy/deploy-api.sh [commit]`: API, worker and dashboard from one commit in a clean copy; refuses while a GitHub
  deploy runs.
- `bash deploy/deploy-storefront.sh`: the store and the intro site into `/var/www/coco/web`.
- `bash deploy/deploy-coco-done.sh`: CoCo Done.

Every deploy uploads into its own folder, checks each file byte for byte and switches under one server lock
(`/tmp/coco-deploy.lock`); the release before stays as `.old`. The older releases' `assets/` stay 7 days
(`keep_assets`), so a tab opened before a deploy still finds its files.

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
  sessions included), of `coco_pay` (linked phones and waiting payments), and the server's settings (nginx, systemd, SSH, fail2ban, mail with its DKIM key) into `/var/backups/coco`, 14 days kept (hourly for 2 days, then eight a day). With the
  rclone remote `coco-offsite` set up (encrypted by rclone crypt, stored in Cloudflare R2 since 2026-12-03) each
  backup is also copied off the server and copies older than 30 days are removed. Product images
  are already in Cloudflare R2.
- `coco-restore-test.sh`, every Friday: downloads the newest copy from R2 (through `coco-offsite`),
  restores it into a throwaway database and compares row counts with the live one, for `coco` then `coco_pay`; without the
  remote it uses the newest copy on the server. Proved by hand on 2026-12-03 (74 tables, the store back).
- `coco-monitor.sh`, every 5 minutes: both APIs and workers, both CoCo Pay servers and the public site (each asked again after 30 seconds),
  PostgreSQL, Redis, free memory, processor load, database connections, Redis memory, 5xx answers, waves of suspect orders, the same error in the services' log for about an hour (2026-12-25), disk use, backup age, restore-test age and the served certificates (under 14 days). One email per problem (and one when it is fixed)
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
  `script-src 'self' https://static.cloudflareinsights.com; worker-src 'self' blob:` and the platform panel's block the same `script-src`, both 2026-12-25) and a `Permissions-Policy` turning off camera,
  location, payment and USB, and the microphone except on `dashboard.*` (voice messages in the chats, `$coco_microphone` in `coco-http.conf`, 2026-12-26). SSH: the stray `PermitRootLogin yes` line in
  `sshd_config` is commented; the effective value (`sshd -T`) is `no` from `sshd_config.d/00-coco.conf`.
- Restore by hand: `sudo -u postgres pg_restore --clean --if-exists -d coco /var/backups/coco/coco-db-<stamp>.dump`
  (stop `coco-api`, `coco-api-b`, `coco-worker`, `coco-worker-b` and `coco-done` first, and start them again after).

## Staging copy (`staging.cocoorders.com`, 2026-12-25, owner's yes)

`deploy/staging/setup.sh` builds, from the live units and nginx files, a separate copy of the release that is live, to try everything by hand. Run it again to bring the newest live release (both files in one folder on the server, as root: `bash setup.sh cocoorders.com`).

- Addresses: `dashboard.staging.`, `<store>.staging.`, `images.staging.cocoorders.com`, the platform panel at `staging.cocoorders.com/panel/`. DNS only (Cloudflare's certificate covers one level), own Let's Encrypt certificate, `noindex`. No store may take the link `staging`.
- Its own: Linux user `coco-staging`, `/etc/coco-staging`, `/opt/coco-staging`, `/var/lib/coco-staging`, `/var/www/coco-staging`, database and role `coco_staging` (55 connections at most), Redis on 6479, services `coco-staging-*` in `coco-staging.slice` (2 processors, 2 GB).
- Nothing leaves the server (`IPAddressDeny`): `standins.py` answers for Meta, mail and the picture storage and writes every message and code to `/var/lib/coco-staging/out/`.
- Different from live: no Cloudflare in front, no EasyKash payment, no real message or Meta link, pictures on the server.
- Test accounts: `.access/staging-accounts.env` (outside git).

## Accounts

New stores sign up at the dashboard (`?signup=1`) with a 6-digit code emailed through the local
Postfix (`/api/v1/auth/signup/start` and `/verify`: 10 minutes, 5 tries, limits per client and per
email). The old open `/api/v1/auth/register` route is gone.

## Changes from a fresh install

Settings that `server-setup.sh` alone would not explain, and how to undo each. The files from before were deleted 2026-12-25; the hourly
`coco-config-*.tgz` in `/var/backups/coco` holds the settings since 2026-12-10.

| Change | Why | Undo |
| --- | --- | --- |
| Certificates' hook `reload-nginx.sh` | a renewed certificate was not used until a restart | remove the hook |
| Host image's hourly `free` and `fstrim` off | they emptied the disk cache every hour; `fstrim.timer` trims weekly | from the settings backup |
| Updates at 03:45 | they restart nginx, PostgreSQL and Redis; the quietest hour | from the settings backup |
| `snapd`, `multipathd`, `open-iscsi`, `fwupd`, `motd-news.timer` off | nothing uses them | `systemctl enable --now <name>` |
| Script lock on the dashboard and the panel | only our own scripts run there | remove `script-src` from the two policies |
| Monitor also mails on a repeating error in the log | errors were only in the log | git history of `deploy/ops` |
| PostgreSQL's own `ALTER SYSTEM` values cleared (2027-01-02) | values of November hid `conf.d/10-coco.conf`, which is the one place for them | copy in `/root/postgresql.auto.conf.20270102` |
| Staging site | see "Staging copy" | remove the `coco-staging` site |

Known and left: rclone 1.60's first upload try gets 501 (the second passes); the deploy key's user may run everything
with sudo (a user with only the deploy's commands is the tighter choice).

Cleaned 2026-12-25 with the owner's yes: PostgreSQL 16, the load-test cluster and `/opt/coco-loadtest`, `/var/www/coco/store*`, the old
copies in `/root` and the dumps up to 2026-12-10. Only PostgreSQL 18 is installed; one release back is kept (`.old`).

### Single points of failure

| What | If it fails | To close it |
| --- | --- | --- |
| The machine or its network | the site is down until it is back or restored elsewhere (up to one hour of orders lost) | a second server with a live PostgreSQL copy and a switch: about one more server a month, plus setup work |
| PostgreSQL, Redis, nginx (one copy each) | a restart is a few seconds of errors, only in the 03:45 to 04:15 window | the same second server |
| The last hour of data | hourly backup | sending every change to R2 as it happens (minutes instead of an hour): little storage (R2 gives 10 GB free), one short PostgreSQL restart |
| The monitor lives on the same machine | it cannot say the machine is down | `uptime.yml` looks from GitHub every 15 minutes (free); a paid monitor looks every minute |
