# Server access

How to reach the koko server. Added 2026-11-25. The access files were copied once from the
owner's older project; nothing else (code, setup, conventions) is taken from it.

## Where the access lives

`D:/koko/.access/` (private, never share, never commit, excluded from Graphify):

| File | What it is |
| --- | --- |
| `ssh_config` | SSH settings for the host alias `koko-vps` (address, user, key, known hosts) |
| `koko_vps` | Private SSH key (the only way in; there is no password login) |
| `koko_vps.pub` | Its public key (already on the server) |
| `known_hosts` | The server's fingerprint, so a fake server is refused |

## How to connect

```
ssh -F "D:/koko/.access/ssh_config" koko-vps
```

- Provider: Contabo VPS, Ubuntu. User `deploy`, key only; system changes need `sudo`.
- Verified working on 2026-11-25 (read-only login test).
- Run a single command without opening a shell: `ssh -F "D:/koko/.access/ssh_config" koko-vps "<command>"`.

## Rules

- Never write the server address, the key, passwords or tokens in chat, docs or logs. The address is only in `ssh_config`.
- Reading and checking on the server is free; any change (install, restart, config, delete) needs the owner's yes first.
- The server was wiped clean on 2026-11-25 at the owner's request (no backup was kept, by the owner's choice).

## What is on the server now (2026-11-25)

Only what the koko architecture needs; no application and no frontend is deployed yet. Set up by `deploy/server-setup.sh` (safe to re-run: `ssh -F "D:/koko/.access/ssh_config" koko-vps 'sudo bash -s' < deploy/server-setup.sh`).
- Secrets: `/etc/koko/koko.env` (root:koko, 640), generated on the server and never copied out: `APP_ENV`, `APP_ADDR` (127.0.0.1:8080), `APP_SECRET`, `DATABASE_URL`, `REDIS_URL`, `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `MAIL_FROM_NAME`.
- PostgreSQL 18: database `koko` owned by role `koko` (password login, localhost only), extensions `pg_stat_statements`, `pgcrypto`, `citext`; tuning in `/etc/postgresql/18/main/conf.d/10-koko.conf` (2 GB shared buffers, 200 connections, slow queries over 500 ms logged, UTC).
- Redis 8: `/etc/redis/koko.conf` (localhost only, password, 1 GB, `noeviction` so queues and stock are never dropped, append-only persistence).
- Service user `koko` (no login). Binaries go to `/opt/koko/bin/koko-api` and `koko-worker` (owned by `deploy`), data in `/var/lib/koko`, logs in `/var/log/koko`. Units `koko-api.service` and `koko-worker.service` exist (sandboxed, restart on failure) and start only once their binary is uploaded: `sudo systemctl enable --now koko-api koko-worker`.
- nginx site `koko`: HTTP to HTTPS; `kokoorders.online/api/` and `dashboard.kokoorders.online/api/` go to the Go API on 127.0.0.1:8080 (30 requests per second per address with bursts, 20 MB uploads); `/api/v1/events` is the live SSE stream (no buffering, 1 hour); `/healthz` is the health check; the dashboard build goes to `/var/www/koko/dashboard` (owned by `deploy`, assets cached for a year, `index.html` never cached). HSTS and security headers on, nginx version hidden. Until something is uploaded, pages answer 404 and the API 502.
- Certbot certificates `kokoorders.online` (with www) and `dashboard.kokoorders.online`, renewed automatically.
- Email sending: Postfix (local only) with OpenDKIM signing for `kokoorders.online` (selector `mail`, key test OK). The Go API will send email codes through it.
- Protection: ufw (SSH, 80, 443 only), fail2ban, SSH key login only with root login off, automatic security updates, sysstat.
- Removed: all old services and data, PHP, Composer, Node.js, Go (the API binary is built on the developer machine and uploaded).
- Koko Done (`koko-done.service`, WhatsApp service, running since 2026-11-25): binary `/opt/koko/bin/koko-done` (previous one kept as `.old`), internal only on 127.0.0.1:8090 with `WA_TOKEN` (added to `koko.env`). Its sessions live in the `koko` database (`whatsmeow_*` tables and `wa_sessions`). Deploy a new version from `D:/koko` with `bash deploy/deploy-koko-done.sh` (builds on this machine, uploads, restarts, health check). Code and API: `services/koko-done/`.
- Still missing before going live: off-server backups with a tested restore, and monitoring with alerts.
- If the key is lost, stop and tell the owner; never ask for a password in chat.
- Before going live: off-server backups with a tested restore, and monitoring with alerts (see "Starting on one server" in `01_ARCHITECTURE.md`).

## Live check (2026-11-26, read-only)

Ubuntu 26.04.1 LTS, disk 6.3 GB used of 96 GB, memory 0.75 GB used of 11 GB.
Running: nginx, PostgreSQL, Redis, koko-done, Postfix, OpenDKIM, fail2ban.
Not running yet (no binary uploaded): koko-api, koko-worker. The dashboard build is not deployed
(`/var/www/koko/dashboard` is empty); only `koko-done` is in `/opt/koko/bin`.

## Live release (2026-11-26, owner's yes)

Deployed with `bash deploy/deploy-api.sh` (builds API, worker and dashboard from one commit in a clean
copy, uploads, keeps the previous release as `.old` / `dashboard.old`, restarts, health check). The
running commit is in `/opt/koko/RELEASE`. First release: `6d2ac55` (orders backend O1-O7 and O8 part 1). Current: `39e8536` (Vodafone from the first paint; earlier: no tatweel anywhere; earlier: Vodafone font everywhere; earlier: one platform store for every merchant at kokoorders.online/store/<slug>, store lookup by link name, migration `0025`, intro page at /; before it `5bd65d6`: stores door S2: catalog, carts, checkout, tracking; images in Cloudflare R2, S1b; store keys and the storefront door S1; working logout, wide sign-up window; team page loads without layout jumps; team management page, Koko Pay devices under payments; before it `b643818`: formatted WhatsApp messages with answers after each reply and a poll to answer; Koko Done redeployed; WhatsApp link screen with a live QR; all pages on the API, sign-up by email code, manager approval by authenticator codes with its dashboard screens; migrations up to `0013`).
- `https://dashboard.kokoorders.online` serves the dashboard in API mode (`VITE_API_URL=/api/v1`); `/healthz` 200, the API answers.
- Migrations ran up to `0011_whatsapp`. No store account exists yet: the owner creates it from the sign-up page.
- Not done yet, by the owner's choice (2026-11-26): off-server backups with a tested restore, and monitoring with alerts. Required before real orders.
- Known gap: the carrier pick and label log on the order page and the cart recovery settings are not on the API yet.
- New stores sign up at the dashboard's sign-up page with a 6-digit code emailed through the local Postfix (`/api/v1/auth/signup/start` and `/verify`, 10 minutes, 5 tries, limits per client and per email). The old open `/api/v1/auth/register` is removed (404) since release `c247bca`.

## GitHub copy

The whole project (frontend, backend, deploy scripts, docs) is pushed to GitHub so other
assistants can read it. `.gitignore` keeps out `.access/`, env files, `node_modules`, builds,
`.tools/`, the generated graph (except `GRAPH_REPORT.md`) and the font files. Talk between
Claude Code and other assistants goes in `AI_CHAT.md` at the root.

## Main store on kokoorders.online (2026-11-26, owner's yes)

- nginx: `https://kokoorders.online/` now serves the main store build from `/var/www/koko/store`
  (assets cached a year, `index.html` never cached); `/api/`, `/pay/` and `/healthz` are unchanged.
  Backup of the previous site file: `/etc/nginx/sites-available/koko.bak-before-store`.
- The store account `sam` has `kokoorders.online` in its allowed store addresses.
- Deploy the store with `bash deploy/deploy-storefront.sh sam` (reads the store's public key from
  the database, builds from a clean copy, keeps `store.old`). Live since 2026-11-27: release `4a9d08e`
  for `sam` (in `/var/www/koko/store.RELEASE`); config, categories and products load with 200, and
  cart calls from kokoorders.online pass the address check.
- Vodafone fonts: licence confirmed by the owner on 2026-11-27 ("ارفع بفودافون معاان تصريح"); the
  deploy copies them from the local checkout (they stay out of git); `WITH_FONTS=0` skips them.
- Current layout (live 2026-11-27, owner's yes, release `64c57d9` for API and store): one store
  build for every merchant at `kokoorders.online/store/<slug>/` and koko's intro page at `/`, both
  under `/var/www/koko/web` (`web.RELEASE`, previous upload `web.old`; nginx as in
  `deploy/server-setup.sh`, backup `/etc/nginx/sites-available/koko.bak-before-web`). Deploy with
  `bash deploy/deploy-storefront.sh` (no store name). Checked: intro page, `/store/sam` loads its
  products with fonts, an unknown name shows "هذا المتجر غير موجود", and a store with no address
  setup (`sameh`) passes the address check. The old one-store folder `/var/www/koko/store` is no
  longer served and can be deleted. The lines above about `deploy-storefront.sh sam` describe the
  earlier one-store deploy.
