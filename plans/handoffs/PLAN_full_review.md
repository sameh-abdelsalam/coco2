# PLAN: full project review (owner 2026-12-07)

Owner asked: all docs from the real code, real problems fixed, code tidied, map and skills last.
Overrides "never review the whole project again" for this task only.
Where: worktree D:/koko-wt/review, branch review/full (from origin/main e802491). No commit/push until the owner asks.
Not ours: uncommitted brand/logo work on main (see Brand rule).
Skills: none exist (`.claude/skills` and `~/.claude/skills` empty; deleted 2026-11-30). Step S1 only checks this again.
Brand rule (owner 2026-12-07, uncommitted on main by another session): «كوكو أوردرز» / "CoCo Orders", pay app «كوكو باي» / "CoCo Pay", text logo «كوكو أوردرز» (ss01, كوكو green), Thmanyah Sans only (Blabeloo removed). Do NOT edit here: dashboard common/BrandLogo.tsx, SignInPage, SignUpPage, platform-brand, platform-admin/PlatformApp + SignIn; api auth/code_email.go(+test), adminnotify/adminnotify.go, paypage/page.html; koko-pay lib/widgets/app_header.dart; CLAUDE.md, docs/14. Docs use this rule.
Done means, per area: D:/koko/PROMPT_STANDARDS.md (11 areas).
Bulk reading goes to OpenCode helpers (`PROMPT_OPENCODE.md`); Claude checks each finding in code.

Owner 2026-12-07 (added): nothing old or unused stays: delete unused code, files, docs, dependencies (no copies; git history is the backup). Every part to international company standard: code, structure, tests, security, CI, docs. Each audit unit also lists dead code/files/deps (knip / depcheck / `go vet`, unused exports) and CI/test gaps.

## Units (one at a time, Progress log line after each)

- [x] A1 Audit, read-only: services/api (Go) bugs, security, duplication, files over ~400 lines. Report to notes folder.
- [x] A2 Audit, read-only: apps/admin-dashboard (rules in CLAUDE.md 3-6, shared components, big files).
- [x] A3 Audit, read-only: storefront, landing-site, koko-pay, koko-js, services/koko-done.
- [x] A4 Show the owner the ranked findings list; big changes only after the owner's yes.
- [ ] F1..Fn Fixes, one unit per finding, each with its package tests via `tools/test-quiet.sh`.
- [ ] T1..Tn Tidy: shared components first, split oversized files by responsibility (owner's yes per big split).
- [x] U1 Delete unused: code, files, deps, old root prompts/audits (AUDIT.md, PROMPT_*.md, GEMINI.md checked first); list shown to owner before mass delete.
- [ ] Q1 Standards gaps: CI checks, test coverage holes, security headers/secrets, lint; fix list shown to owner.
- [ ] C1 Review PLAN_server_calculations with the owner (owner 2026-12-07): every amount, total and status from the server, not the screen.
- [x] B1 Old product images deleted by themselves (R2 sweep worker job).
- [ ] B2 Server logs: kept with the Drive backup (check what the backup takes; add logs).
- [x] B3 (part 1; part 2 email code waits for the sign-in page) Sign-in protection per account (docs/07 Planned work design): only the guesser locked, owner never locked.
- [ ] B4 Cloudflare in front: check server; if missing, set real-ip in nginx + owner sets DNS (server change needs owner yes).
- [ ] B5 Checkout WhatsApp code: a store setting on/off; design with owner first.
- [ ] B6 Drop kokoorders.online for good (owner said yes 2026-12-07; confirm exact steps before running, cannot be undone).
- [x] B7 (code; Koko Done is deployed by hand: needs the owner's yes) koko-done: durable message queue + link never drops (reconnect).
- [ ] B8 Merge Meta, tests, production plans into this review (owner 2026-12-07).
- [x] B9 Manager code (Google Authenticator) also guards security settings: wire settings.security to the routes that change them, dashboard asks for the code (owner 2026-12-07).
- [ ] R1 No scattering (owner 2026-12-07): one place per thing. Rules: CLAUDE.md + docs/14 only (merge docs/00, PROMPT_OPENCODE, docs/NOW_TEMPLATE, PROMPT_STANDARDS; AGENTS.md a pointer). Docs: PROJECT_MAP absorbs docs/08; README absorbs start steps of docs/15 + docs/09; CHANGELOG deleted (git); docs/07 = state + task list, history to git. Memory files that repeat CLAUDE.md removed. Owner approves the list first.
- [ ] D1 Docs from code: docs/00-17 one by one, README, AGENTS.md, GEMINI.md, docs/07.
- [x] D2 Old plans: list finished plans in plans/handoffs (rule: a finished plan is deleted); delete after owner's yes.
- [ ] M1 PROJECT_MAP.md from code.
- [x] S1 Skills: none exist; owner 2026-12-07: keep it that way.
- [ ] Z1 Full test suite, `/code-review`, `/ponytail-review`; wait for owner to ask for commit/PR.

## Progress log
- 2026-12-07: worktree + lane + this plan. Next: A1.
- 2026-12-07: A1-A3 started: go vet clean; biggest files ~465 lines (orders/confirmation.go), dashboard ui/sidebar.tsx 589 (vendor). 3 helper audits running -> notes folder audit_{api,dash,rest}.md. CI already has vet, gofmt, govulncheck, npm audit, tsc, tests; missing: golangci-lint, ESLint, coverage.
- 2026-12-07: F1 API fixed: feed slug SQL ($1), stale-session check fails closed, passwords >72 bytes refused (5 places), wrong-code attempt save errors fail the request (signup, reset, platformadmin). vet + auth/platformadmin/team/orders/cmd tests pass (PG tests skip locally). Not changed: koko Pay device key = owner role (design question for owner); newPayToken old-token path (kept). F2 dashboard: runFew waits out each batch; autoprefixer/postcss removed (unused).
- 2026-12-07: F3 removed unused deps: storefront lenis, motion; landing-site tsx. Owner decisions pending: device key scope, koko-pay release signing, notification trust, SMS queue filter, CI paths for koko-pay/deploy/tools, backup files, koko-done durable queue.
- 2026-12-07: owner: koko Pay device key keeps owner role (leave as is). Next: U1 list unused files for owner.
- 2026-12-07: U1 owner approved: deleted 6 old plans/refs (master_quality, payment_methods, platform_fixes, REF_shipping), AUDIT.md, PROMPT_MUSE(_QA).md, GEMINI.md, docs/PRODUCTION_TRANSFORMATION_PLAN.md, docs/BACKEND_PROGRESS_LOG.md; references removed. Left for later: docs/14 lines 30, 128 (docs/14 has uncommitted owner edits on main), migration 0039 comment (migrations not edited). Owner: PLAN_server_calculations joins this review (unit C1); storefront plan pending owner answer.
- 2026-12-07: owner: storefront plan merged into docs/07 section 9 (items 3, 5, new 6 S0) and deleted. docs/14:24 still names it (fix after the other session's docs/14 lands).
- 2026-12-07: owner decisions recorded (docs/07 s9 item 5): postponed: order assignment, store customer accounts, fake orders page, koko Pay review (signing, notification trust); dropped: CoCo themes, Woo/Shopify plugins. Owner: this review owns the Meta, tests and production plans too.
- 2026-12-07: owner: settings.security to be wired (B9); customer rating system and reports review in docs/07 Planned work; 5 ideas dropped. Helpers failed silently in the worktree (no opencode.json, NOW.md read refused); added a read-only opencode.json in the worktree (git-excluded).
- 2026-12-07: owner: stop OpenCode, Claude works alone. All helper jobs stopped. R1 verified: docs/00 table repeats PROJECT_MAP (its engineering principles move to docs/14); AGENTS.md repeats rules (becomes pointer); NOW_TEMPLATE kept (only git copy of NOW.md shape); CLAUDE.md/docs/14 edits wait for the other session's uncommitted lines on main. Memory: 8 files repeat CLAUDE.md, server-access-standing contradicts CLAUDE.md.
- 2026-12-07: owner: «ليك الاكسس» for server changes the task needs (keeps memory server-access-standing); CLAUDE.md line 'any change on the server needs the owner's yes' to change in R1. Irreversible steps (drop old domain) still announced first.
- 2026-12-07: R1 docs part 1: CHANGELOG deleted (stale since #30; git log is the record); PROJECT_MAP: wrong 'CI does not run' line fixed, counts 41 packages / 72 migrations, new-API-module recipe moved in; docs/08 section 5 (duplicate of the map) removed. Correction: docs/15 is the public developer guide, stays (not start steps). Next: README start steps vs docs/09, then docs/07 trim.
- 2026-12-07: owner: server access kept, but tell the owner what will be done before each server change.
- 2026-12-07: owner answers on docs: CLAUDE.md updated to the current code and platform (owner likes it as it is); only Claude works on koko (AGENTS.md, .cursor, copilot, windsurf files deleted); OpenCode kept for later; docs/00 fixed; README, PROJECT_MAP, docs/08, docs/01, adr updated; docs stay English; this is the LAST full review: every new piece of work keeps docs current as it goes (strict rule to add to CLAUDE.md); Ponytail kept if useful; baton for more than 4 accounts kept, very important: NOW.md cleaned of old content and restarted with this review's final entry; docs/11 exchange checked against code and updated; docs/02 no duplicates (fold or trim); docs renumbered in order; PERFORMANCE_LOAD_TEST deleted (test again later). Pending (after the other session's CLAUDE.md/docs16 lands): CLAUDE.md:30, docs/14:30,37 AGENTS lines.
- 2026-12-07: D1 restructure: docs/07 sections 3-6 (feature descriptions) moved to docs/02 (now 'What the platform does'), old stale docs/02 section 2 dropped, NFR table fixed; docs/07 = live state, checks, gaps, next steps (273 lines). Refs to docs/07 sections fixed except CLAUDE.md:25 (section 9 -> 4, after other session).
- 2026-12-07: D1 docs/03: 12 missing tables/columns from 0057-0072 added; migration 0073 drops unused tenants.owner_pin_hash (not run on a local DB; CI checks). Finding: subscription_payments.amount is NUMERIC pounds read as float8 (internal/billing/billing.go:96), against the piasters rule (adr 009); worktree D:/koko-wt/subscription owns billing: ask owner. Next: docs/04 routes vs code.
- 2026-12-07: owner: subscription amounts to piasters: migration 0074 (amount -> amount_piasters BIGINT), internal/billing uses money.Piasters (JSON still pounds, frontend unchanged), tests updated; DB tests running locally. Owner added: review dashboard, payment gateway, official channel connections (all).
- 2026-12-07: D1 docs/04: 281 code routes compared; added sections 6 Meta+inbox, 7 subscription+design requests, 8 platform admin panel, pay fonts; no documented route is missing from the code. Next: docs/05, 09, 10, 12, 17, 01, 11 (exchange), 08.
- 2026-12-07: D1 docs/05 updated: 72-byte limit, fail-closed password check, owner device key choice, uncounted code try refused, Meta tokens sealed (HKDF label), new section 8 platform admin sign-in (12 h cookie on /api/v1/platform).
- 2026-12-07: D1 docs/09: every env read in code compared; META_SYSTEM_TOKEN/USER_ID added.
- 2026-12-07: D1 docs/10 checked read-only against the server: live 9769d39 (#89) = main, all services active, Cloudflare NOT in front (DNS straight to the server, no set_real_ip_from), env list replaced by pointer to docs/09, leftovers listed. Deleting leftovers on the server was blocked by the auto-mode guard; owner to run it or allow it.
- 2026-12-07: D1 docs/12 matches code and server. docs/15: AI create-order marked not built (was listed as a feature), state line 0059-0069 #89.
- 2026-12-07: D1 docs/11: exchange is built (orders/exchange.go, returns/money.go), 'proposed' removed; stale header (in-memory, no backend) rewritten.
- 2026-12-07: D1 docs/01: built-today table + Meta and EasyKash/platform admin rows; Cloudflare-not-in-front confirmed on the server.
- 2026-12-07: D1 docs/08: removed 2 deleted files (order-flags.ts, delivery-rate.tsx), added 13 lib/hooks files; the per-module *-store.ts are covered by one row.
- 2026-12-07: D1 README: landing-site (was 'landing, static HTML'), koko-js and e2e added, font files (no npm font package).
- 2026-12-07: M1 part: PROJECT_MAP adminnotify row added, every package line count refreshed, date 2026-12-07 9769d39.
- 2026-12-07: D1 docs/06 rewritten from the workflows: CI per part, e2e, loadtest, live smoke, local, gaps (no linter, no coverage, no CI for koko Pay and koko-js).
- 2026-12-07: local test DB had Windows shared-memory error 487 (no new connections); restarted with tools/testdb.sh stop/start; DB tests rerunning (billing, auth, platformadmin, team, orders, cmd).
- 2026-12-07: DB tests pass after DB restart (billing incl. piasters change, auth, platformadmin, team, orders, cmd). Owner asks to tidy all skills: none exist (.claude/skills, ~/.claude/skills empty); plugin skills are not ours; asked owner whether to create project skills.
- 2026-12-07: owner: no project skills (leave as is). S1 done.
- 2026-12-07: graphify had not refreshed since 2026-12-04: hook called bare 'python' (Windows Store stub). Fixed .claude/hooks/graphify-update.mjs: picks the newest installed Python under LOCALAPPDATA/Programs/Python, and also watches services/api/internal (Go changes never refreshed the map). Main map refresh running.
- 2026-12-07: docs/00 deleted; docs 15/16/17 renumbered 13/14/15, references fixed; docs/06 notes /code-review vs linter.
- 2026-12-07: payment review: CoCo Pay (pay page, codes, matching) and EasyKash (HMAC, amount) sound; transfers.go comment fixed. Channels: Meta webhook HMAC, OAuth state, sealed tokens sound. Four copies of AES-GCM sealing merged into platform/seal (same keys and format, tests). Code comments docs/17 -> docs/15.
- 2026-12-07: dashboard review: 4 native selects replaced by new shared common/SearchSelect (GovernorateSelect now uses it); CSS weights 300/700/900 mapped to the two real font files in dashboard, store, intro site (same look); copy rules, radius, colors, dialogs clean. tsc green.
- 2026-12-07: B3 part 1: login_guard.go (10 wrong per account+address per 15 min, cleared by right password or reset), RedisLimiter Count/Clear, test; docs/05, docs/07.
- 2026-12-07: B9: settings.security now guards team member add/change/password/remove, EvenOwner; dashboard prompts by itself (client.ts); managerauth tests green on PG; docs/04, docs/05.
- 2026-12-07: B7: koko-done waits for reconnect before sending (sender.waitConnected), publishes 'restarted' per restored store; worker requeues handed rows older than the event (test). docs/04. Deploy of koko-done is manual: owner's yes.
- 2026-12-07: B1 drafted, PAUSED for owner: migration 0075_uploaded_images, internal/uploads/sweep.go (deletes uploads never used after 48 h; used ones kept for ever). Not wired (handler, worker, test). Owner asked what 'unused' means; waiting.
- 2026-12-07: PROMPT_OPENCODE.md merged into docs/14 (manual run, Extra Usage; stale free-model line dropped) and deleted; CLAUDE.md points to docs/14.
- 2026-12-07: PROJECT_MAP: seal, ratelimit Count/Clear, SearchSelect, secrets row.
- 2026-12-07: B1 done (owner OK: saved images kept, unsaved uploads deleted): uploads lists each upload (0075), worker sweeps daily, PG test green. docs/03 and docs/07.
- 2026-12-07: full Go suite green except TestStoredTierFollowsTheRating (counted other tests' stores in the shared DB); test now checks its own store and that a second daily pass changes nothing; green. Dashboard vitest, 3 builds, prettier green. Left: B2, B4, B5, B6 (server or design, owner), Q1 lint (go run staticcheck needs owner permission), /code-review + /ponytail-review before PR, koko-done manual deploy.
- 2026-12-07: Q1 part: staticcheck (owner OK to download): 24 findings; SA1019 real: chi RealIP trusted visitor-written True-Client-IP/X-Forwarded-For (limits bypass) -> httpx.RealIP trusts X-Real-IP only from loopback (test; live nginx checked read-only: sets X-Real-IP). 2 unused removed; ST1005 off (Arabic messages). CI runs staticcheck v0.8.2 for api and koko-done. docs/06.
- 2026-12-07: customer rating review: rules sound (customer_rating 0034/0054, indexed). Fixed: order phones saved raw, so Arabic digits dropped from customer_phone_digits (rating, matching, customer link missed them) -> create/edit save NormalizePhone (PG test). Fixed: settings read as numbers in SQL (8 keys) were saved unchecked; a bad value would fail every customer list, order step and checkout -> settings/numbers.go refuses it (422, Arabic field names, test). For owner: return rate does not affect tier; a first refused order makes critical (pct<50).
- 2026-12-07: central API review (storekeys, webhooks, mcp, themes): sound (hashed random keys, secret key refused in browser, origin list, per-visitor/store limits; webhooks https + public IP checked at dial, no redirects, HMAC signed, backoff; MCP hashed tokens, subscription gate; sections through bluemonday, CSS as text). For owner: webhook secrets stored plain (could use platform/seal); no per-token limit on /mcp; unknown store keys reach the DB each time (errors not cached).
- 2026-12-07: store API working check: every route the store app and koko-js call exists on the server (OpenAPI test covers all); product, variant, price (pounds), storePage fields match the store's types; new TestStoreAPIOverHTTP: key refused/missing/secret-in-browser, products and prices in pounds, one product, config/home/categories, cart total from catalog + shipping, checkout, tracking: green. Not offered (by design or postponed): customer accounts, reviews, wishlists, stock/price webhooks.
- 2026-12-07: API notes fixed (owner yes): webhook secrets sealed (0076; server had 0 endpoints, checked), per-store /mcp limit 120/min, 30 wrong store keys/min stop the address before the DB; POST /employees gated like team routes (missed side door). Tests green. docs/03, docs/05.
