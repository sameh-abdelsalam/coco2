# Production transformation plan

Owner's directive of 2026-12-02 ("Global production transformation"), applied inside the project
rules: `CLAUDE.md` wins where they differ (the approved UI is frozen, no new product features,
every server change needs the owner's yes, docs live in the existing numbered files, no duplicates).

This file is the strategy: what koko is, what was found, where it goes, in what order, and how it
is proven. The unit-by-unit execution and its log are in
`plans/handoffs/PLAN_production_quality.md`. Status words used below: **Implemented**, **Tested**
(checks or tests ran), **Verified in production**, **Blocked**, **Needs owner**, **Open**.

## 1. What koko is

A multi-tenant commerce platform for Egyptian merchants (cash on delivery first): each merchant gets
a store, a dashboard for orders, products, customers, shipping carriers, returns, collections,
payments (wallet transfers, deposits), WhatsApp order confirmation, ad tracking and reports.

| Part | Stack | Size |
| --- | --- | --- |
| API + worker (`services/api`) | Go, chi, pgx, PostgreSQL 18, Redis 8 | ~45k lines, 101 migrations |
| WhatsApp service (`services/koko-done`) | Go | ~1.1k |
| Dashboard (`apps/admin-dashboard`) | React 19, Vite, Tailwind 4 | ~25k |
| Store (`apps/storefront`) | React, Vite | ~7k |
| Intro site (`apps/landing-site`) | React, Vite | ~1.9k |
| koko Pay (`apps/koko-pay`) | Android companion app | ~6.4k |

Production: one Ubuntu 26.04 server (6 CPU, 11 GB RAM, 96 GB disk, 7% used); nginx in front, the API
on loopback, PostgreSQL and Redis on loopback, systemd services, Let's Encrypt. Deploy: GitHub
Actions on the public repository `sameh-abdelsalam/coco2`: CI on every pull request, deploy only of
a commit that came through a merged pull request, health check and automatic rollback.

## 2. Target architecture (decision: keep and harden, no rewrite)

The current shape is right for the product and its load: a **modular monolith** in Go (one package
per business area under `internal/`, one binary for the API and one for the worker, Redis-backed
jobs) and **single-page apps** that only talk to the API. Microservices, CQRS or event sourcing would
add operational cost with no measured need (load test: `docs/PERFORMANCE_LOAD_TEST.md`).

What changes is discipline, not shape: one job per file, every business rule in the server (order
engine, money ledger), shared UI pieces before pages, strict types, consistent errors, every query
scoped to the tenant, indexes added by new migrations only. Decisions get a short ADR in
`docs/adr/` (unit I02).

## 2b. Scale target (owner, 2026-12-02: "the only thing that limits me is the server size")

Target: hundreds of thousands of stores, products, customers and orders, and the traffic that comes
with them, where the answer to more load is a bigger server, never a code change. What that
requires, and what every unit checks:
- **No unbounded work per request**: every list is paginated with a hard maximum; nothing loads a
  whole table or a whole store's history into memory; exports and reports stream or run as jobs.
- **Every query uses an index at scale**: every list, filter, search and join is checked with
  `EXPLAIN` against millions of rows; text search uses trigram indexes, not a full scan.
- **Work that can wait goes to the worker** (WhatsApp, carriers, webhooks, mail, reports), with
  retries, backoff and idempotency, so a slow third party never slows a request.
- **Stateless API**: no session or cache in process memory that two API processes would disagree
  on, so the same code also runs as several API servers behind nginx, a managed PostgreSQL with a
  read replica, and Redis, the day one server is not enough. No rewrite is needed for that step.
- **Settings follow the server size**: PostgreSQL memory, connection pool, worker concurrency and
  nginx workers are read from the machine, so a bigger server is used fully without code changes.
- **Proof, not hope**: unit P01 fills a database on CI with data at the target size and runs the
  plan check and the load test; the numbers go in `docs/PERFORMANCE_LOAD_TEST.md`.

Honest limit: one server always has a ceiling. The design above makes that ceiling high and makes
the step past it (more servers) a configuration change, not a rewrite.

## 3. Audit findings (2026-12-02 discovery; the code units add more as they go)

### P0: critical (security breach, data loss, outage)
- None found in discovery. Exposure checked: only ports 22, 80, 443 are open to the internet;
  PostgreSQL, Redis, the API and the WhatsApp service listen on loopback only. TLS valid to
  2027-02-28 with automatic renewal. SSH: keys only, password login off.

### P1: major
1. **Off-server backup can silently stop.** Daily `pg_dump` to `/var/backups/koko` (14 days) and a
   weekly restore test exist, but the off-server copy goes to Google Drive through an OAuth app in
   Testing mode, whose sign-in expires every 7 days (`docs/10`). A server loss after an expiry loses
   up to a week. **Needs owner:** move the copy to Cloudflare R2 (credentials already exist) or
   publish the OAuth app. Unit S03.
2. **Known vulnerable frontend dependencies.** `npm audit` (production): dashboard 0; store 2 high
   (Vite, source-map-js: build tools); intro site 10 (6 high), including `react-router` open
   redirect (runtime). All have non-major fixes. Unit S01.
3. **Go dependency vulnerabilities not scanned yet.** `govulncheck` could not run here (it needs a
   tool download that was not allowed in this session). It goes into CI. Units S01 and S02.

### P2: significant
4. **Security headers: present** (corrected 2026-12-02; the first audit read only `nginx.conf`, not the
   snippets). HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY` and `Referrer-Policy` are sent
   from `/etc/nginx/snippets/koko-headers.conf`. Still missing: `Permissions-Policy` and a CSP, which
   need testing on the dashboard, store and intro site first. Unit S03 (test, then add).
5. **Rate limiting at nginx: present** (`limit_req_zone` 30 requests per second per address,
   `/api/` burst 60, `/pay/` burst 30). Per-route limits on sign-in and sign-up live in the API
   (checked in unit A02).
6. **CI lacks security and lint gates**: no dependency scan, no frontend formatting or lint check;
   GitHub warns that the pinned actions run on deprecated Node 20. Unit S02 (and E00 for Prettier).
7. **SSH config holds two `PermitRootLogin` lines** (yes and no). The effective value must be read
   with `sshd -T` (needs root) and the extra line removed. S03, owner's yes.
8. **14 system packages waiting**; unattended upgrades are on. A kernel update needs a planned
   reboot window. S03, owner's yes.
9. **Docs name the old repository** `sameh-abdelsalam/koko`. Unit I01.
10. **Code-level findings** from the line-by-line units (first: the load test swallowed read errors,
    fixed in A01). The full list is in the plan's Findings section.

### P3: consistency and developer experience
11. No formatter for the frontends (E00). Local Windows test database unusable (Postgres error 487);
    CI runs the database tests instead.

## 4. Roadmap (order of work)

1. **Line by line, area by area** (batches 01 to 09 in the execution plan): API core, orders,
   commerce, integrations; dashboard shared pieces then modules; store; other apps; docs. Each
   batch: one branch, one pull request, CI green, manager review, `/code-review`, then merge and a
   watched deploy.
2. **Security and dependencies** (S01, S02) in parallel with batch 01: they touch other files.
3. **Server hardening** (S03): written as files in `deploy/` and a checklist, applied only after the
   owner says yes, each with a backup of the file it replaces and a way back.
4. **Docs** (I01, I02): match the real code; add the missing pieces (security, environment
   variables, troubleshooting, ADRs, diagrams as Mermaid in the existing docs).
5. **Final readiness report** (section 7), with evidence for every line.

## 5. Testing strategy

- Go: unit and database tests in every package, run on CI against real PostgreSQL 18 and Redis 8
  (`go test -count=1 -p 1 ./...`), plus `go build`, `go vet`, `gofmt`. Every bug fixed in the pass
  gets a test that fails without the fix.
- Frontends: `tsc --noEmit` and a production build on CI; Prettier check after E00.
- Money and order paths: the order engine tests (`internal/orders`) are the core suite; batch 02
  checks they cover every status change and every ledger line.
- Load: `cmd/loadtest` against a copy, numbers recorded in `docs/PERFORMANCE_LOAD_TEST.md`.
- No test is weakened to pass; no result is reported that did not run.

## 6. Deployment strategy (in place, verified 2026-12-02)

Pull request: CI. Merge into `main`: CI again, then the Deploy workflow: only a commit from a merged
pull request ships; build; upload into a per-run folder with checksums; switch under a server lock;
restart; health check; automatic rollback to the previous binaries if the API does not start.
Verified in production with release `2faae69` (2026-12-02, "is live", public `/healthz` 200).
Database migrations run at API start under a lock (audit A1); destructive migrations need the
owner's yes and a fresh backup first.

## 7. Readiness gate

| Item | Status |
| --- | --- |
| Architecture documented | Open (I01, I02) |
| Backend reviewed line by line | In progress (A01 done) |
| Frontend reviewed line by line | Open (batches 05 to 07) |
| Database reviewed (indexes, constraints) | Open (D06) |
| Authentication and authorization | In progress (A02) |
| Dependencies audited | Partly: npm done, Go blocked (S01) |
| Build, types, Go formatting | Tested on every pull request (CI) |
| Frontend lint and formatting | Open (E00, S02) |
| Critical tests and integration tests | Tested on CI (Go suite green on 2faae69) |
| Error handling, logging, health checks | Implemented (`/healthz`, systemd); review in units |
| Performance measured | Partly (load test doc); re-measure after the pass |
| Server reviewed | Done read-only (section 3) |
| HTTPS | Verified in production (valid to 2027-02-28) |
| Backups and tested restore | Implemented on server; off-server copy at risk (P1.1) |
| Deploy and rollback | Verified in production |
| Monitoring and alerting | Implemented (`koko-monitor.sh`, email); external uptime check: Needs owner |
| Security headers, rate limits at the edge | Open (S03, Needs owner) |
| No open critical or high issues | Open (P1 items above) |
