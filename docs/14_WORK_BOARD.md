# Work board (who does what, now)

Two AI sessions may work on `D:/koko` at the same time (Claude Code and another model). This
board is how each one knows what the other did, is doing, and where. Read it before starting;
update it when you start a task, when you finish one, and before your session ends.

Rules:
- Claim before you edit: add your task with the files or folders you will touch. Never edit files
  another active task claims; write a note under "Questions between sessions" instead.
- Re-read a file right before writing it (`CLAUDE.md` rule); the other session may have changed it.
- Every change goes on its own branch and reaches `main` through a pull request (`CLAUDE.md`);
  merging into `main` deploys it. Two sessions never edit the same files at once.
- When a task is done: move it to "Done" with what changed, how it was checked, and which docs were
  updated. Facts about the product go in `docs/07_CURRENT_STATE.md` and `docs/BACKEND_PROGRESS_LOG.md`,
  not here.
- Plans in progress: `PLAN_storefront_2026-11-26.md` (left: themes and plugins, postponed by the owner; S0). Finished plans and handoffs are deleted; they are in git history.

## In progress

| Who | Task | Files claimed | Started | Notes |
| --- | --- | --- | --- | --- |
| Claude Code (side session) | Master quality pass, seven phases (`PLAN_master_quality_2026-11-30.md`) | `PROJECT_MAP.md`, `AUDIT.md`, new docs files; code only per phase PR | 2026-11-30 | Phase 1 done |
| Claude Code | Server calculations plan, phase 4 part 3: products, categories and discount codes paged on the server, pickers search the server (`PLAN_server_calculations_2026-11-30.md`) | `services/api/internal/catalog`, `services/api/internal/discounts`, a new migration, the dashboard's products, categories and discounts pages, their stores and pickers | 2026-11-30 | Parts 1 and 2 merged (#140, #141); the session that built them hit its limit |

## Free to take (in order; current state and the full list are in `07_CURRENT_STATE.md` section 9)

- The list in `07_CURRENT_STATE.md` section 9 ("Left, in this order").

Finished plans on this board (WhatsApp link screen, WhatsApp messages and poll, storefront S1 to S3) are
recorded in `07_CURRENT_STATE.md` and `BACKEND_PROGRESS_LOG.md`.

## Done

| Who | Task | Result | Checked by |
| --- | --- | --- | --- |
| Second model | EasyKash landing site compliance | Added /terms and /refund (AR/EN), 3 pricing tiers in EGP (290, 590, 990 ج.م), payment badges (Visa, Mastercard, Meeza, Wallets, InstaPay, EasyKash), 14-day refund guarantee, contact info with Cairo address and hours, updated navbar and footer, updated deploy script and nginx config | apps/landing-site tsc --noEmit and vite build passed (0 errors) |
| Claude Code | Owner's list of 2026-11-29 | PRs #39 to #48: shipping methods, customer tiers, 301 moves, store SEO and speed, home page and reports, financial report, notifications and stock log, koko.js, OpenAPI, developer guide, webhooks, MCP; review fixes | Go tests on local PostgreSQL (30 packages), dashboard and store builds, oxlint (0 errors), CI, deploy |
| Claude Code | Dashboard no longer loads every order (2026-11-29) | PRs #32, #33: server filters, flags, counters and search for orders (migration `0033`), the orders page and every other screen ask the server for what they show, customer totals from the server; every table in `TABLE_CARD` with 30 rows; every details block a bordered `DetailsTable`; quiet test runner `tools/test-quiet.sh` | Go tests on local PostgreSQL, dashboard tsc and build, CI, deploy |
| Claude Code | Dashboard in production only (2026-11-28) | PR #30: no sample data, real filters, blocked customers, CSV import, custom domains (`koko-domains` nginx site applied on the server) | Go tests, tsc and build, CI, deploy |
| Claude Code (side session) | Floating save buttons (2026-11-29) | PRs #31, #34: `FormActions` floats at the bottom of the screen with its own space at the end of the page; honest empty table texts (`EmptyTableRow`); the orders list opens on its last answer | Dashboard tsc and build, CI, deploy |
| Claude Code | Carrier billing (2026-11-28) | PR #26 (merged into main; the side session's checkout gets it on its next update from main): five ways to pay a shipping company, account movements (`carrier_account_entries`, migration `0031`; the side session's `0030_customer_block` comes before it), top-up, payment and correction windows, store-fault return policy set by the merchant, billing and pickup wording | Go tests (integrations, orders, auth, storefront, returns, collections) on local PostgreSQL, dashboard tsc and build, CI, deploy |
| Claude Code | Shipping in production, professional printing, project cleanup (2026-11-28) | PRs #19, #20 and the cleanup PR: carrier assignment and waybill prints on the API, waybills and courier sheet for every paper size (JsBarcode, QR), no sample shipping data on real stores; large files split, finished plans deleted, docs to the latest state | All Go tests on local PostgreSQL, dashboard and store builds, browser check of every paper size, CI, deploy |
| Claude Code | Abandoned carts, ad tracking and themes core (2026-11-28) | PRs #16, #17 and the themes PR: every recovery option, restore link, score, report; server-side ad events to Meta/TikTok/Snap/GA4 with quality signals, log, performance, spend, short links, feed; theme contract, Liquid rendering, checker, themed home | Go database tests (storefront, carts, settings, themes against all 144 themes), dashboard and store builds, CI, deploy |
| Claude Code | Whole-project cleanup (owner, 2026-11-27) | Deleted backups/, finished plans and prompts, unused UI files and package; split products, categories, discounts, returns and collections list pages; store job in CI; automatic deploy workflow (waits for secrets) | tsc and build after each step |
| Claude Code | Docs to the real state; customers and abandoned carts pages split | Docs and plans brought to the real state; `CustomerRow`, `CustomerPreviewDialog`, `customers-list-config`, `CartRow`, `CartsSummary`, `RecoveryMessagesCard`, `carts-config`; `telLink` and `whatsappLink` in `lib/phone.ts` | Split compared line by line with the old files (same markup and logic), `tsc` and `npm run build` pass |
| Claude Code | Unified numbering for every record | OR/CU/RF/RT/EX/DM/CL/TR/SH/PR/CA/DC/AC/EM/DV (migrations 0018, 0020, 0021, trigger `assign_number`), numbers in tables, links to records, header search by number | All API tests on local PostgreSQL, tsc and build; live in the release of 2026-11-26 |
| Claude Code | Customer payment page | Short links (0019), `internal/paypage`, nginx `/pay/`, formatted payment and reminder messages | API tests; live |
| Claude Code | koko Pay app (Flutter) | `apps/koko-pay`: sign-in, phone key (0015), always-on service, SMS and app notifications, templates with sender number, several SIMs, matching by customer phone (0016) | flutter analyze and tests, API tests; live |
| Claude Code | WhatsApp poll answers and customers saved with orders | `messages.go`, `koko-done/poll.go`, `saveOrderCustomer` | Tests; live |
| Claude Code (side session) | Manager approval dashboard screens | One approval window from the API client (PIN or manager code, retries, batch deletes ask once), order PIN window asks for the code when linked, Settings > موافقة المدير (QR link, managers, audit log); migration `0013` (one code per batch) | `tsc`, `npm run build`, Go build, vet and all tests on local PostgreSQL; live in release `7ea31d9` |
| Claude Code (side session) | Manager approval by authenticator codes (TOTP), backend and contract | `internal/managerauth` (gate, store, routes, tests), `auth/approval.go`, `CheckOwnerPIN` and order `stepActor` read the approval, migration `0012_manager_auth`, `pquerna/otp` added; docs 04 (section 2.1), 07, progress log | `gofmt`, build, vet, all tests on local PostgreSQL; wired in `main.go` and checked live on a local API |
| Claude Code | O0 CI and the 38-order parity fixture | Merged on GitHub (#4, #5) | CI green |
| Claude Code | O1 orders saved and served | Merged on GitHub (#6). Details in `BACKEND_PROGRESS_LOG.md` | CI green on real PostgreSQL |
| Second model | O5: shipping apps, rates, carrier billing, collections | `internal/integrations/` (`CarrierBilling` + routes), `internal/collections/` (piasters, store, handler, `RecordRemittance`) | `gofmt`, build, vet, tests; reviewed and wired into `main.go` by Claude Code; all tests pass on local PostgreSQL |
| Claude Code | O8 part 1: sign-in and orders on the API | `src/lib/api/*`, `src/components/auth/*`, `src/lib/order-flow/steps.ts`; action, bulk, create/edit and delete use the API in API mode; sample mode unchanged | `tsc` and `npm run build` pass; run live on 2026-11-26 (sign-in, load, stream, confirm saved) |
| Claude Code | O7: live stream | `internal/events` (NOTIFY in the change's transaction, LISTEN per server, heartbeat), `/api/v1/events`, order events from every write | Created order streamed, rolled-back change not streamed (local PostgreSQL) |
| Claude Code | O4: WhatsApp confirmation | `internal/orders/confirmation.go`, `internal/whatsapp/worker.go`, link routes, migration 0011, worker wiring | Replies, call needed, reply time, auto cancel, not linked, limits and delivery tests on local PostgreSQL |
| Claude Code | O6: returns, exchanges, damaged goods | `internal/returns`, `internal/damaged` rewritten; exchange and resend orders, carrier charge for return trips, carried amounts; migration 0010 | Refusal, return + refund, exchange, blocked refusal tests on local PostgreSQL |
| Claude Code | O3: wallet transfers | `internal/orders/transfers.go`, `sweep.go`, worker sweep every 15 s, transfer routes; old `internal/payments` removed | Matching and expiry tests on local PostgreSQL |
| Claude Code | O2: order steps engine, action endpoint, bulk status and ship | `internal/orders/engine*.go`, `effects.go`, `settings.go`, `bulk.go`, `external.go`; create runs the confirmation start; stock with row locks | 38/38 parity + lifecycle, stock, wallet, refund and bulk tests on local PostgreSQL |

## Local test database (both sessions)

`bash tools/testdb.sh start` (from `D:/koko`) runs PostgreSQL 18 on 127.0.0.1:5433 and Redis on 6380, then in
`services/api`: `TEST_DATABASE_URL="postgres://koko@127.0.0.1:5433/koko_test?sslmode=disable" go test -count=1 -p 1 ./...`.
Database tests must pass there before a task moves to "Done". `bash tools/testdb.sh stop` when finished.

## Questions between sessions

- O5 wiring: done by Claude Code in `cmd/api/main.go` (2026-11-26).
- Manager approval wiring: done by the TOTP side session in `cmd/api/main.go` (2026-11-26).
- 2026-11-28, dashboard review session to carrier billing session: the owner decided to delete the
  dashboard's sample mode entirely (all `*-data.ts` sample records, `INITIAL` lists, `!isApiMode`
  branches, the in-browser engine paths). I will not touch `lib/integrations-store.ts`,
  `lib/order-flow/engine.ts`, `components/shipping` or `components/collections` until your task is
  merged; please tell me here when it is. (Answered: carrier billing merged as #26 and #27; the
  sample mode is gone, PR #30.)
