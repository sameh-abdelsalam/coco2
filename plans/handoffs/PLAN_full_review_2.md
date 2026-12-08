# PLAN: full review from scratch (owner 2026-12-08, "ابدأ من الأول")

Replaces PLAN_full_review.md (11/24, 2026-12-07); its open units fold in here. Brief: the owner's pasted prompt of 2026-12-08 (sections 1-18: discover, audit line by line, fix in small batches, docs, handoff, readiness report), "everything from every side, world-class". Owner later the same day: fix directly, no waiting, never stop; ask only for money, real data, risky production, irreversible.
Where: worktree D:/koko-wt/review2, branch review/full-2. Helpers: OpenCode Go models, read-only, one at a time; Claude checks every finding in the code.
Finding format: id, file:line, problem, impact, priority (P0 critical / P1 high / P2 medium / P3 low), how to verify.

## Inventory (2026-12-08, from git)
- 1281 files, ~108k code lines: services/api 56k (Go, 43 packages in internal/, cmd api/worker/loadtest, 165 migrations, 140 test files), admin-dashboard 37.7k, storefront 6.5k, koko-pay 4.5k (Flutter), landing-site 1.9k, koko-done 1.2k (parked).
- CI: CI, Deploy, E2E, Load test (.github/workflows). Tests front: 11 files.
- Handoff today: NOW.md (outside git) + tools/handoff-status.mjs + SessionStart/Stop hooks + plans/handoffs.

## Units
- [x] A0 Worktree, lane, inventory.
- [x] A1 Access check: server read (docs/10), CI runs, gh, local PG (tools/testdb.sh), OpenCode Go answering.
- [x] A2 Backend audit by area, one unit each, findings into `## Findings`: a) auth, managerauth, team, storekeys, platformadmin (sessions, roles, tenant isolation) b) orders, returns, collections, damaged, carriers, pricing (order engine, money, idempotency) c) billing, paypage, paydevices (payments, ledger) d) whatsapp, metachannels, platformwa, msglinks, notify, events, webhooks, ads (Meta, webhooks signature, retries) e) catalog, customers, discounts, carts, storefront, seo, themes, uploads, domains (store, uploads, SSRF) f) reports, attention, numbers, mcp, integrations, importtemplates, settings, config, db, mail (reports correctness, limits, secrets).
- [x] A3 (RLS done; indexes + EXPLAIN go to A10) Migrations and schema: indexes, constraints, tenant column on every table, slow queries (EXPLAIN on testdb).
- [x] A4 Dashboard audit (shared pieces, rules of CLAUDE.md 3-6, dead code, data stores).
- [x] A5 Storefront, landing-site, koko-pay audit.
- [x] A6 Server audit (read only): services, CPU/RAM/disk, nginx/TLS, ports, logs, backups + restore test status, monitoring, secrets handling, updates.
- [x] A7 Real-time and sync: what needs live updates vs polling vs background jobs; ordering, duplicates, reconnect.
- [x] A8 Handoff system test: start a task, cut it, new session resumes from NOW.md + handoff-status only; record gaps.
- [x] A9 Dependencies: go.mod and every package.json (unused, outdated, known vulnerabilities: govulncheck, npm audit), pubspec.
- [x] A10 Performance with numbers: EXPLAIN of hot queries on a seeded testdb (orders list, search, reports), API timings before/after, dashboard bundle size; load test workflow result.
- [x] A11 CI/CD and environments: workflows, deploy rollback, secrets in CI, migrations on deploy, config/env docs vs code.
- [x] A12 Meta and ads correctness: pixel + conversions API events, dedup ids, attribution, abandoned-cart recovery flow end to end.
- [x] A13 Cleanup: dead code (Go: staticcheck unused; TS: unused exports/files), duplicates, files over 400 lines split by responsibility.
- [x] H1 Handoff system upgrade (prompt sections 7, 12, 17): one central state (NOW.md + handoff-status), decisions log, change log from git, task claim with time and expiry, start protocol checklist; then A8 test (cut mid-task, a fresh session resumes).
- [x] P1 Rank all findings; owner decisions only for business/privacy items (F-P1, F-P2).
- [ ] F1..Fn Fixes, one unit per finding, package tests via tools/test-quiet.sh, docs in the same change.
- [ ] D1 Docs from code (docs/00-17, README, PROJECT_MAP with diagrams, ADR log, security, server, backup/restore, testing), merge duplicates and delete stale ones (old R1 list); CLAUDE.md + docs/14: drop "2026-12-07 is the last review".
- [ ] Z1 Full suite, load test, /code-review, /ponytail-review, readiness report (tested / failed / not testable, risks, launch recommendation).

## Findings
A2a (auth, roles, tenant isolation; helper gpt-6-luna + Claude, each checked in code). Sound: HS256 JWT with fixed header + hmac.Equal, HttpOnly SameSite=Strict cookie + X-Koko-Client on writes, Refresh refuses stale sessions, RLS FORCEd (WithTenantTx sets app.current_tenant_id), RealIP trusts only nginx's X-Real-IP. JWT_TTL 30 days.
- F-A1 P1 FIXED (team.go sets password_changed_at; team_pg_test) internal/team/team.go:220 owner sets a member's password without `password_changed_at = NOW()` (auth/reset.go:31 sets it): the member's old sign-ins keep working up to 30 days. Verify: pg test, old token after team reset gets 401.
- F-A2 P1 FIXED (auth.RequireLiveSignIn on /auth/me, profile, password/email change, /events; live_signin_test) cmd/api/main.go:332 `/events` (live store feed) behind RequireAuth only: a stopped member, a suspended store, or a sign-in older than a password change keeps receiving the store's live events. Verify: test stale/stopped token on /events gets 401.
- F-A3 P2 FIXED with F-A2 internal/auth/profile.go:62 GetProfile (main.go:327) checks active, not staleSession: an old sign-in still reads the profile. Same fix as F-A2 (one check for routes outside /admin).
- F-A4 P3 ACCEPTED for now (30 tries/hour/address bound the race; revisit with Redis INCR if codes move) internal/auth/reset.go:117-159 and platformadmin/auth.go:142-169 code check is read-then-write: parallel wrong guesses can be counted once (attempts race). Small; limit 30/hour/address still holds. Fix: Redis INCR on attempts.
- F-A5 P3 FIXED (permissions before managerGate) main.go:338 managerGate runs before RequirePermissions: a member without the permission can burn the manager-code tries. Fix: swap order if gate does not need perms.
- Rejected: login_guard.go:35 fail-open on Redis error is a documented owner choice (owner 2026-12-07, per-address limit still holds).
A2b orders engine (Claude; helper gpt-6-luna died mid-read, deepseek blocked by the owner's OpenCode region setting). Sound so far: every change loads the order with FOR UPDATE (pg_order.go:106), money stored as BIGINT piasters, typed pounds through money.FromEGP (rounds).
- transfers.go:67 lead closed: Amount is money.Piasters.
- Carriers sound: per-store hook secret derived by HMAC, hmac.Equal, body limit 64KB, FOR UPDATE, duplicate skip, COD counted only once (status='expected').
- Returns sound: Create loads the order with FOR UPDATE (orders.GetInTx), overReturned blocks a piece returned twice, case edits lock the case.
- Collections sound: remit locks the row (pgstore.go:89,148), tabSQL builds only from the fixed statuses list.
A2c billing sound: EasyKash callback HMAC-SHA512 + hmac.Equal, only status PAID, MarkPaid locks pending row, refuses underpaid, idempotent (paid row skipped), price EGP stored *100 as piasters.
A2d/A2e partial sound: incoming webhooks all verified (meta X-Hub-Signature-256 + verify_token constant time, carriers, easykash); outgoing store webhooks resolve at dial time, public IPs only, no redirects, timeouts; no other fetch of user URLs; uploads sniff type + decode image, size capped.
- Helpers bench (2026-12-08, known answer F-A1): kimi-k3.1-pro right 24s, glm-5.4 right 15-28s. Region stays EU/US (owner: "اعمل الصح"; working models suffice, code stays in EU/US). Two bench loops ran at once once (my TaskStop left the first loop): kill every opencode.exe/timeout.exe before a new run.
- Helpers (2026-12-08): gpt-6-luna hangs with no output (twice); deepseek-v4-pro blocked (owner's OpenCode region setting). Known OpenCode issue: `run` can hang silently; always wrap in `timeout 180` and treat exit 124 as a hang. Benchmark of 11 Go models running (scratchpad bench/summary.txt).
- F-B1 P2 FIXED (pushes only, polls use our clock; hooks_order_pg_test) carriers/hooks.go:107 a late older event (e.g. in_transit after delivered) overwrites the shipment status backwards; Event.At exists but is not compared. Fix: skip when ev.At is before the last event's At (or status rank lower). Verify: hooks_test with out-of-order events.
- Left in A2b: returns, collections, damaged, carriers (webhook signature, duplicates), pricing, sweeps.
- To check in DB (A3): every table with tenant_id has FORCE RLS + policy (29 FORCE files, 57 ENABLE lines).

## Progress log
- 2026-12-08: A0 done: worktree review2, lane in NOW.md, inventory above.
- 2026-12-08: owner: fix directly, no waiting, never stop. F-A1, F-A2, F-A3, F-B1 fixed + tests; go test auth/team/carriers green on testdb, go vet clean. Helpers: glm-5.4 main, grok-4.7 backup (bench: all right but gpt-6-luna hangs); runner scratchpad helper.sh (timeout + retry on grok). A4 dashboard audit running.
- 2026-12-08: A3 RLS: 73 tables with tenant_id, 61 FORCE RLS + policy; 12 without by design (lookups before the store is known or id-only queues, each explained in its migration): ad_link_codes, ads_linked_tenants, ai_tool_tokens, message_links, meta_channel_routes, meta_outbox, orders_sweep_due, pay_codes, store_domains, subscription_notices, wa_click_tenants, wa_outbox_due. Left for A6: server DB role must not have BYPASSRLS.
- 2026-12-08: A6 server read: load 0.4, RAM 0.8/12 GB, disk 8%, up 15 days; api/worker/nginx/postgres/redis active; DB/Redis/API/SMTP bound to localhost only; ufw 22/80/443; certs valid 82 days, certbot timer on; 0 pending security updates; DB role koko no super/BYPASSRLS. Backup daily 03:30 OK, encrypted to R2 (crypt over koko-r2), restore test weekly OK (last 2026-12-04), monitor every 5 min.
  - F-S1 FIXED on server: logrotate failed daily (duplicate /etc/logrotate.d/cloud-init next to cloud-init-base, identical); old file moved to /root/logrotate.d-cloud-init.bak-before-review, logrotate runs clean (0 errors). Back: move it back.
  - F-S2 P3 off-site copy fails attempt 1 every day (NotImplemented from R2 on rclone v1.60.1), succeeds on attempt 2. Fix: newer rclone (official .deb), test one manual backup first.
  - F-S3 P3 failed unit systemd-networkd-wait-online (boot-time only, harmless; mask if noisy).
- 2026-12-08: A5 partial: only raw HTML in all apps is storefront ThemedHome sections, cleaned server-side by bluemonday allow list (themes/clean.go); theme CSS block-listed (themes/store.go:47), rendered client-side as <style> text only (no server render), so no breakout.
- 2026-12-08: A7 live: PostgreSQL NOTIFY on commit, every API server LISTENs, 64-event buffer drops slow clients, heartbeat ping; dashboard reconnects with backoff and reloads all after reconnect. Fixed: live.ts stops on 401/403 (with F-A2), tsc green.
- 2026-12-08: A2d WhatsApp outbox sound: claim with FOR UPDATE SKIP LOCKED, sends with no lock open, retry backoff 2^attempts up to 60 min. Note P3: at-least-once (crash between Meta send and marking sent can resend once); Meta has no idempotency key, accepted.
- F-R1 P2 FIXED carts/stats.go: abandoned-carts report counted UTC days (Egypt is UTC+2/+3): a cart left 00:00-02:00 Cairo fell on the day before, "today" started 2 h late; now Cairo days + range capped at a year (TestStatsCairoDays).
- F-T1 P2 FIXED (tidy + correctness): Cairo time loaded in 10 places, each falling back to fixed +2 (or UTC) without zone data, wrong in Egypt summer time; now one egypt.Cairo (internal/platform/egypt/time.go) with time/tzdata embedded.
- Note: ads/handler.go + ads/sources.go keep UTC days (Meta reports spend by the ad account's own day); check in A2d rest.
- F-P1 P2 OPEN (needs a number, Egyptian mobile CGNAT shares addresses): POST/PATCH /store/carts have no per-address limit (storefront/handler.go:35-38); a script can register many carts with other people's phones, each later gets a recovery WhatsApp (weekly cap per phone holds, recovery.go:29) at the store's Meta cost. Option: limit carts whose phone changes, e.g. 30 distinct phones/hour per address.
- F-P2 OWNER DECISION (privacy): tracking by phone (storefront/tracking.go:139, owner 2026-12-02) shows items, total, payment of any phone's orders to whoever types the number; no name/address. Option: send a one-time code before the list.
- 2026-12-08: headers live (dashboard + cocoorders.com): HSTS 1y, nosniff, X-Frame DENY, CSP frame-ancestors/base-uri/object-src, Referrer, Permissions. Hardening option P3: CSP script-src 'self' on the dashboard.
- 2026-12-08: full Go suite green on testdb (49 packages, 91 s) after F-R1/F-T1.
- 2026-12-08: A4 dashboard (helper glm-5.4, 21 leads, each checked by Claude):
  - FIXED: CSV formula injection (export-csv.ts escapeCell, test); bulk actions opened one approval window per request and each cancelled the last (client.ts shares one window, test); return wizard wiped choices when the order's cases arrived (mergeLines, test); 18 time formatters used the device zone (now Africa/Cairo); fixed shipping amount without formatMoney; platform panel writes now need X-Koko-Client (server + api.ts, test); sheets.check.ts hand-run script now a vitest test.
  - REJECTED: HISTORY_STATUS / res.data fallbacks (server values fixed by DB CHECK); design-request links (server allows http/https only, React 19 blocks javascript:).
  - C1 returns balance FIXED (server writes balance on every case, accepts and ignores it on input; dashboard customerBalance reads it; balance_json_test). OPEN C1: [lost shipment FIXED on server: carrier share must be below the loss, shipping cost not negative (TestLostRefusesImpossibleAmounts); screen loss uses the same cost-by-name as the server, kept as a preview], money-forms.tsx:55 is a preview of the server step (kept), money-forms.tsx:55 pay-on-delivery. Plan: server preview endpoints (orders edit preview, return case balance in the case JSON).
  - OPEN P3: client.ts:127 sign-out only on JSON 401 code unauthorized; dialogs.tsx:13 Escape closes two stacked dialogs; notify.ts:143 openPage pushState; print/frame.ts:69 iframe kept when onload never fires; ui/sidebar.tsx 589 lines; window shell repeated in 17 files (tidy T).
- 2026-12-08: A9 deps: govulncheck no vulnerabilities; npm audit --omit=dev 0 in dashboard, storefront, landing; every declared dependency imported.
- 2026-12-08: A5 koko-pay: device key in flutter_secure_storage (good); receipts (amount, sender phone, reference) in app-private SharedPreferences. FIXED: android:allowBackup=false + fullBackupContent=false (Google backup copied receipts off the phone; a restored secure-storage key cannot be read and breaks sign-in). Not built here (no Flutter SDK check yet).
- F-C1 P2 FIXED (needs first CI run to confirm): new .github/workflows/koko-pay.yml (analyze, test, debug apk), separate from CI so Deploy never waits on it.
- 2026-12-08: A5 storefront (Claude): checkout prices only from the catalog (CartItem = ids + quantity), cleanItems caps lines and quantity, refuses negative; checkout locks the cart FOR UPDATE and answers the same order when it already has one (double tap = one order).
- 2026-12-08: A5 landing: lang=ar dir=rtl, title, description, og tags, robots.txt and sitemap.xml live (200). P3: no rel=canonical.

## Load test coverage (owner 2026-12-08: "everything, literally")
- Covered: dashboard lists + search + reports + every other dashboard GET page (30); store pages; cart; cart+checkout; merchant confirm; Meta webhook signed burst.
- Not yet: carrier hooks + EasyKash callback (need seeded hook secrets / test keys); SSE /events many connections; login (bcrypt cost, limiter); worker throughput (sweep, wa outbox, meta_inbound); edits (products, settings, returns wizard); Meta Graph pages (external, mock only).
- Runs: 48005231434 (main, 3000 stores), 48006063527 (review/full-2, checkout+confirm+Meta).

## Stop point (owner 2026-12-08: merge, publish, document, stop; continue later)
- PR #97 merged when Go API + e2e passed (= deploy). Next session: check deploy green, live-smoke, server schema and logs.
- Left: load test rerun (COD + WA channel fixes, insights speed), carrier hooks + EasyKash in load test, returns/edits in load test, overview report 0.7 s on big stores, zero-downtime deploy, live feed restart after 403, CoCo Pay CI (Flutter pinned 3.29.3, AGP 8.7.3), A2d/A2f review rest, A13 cleanup, H1 handoff test, Z1 readiness report.
- Owner decisions: F-P1 cart limit per address, F-P2 phone tracking privacy; backups more often than daily (cost).
- 2026-12-09: branch review/full-3 from main. Load test + Bosta pushes + CoCo Pay incoming transfers; live feed retries every minute on 403. Reviewed mcp (hashed tokens, tenant filter, 120/min), mail (no header injection, deadlines): sound. Overview report 0.7 s on 300k store uses index-only scans: kept. Zero-downtime deploy needs a second API instance behind nginx: server change, waits for owner OK.
- 2026-12-08: P3 checked, no change needed: print frames already removed (afterprint + 60 s), openPage pushState+popstate is how the router listens, 401 signs out only on the API's own code (an nginx 401 must not), landing canonical skipped (one index.html serves /, /privacy, /terms; a fixed canonical would mislabel them). Next: read load run 48070511667, then PR.
- 2026-12-08: Notifications (owner yes): one source internal/notify (0084 ref dedupe, live notification.created), order notices only without a member (Actor.Member), chats, Meta disconnect/refused template, plan reminders; dashboard bell+toast via src/lib/notices.ts. Insights returns + daily profit by index. Left: per-kind on/off settings card; load run 48073107735; PR.
- 2026-12-08: A9: govulncheck 0, npm audit 0 (dashboard, store, intro), go.mod tidy. A13: staticcheck U1000 0, tsc noUnusedLocals 0; files over 450 lines: loadtest tool, ui/sidebar (vendor shape), whatsapp/worker (Koko Done parked), integrations/pgstore, metachannels/connect: one job each, left. PR 98 merged.
- 2026-12-08: A11: 42 config names all in docs/deploy; deploy has upload checksum, lock, rollback, two APIs. A12: pixel and CAPI share event ids (purchase-<number>, eventID on fbq), dedup holds.
- 2026-12-08: owner delegated ("do the right thing"): F-P1 30 phones/hour per address on carts; F-P2 phone-only tracking removed (number, with phone for pay); backups every 6 hours (installed, ran ok, offsite ok; backups /root/*.bak-6h).
- 2026-12-08: H1/A8: handoff already one state (NOW.md lanes + tools/handoff-status.mjs from git at every start, plans with Progress log, docs/adr for decisions, git log for changes); A8 proven live: this session resumed after two compactions from NOW + status alone. No new ceremony added (claims with expiry: lanes carry dates). PLAN_full_review.md deleted (replaced by this plan).
- 2026-12-08: Load test heavy phase fixed: checkout priced the cart inside its transaction with extra pool connections, 16 checkouts at once froze the API (30 s waves). Now priced before the tx, rechecked under lock (409 cart_changed). Order number reads the store max once. Store phase: 41 -> 732 req/s, 0 timeouts, checkout p95 1.4 s. Loadtest: reuse shipping company, lock waits logged, no-op flows not counted.
- 2026-12-08: A2b rest sound: returns settle locks the case (FOR UPDATE), money math consistent (exchange due vs balance checked by hand); damaged locks rows; uploads JPEG/WebP only, sniffed, size + side caps. FIXED: collections remit locks lines in one sorted order (no deadlock between two handovers); dashboard Escape closes only the top window (DialogShell + return wizard through ModalOverlay stack); PDF print frame removed even when it never loads. Left as is: window shell in 17 files (approved UI). A10 = load test results above. P1: owner decisions done (F-P1, F-P2, backups).
