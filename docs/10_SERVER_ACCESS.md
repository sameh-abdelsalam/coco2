# 10. Server access and what runs there

Last checked read-only on 2026-12-07. The access files were copied once from the owner's older
project; nothing else (code, setup, conventions) is taken from it.

## Where the access lives

`D:/koko/.access/` (private, never share, never commit, excluded from Graphify):

| File | What it is |
| --- | --- |
| `ssh_config` | SSH settings for the host alias `koko-vps` (address, user, key, known hosts) |
| `koko_vps` | Private SSH key (the only way in; there is no password login) |
| `koko_vps.pub` | Its public key (already on the server) |
| `known_hosts` | The server's fingerprint, so a fake server is refused |

Connect: `ssh -F "D:/koko/.access/ssh_config" koko-vps`, or run one command with
`ssh -F "D:/koko/.access/ssh_config" koko-vps "<command>"`. User `deploy`, key only; system changes
need `sudo`.

## Rules

- Never write the server address, the key, passwords or tokens in chat, docs or logs. The address is
  only in `ssh_config`.
- Reading and checking on the server is free; any change (install, restart, config, delete, deploy)
  needs the owner's yes first.
- If the key is lost, stop and tell the owner; never ask for a password in chat.
- Before real orders: off-server backups with a tested restore, and monitoring with alerts (see
  "Starting on one server" in `01_ARCHITECTURE.md`). Not set up yet, by the owner's choice.

## The server

Contabo VPS, Ubuntu 26.04.1 LTS, 96 GB disk (about 8% used, 2026-12-07), 11 GB memory. Wiped on 2026-11-25 at the
owner's request and set up for CoCo Orders by `deploy/server-setup.sh` (safe to re-run:
`ssh -F "D:/koko/.access/ssh_config" koko-vps 'sudo bash -s' < deploy/server-setup.sh`). No Go,
Node.js or PHP on it: everything is built on the developer machine and uploaded.

| Piece | Details |
| --- | --- |
| `koko-api.service` | `/opt/koko/bin/koko-api` on 127.0.0.1:8080, runs the migrations at start (one at a time: advisory lock) |
| `koko-api-b.service` | The same binary on 127.0.0.1:8081 (2026-12-09, `deploy/ops/add-api-b.sh`); nginx upstream `koko_api` holds both, a release restarts one at a time, so a deploy never takes the site down |
| Automatic updates | `unattended-upgrades` daily; reboots by itself at 04:15 Cairo only when an update needs it (`/etc/apt/apt.conf.d/52koko-reboot`) |
| `koko-worker.service` | `/opt/koko/bin/koko-worker` (timers, WhatsApp outbox, transfer matching) |
| `koko-done.service` | `/opt/koko/bin/koko-done`, WhatsApp, internal only on 127.0.0.1:8090 with `WA_TOKEN`; sessions in the `koko` database (`whatsmeow_*`, `wa_sessions`) |
| PostgreSQL 18 | Database `koko`, role `koko` (password, localhost only); extensions `pg_stat_statements`, `pgcrypto`, `citext`; tuning in `/etc/postgresql/18/main/conf.d/10-koko.conf` |
| Redis 8 | `/etc/redis/koko.conf`: localhost only, password, 1 GB, `noeviction`, append-only |
| nginx site `koko` | See below; shared pieces in `/etc/nginx/snippets/koko-api.conf` and `koko-headers.conf` |
| Certificates | Certbot for `cocoorders.com` (with www) and `dashboard.cocoorders.com`, renewed automatically |
| Email | Postfix (local only) with OpenDKIM for `cocoorders.com` (selector `mail`); sends the sign-up code |
| Protection | ufw (SSH, 80, 443), fail2ban, SSH key only with root login off, automatic security updates, sysstat |

Service user `koko` (no login); binaries owned by `deploy`; data in `/var/lib/koko`, logs in
`/var/log/koko`. Each deploy keeps the previous binary as `.old`.

Secrets: `/etc/koko/koko.env` (root:koko, 640), made on the server and never copied out. Every
variable it may hold is in `09_ENVIRONMENT.md` (checked against the server 2026-12-07).

### nginx

- HTTP goes to HTTPS on every host. HSTS and security headers on, nginx version hidden.
- On both hosts: `/api/` to the API (30 requests a second per address with bursts, 20 MB uploads),
  `/api/v1/events` the live stream (no buffering, 1 hour), `/healthz`, and `/pay/` the customer
  payment page.
- `cocoorders.com`: root `/var/www/koko/web`. `/` (`web/index.html`) and `/privacy` (`web/privacy.html`, linked from
  Google's OAuth branding for the backup app) are both the built page of the intro site `apps/landing-site`, whose files
  are under `/store/_intro/`; `/store/` the platform store
  (any path falls back to `/store/index.html`), `/store/assets/` cached a year, anything else 404.
- `dashboard.cocoorders.com`: root `/var/www/koko/dashboard`, assets cached a year, `index.html`
  never cached.
- Site `koko-subdomains` (`deploy/ops/add-subdomains.sh`, 2026-12-09): `*.cocoorders.com` with the wildcard certificate `wild.cocoorders.com` (certbot DNS check, token in `/etc/letsencrypt/cloudflare.ini`, mode 600), serves the store build; exact names (dashboard, www) win over it.
- Site `koko-domains` (applied 2026-11-28): the default server for any other host, so stores on their
  own domains. Port 80 sends `/.well-known/acme-challenge/` to the API and the rest to https; port 443
  reads the certificate named after the host from `/var/lib/koko/certs` (written by koko-worker,
  `CERT_DIR`; nginx is in the `koko` group to read it) and serves the store build at the root.
- Backups of earlier site files: `/etc/nginx/sites-available/koko.bak-before-store`,
  `koko.bak-before-web` and `koko.bak-before-cocoorders`.

- Server name (checked 2026-12-05): the machine's hostname is still `mail.kokoorders.online` (shows in logs only). Reverse DNS and mail use `mail.cocoorders.com`; renaming the host touches Postfix, so it waits for the owner's yes with the old domain removal below.
### Domain move (2026-11-30, owner's go-ahead)

CoCo Orders moved from `kokoorders.online` to `cocoorders.com`; the old names no longer answer (they fall to
`koko-domains`, which has no certificate for them). What changed on the server:
- Certbot (webroot `/var/www/html`): certificates `cocoorders.com` (with www) and
  `dashboard.cocoorders.com`. The old `kokoorders.online` and `dashboard.kokoorders.online`
  certificates are still on disk and renewing until removed (`certbot delete`).
- nginx site `koko`: every `kokoorders.online` name replaced by `cocoorders.com`.
- `/etc/koko/koko.env`: `MAIL_FROM=no-reply@cocoorders.com`, `BASE_DOMAIN=cocoorders.com`, plus
  `STORE_HOST`, `PUBLIC_URL`, `PAY_URL` with the same values (redundant since #132 was deployed).
- OpenDKIM: `Domain cocoorders.com`, key copied to `/etc/opendkim/keys/cocoorders.com/` (same key as
  before, selector `mail`); the old key folder is still there.
- Postfix: `myhostname mail.cocoorders.com`, `mydomain` and `myorigin` `cocoorders.com`;
  `/etc/mailname` `mail.cocoorders.com`.
- Backups made before the change: `/etc/koko/koko.env.bak-before-cocoorders`,
  `/etc/opendkim.conf.bak-before-cocoorders`, `/etc/postfix/main.cf.bak-before-cocoorders` and the
  nginx one above.
What is left (CoCo Pay build, merchant records, Zoho, dropping the old zone): `07_CURRENT_STATE.md`
section 9.

## Releases (what runs now)

| What | Where the running commit is written | Now |
| --- | --- | --- |
| API, worker, dashboard | `/opt/koko/RELEASE` | written by every GitHub deploy; the live commit is in `D:/koko/NOW.md` ("LIVE NOW") and in the Deploy run's log line "Release <sha> is live" |
| Store and intro page | `/var/www/koko/web.RELEASE` | written by the same GitHub deploy |
| Koko Done | (no release file; binary dated 2026-11-26) | built from `services/koko-done` |

Release history is the list of merged pull requests (each merge into `main` is deployed). The API runs
every migration in `services/api/migrations` at start.

Leftovers no longer served (checked 2026-12-07): `/var/www/koko/store`, `store.old`, `store.RELEASE`
(the earlier one-store deploy) and `/opt/koko/bin/koko-worker.broken` (2026-12-01).

## Deploy (owner's yes each time, from `D:/koko` in Git Bash)

- `bash deploy/deploy-api.sh [commit]`: builds API, worker and dashboard from one commit in a clean
  copy (uncommitted work is never shipped), uploads, keeps `.old` and `dashboard.old`, restarts, health
  check, writes `/opt/koko/RELEASE`.
- `bash deploy/deploy-storefront.sh`: builds the store for `/store/` and copies the intro page into
  `/var/www/koko/web` (previous upload kept as `web.old`). The font comes from an npm package inside
  the build (`docs/14` section 3).
- `bash deploy/deploy-koko-done.sh`: builds Koko Done, uploads, restarts, health check.
- Deploys never collide (2026-12-02, root cause found): GitHub deploys every merge into `main` again
  (Actions work since 2026-12-01), and each time a deploy by hand ran too, both wrote the same file
  names and broke the API or worker twice. Now each deploy (GitHub or `deploy-api.sh`) uploads into
  its own folder `/tmp/koko-deploy-<run>`, checks every file byte for byte, and switches under one
  server lock (`flock /tmp/koko-deploy.lock`); `deploy-api.sh` also refuses while a GitHub deploy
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
- Koko Done is not deployed automatically (a release must never restart the linked WhatsApp numbers);
  it keeps `deploy-koko-done.sh`.
- It needs four repository secrets set by the owner: `DEPLOY_HOST`, `DEPLOY_USER` (`deploy`),
  `DEPLOY_SSH_KEY` (a key pair used only for deploys, its public key added to the server) and
  `DEPLOY_KNOWN_HOSTS` (set 2026-11-27; the key pair is `.access/github_deploy_key`). A commit that
  did not come from a merged pull request is never shipped (the first step of the workflow checks it).

### Backups and monitoring (`deploy/ops/`, install with `bash deploy/ops/install-ops.sh <email>`)

- `koko-backup.sh`, every 6 hours (03:30, 09:30, 15:30, 21:30 Cairo; 2026-12-08): `pg_dump` of the `koko` database (everything, WhatsApp
  sessions included) and the nginx and systemd setup into `/var/backups/koko`, 14 days kept. With the
  rclone remote `koko-offsite` set up (encrypted by rclone crypt, stored in Cloudflare R2 since 2026-12-03) each
  backup is also copied off the server and copies older than 30 days are removed. Product images
  are already in Cloudflare R2.
- `koko-restore-test.sh`, every Friday: downloads the newest copy from R2 (through `koko-offsite`),
  restores it into a throwaway database and compares row counts with the live one; without the
  remote it uses the newest copy on the server. Proved by hand on 2026-12-03 (74 tables, the store back).
- `koko-monitor.sh`, every 5 minutes: API, worker, WhatsApp service, PostgreSQL, Redis, the public
  site, disk use, backup age and restore-test age. One email per problem (and one when it is fixed)
  to `ALERT_EMAIL` in `/etc/koko/ops.env`, sent by the server's Postfix.
- Off-server copy (2026-12-03, quality S03): rclone remote `koko-r2` (Cloudflare R2, the private
  backup bucket from `.access/r2.env`, S3 keys that never expire) under the crypt remote
  `koko-offsite` (`koko-r2:<bucket>/koko`; the crypt password is only with the owner and on the server,
  without it the copies cannot be opened). It replaced Google Drive, whose sign-in could end and stop
  the copies; the old `koko-gdrive` remote is unused. Config: `/root/.config/rclone/rclone.conf`.
  R2 answers the first upload try of every run with 501 (rclone 1.60 from apt; checked 2026-12-05,
  `no_check_bucket` is already set); rclone retries and the second try passes, so every copy lands.
  A newer rclone from rclone.org would likely end it; not done (owner's call).
- Security headers (2026-12-03, quality S03): `koko-headers.conf` also sends
  `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'` (scripts are
  not limited: the store loads ad pixels and themes) and a `Permissions-Policy` turning off camera,
  microphone, location, payment and USB. SSH: the stray `PermitRootLogin yes` line in
  `sshd_config` is commented; the effective value (`sshd -T`) is `no` from `sshd_config.d/00-koko.conf`.
- Restore by hand: `sudo -u postgres pg_restore --clean --if-exists -d CoCo Orders /var/backups/koko/koko-db-<stamp>.dump`
  (stop `koko-api`, `koko-worker` and `koko-done` first).

## Accounts

New stores sign up at the dashboard (`?signup=1`) with a 6-digit code emailed through the local
Postfix (`/api/v1/auth/signup/start` and `/verify`: 10 minutes, 5 tries, limits per client and per
email). The old open `/api/v1/auth/register` route is gone.

## Wipe of all stores (2026-12-01, owner's yes)

Every store and account was deleted on the owner's word ("الكل ع السيرفر الحقيقي"): 10 stores, 20
accounts, 27 orders, 11 products, 21 customers (`TRUNCATE tenants CASCADE`), and the linked WhatsApp
phone of the deleted store (`wa_sessions` and the `whatsmeow_*` tables, Koko Done restarted).
Kept: `schema_migrations`, `acme_account` (certificates), product images in R2 (now unused). A full
`pg_dump` taken right before is on the owner's computer at `D:/koko-backups/koko-before-wipe-20261201.dump`
(outside git; it holds secrets) and on the server at `/tmp/koko-before-wipe-20261201.dump`; it was
restored into a throwaway database with the same counts before the wipe.
