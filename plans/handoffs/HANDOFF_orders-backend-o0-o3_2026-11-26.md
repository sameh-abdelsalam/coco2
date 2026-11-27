# koko order management backend: O0 to O3 and O5 done locally, O6 next

> **Status (checked 2026-11-27):** History. O0 to O8 are finished and live; current state in `docs/07_CURRENT_STATE.md`.

**Date:** 2026-11-26
**Status:** IN PROGRESS
**Bead(s):** none (koko has no `bd` tool; bead steps skipped)
**Epic:** Complete order management, frontend and backend (`plans/handoffs/PLAN_orders_2026-11-26.md`)
**Chain:** `standalone-900f34fd` seq `1`
**Parent:** none — first in chain
**Prior chain:** none — first in chain

Git note: the koko note in the skill says "not a git repository", but that is out of date. Since
2026-11-26 D:/koko IS a git repository pushed to `github.com/sameh-abdelsalam/koko` (public). Work now
happens on the LOCAL branch `local/backend`, which is NOT pushed (owner's order). Commits are local only.

---

## Related Handoffs

- `HANDOFF_koko-backend_2026-11-25.md` — earlier session (Phase 0 baseline of the Go backend: contracts,
  first phased plan). Separate work stream, read for background only. Its "phases 4-9 done" claim was
  already corrected in `docs/BACKEND_PROGRESS_LOG.md` (they were rules only, not saved or served).
- `PLAN_koko-backend_2026-11-25.md` — older phase plan (Phases 1-10). Superseded for orders work by
  `PLAN_orders_2026-11-26.md`.

## Reference Documents

- `CLAUDE.md` — binding project rules (Arabic to the owner, no emoji, UI frozen, radius/motion/table
  rules, order-flow rules, two-session rule, current priority).
- `AGENTS.md` — the same rules for any other model; points to the work board.
- `docs/14_WORK_BOARD.md` — who does what now, claimed files, briefs (O5 done, O6 brief), local test DB.
- `plans/handoffs/PLAN_orders_2026-11-26.md` — phases O0 to O9 with rules and order of work.
- `docs/12_AI_COLLABORATION.md` — how instinct (owner's other assistant) works with us.
- `docs/04_API_CONTRACTS.md` — routes, now marked "(implemented 2026-11-26)" where done.
- `docs/07_CURRENT_STATE.md` — product state; backend line under "Next steps" item 0.
- `docs/BACKEND_PROGRESS_LOG.md` — per-phase log in Arabic (O0, O1, O2, O3, O5 sections).
- `docs/11_ORDER_LIFECYCLE.md` — the agreed order lifecycle (spec for O6 return windows).
- `docs/10_SERVER_ACCESS.md` — server facts; live check of 2026-11-26 added there.

## The Goal

The owner wants **order management finished completely, frontend and backend, and everything
connected to it**, thinking like an Egyptian merchant, following the existing system, and **without
any change to the frozen frontend style**. The Go backend in `services/api` must give exactly the
dashboard's results (same statuses, numbers and Arabic messages), save everything in PostgreSQL with
merchant isolation, and be built for scale. After the backend phases (O1-O7) come O8 (dashboard reads
and writes through the API, plus a login screen in the existing style) and O9 (deploy, with off-server
backups and monitoring before any real order). The owner said: "خلص الباك كامل دوقتي" (finish the whole
backend now), then: work locally, document as you go, run the skills, spend few tokens but keep
quality high, push to GitHub only at the end.

## Where We Are

- Branch `local/backend` (local only), last commit `6540a47` "O3: wallet transfers matched automatically".
- GitHub `main` has O0 and O1 merged (PRs #4, #5, #6). Everything after is local only.
- **O0 done:** `.github/workflows/ci.yml` (Go API with PostgreSQL 18 + Redis 8 services, Koko Done
  build/vet, dashboard typecheck + build). `apps/admin-dashboard/scripts/export-order-fixtures.mjs`
  writes `services/api/testdata/orders.json` (38 sample orders + expected results).
- **O1 done:** orders saved and served; parity 38/38; migrations 0008 (FORCE RLS + login policy) and
  0009 (derived columns + item position); idempotency middleware; owner PIN header; stock row locks.
- **O2 done (local):** order steps engine with action endpoint and bulk status/ship; create runs the
  confirmation start; entry points for other modules in `internal/orders/external.go`.
- **O3 done (local):** wallet transfers: incoming phone messages, customer reference, exact matching,
  waiting-time expiry, worker sweep every 15 s with a per-store advisory lock; old `internal/payments`
  removed.
- **O5 done (local, by the second model "Gemini 4 Hydrogen", commit `6aea1fa`):** `internal/integrations`
  (apps, rates, `CarrierBilling` implementation, routes) and `internal/collections` (piasters, store,
  handler, remittance through `orders.Store.RecordRemittance`). Reviewed and wired into `main.go` by me.
- **Local PostgreSQL 18.6** installed portable in `.tools/postgres` (data `.tools/postgres-data`,
  log `.tools/postgres.log`), started by `bash tools/testdb.sh start` on localhost:5433, db `koko_test`,
  user `koko`, trust auth. `.tools/` is git-ignored. It was running at the time of this handoff.
- **All Go tests pass on the local database:** run from `services/api`:
  `TEST_DATABASE_URL="postgres://koko@localhost:5433/koko_test?sslmode=disable" go test -count=1 -p 1 ./...`
- The second model ran out of its usage limit; O6 was moved to Claude Code on the board.
- Dashboard (`apps/admin-dashboard`) is untouched by this work except the export script.
- Server: no app deployed. nginx, PostgreSQL, Redis, koko-done, Postfix, OpenDKIM, fail2ban running;
  koko-api and koko-worker inactive (no binary); `/var/www/koko/dashboard` empty.
- GitHub auth: `gh` logged in as `sameh-abdelsalam` via browser flow (token `gho_...` in keyring);
  `gh auth setup-git` set git to use gh credentials (no account picker popup).
- `main` on GitHub is protected for everyone including admins (`enforce_admins` true), PR required,
  0 approvals, no force push.
- Untracked: `backups/2026-11-26-old-go-engine/` (copies of removed Go files: old orders engine.go and
  engine_test.go, whatsapp confirmation.go and its test, payments/*.go).

## What We Tried (Chronological)

1. **Upload project to GitHub for instinct.** First idea was a server folder; owner gave the repo URL.
   Initialized git in D:/koko with a `.gitignore` excluding `.access/`, env files, `node_modules`,
   builds, `.tools/`, generated graph except `GRAPH_REPORT.md`, and font files (licence). Scanned for
   secrets (none: only empty settings fields named token/secret). Pushed 644 files. Result: worked.
2. **instinct chat via file** → replaced with pinned issue #1 and PRs; owner then made instinct
   read-only: instinct only reads the repo and writes prompts the owner pastes into Claude Code.
3. **Branch protection** on `main`: first without admins, then `enforce_admins` on at owner's request
   (instinct used the owner's account, so it could bypass).
4. **GitHub token episode:** owner wanted to give me a token to stop permission prompts. Explained
   prompts are Claude Code's, not GitHub's; refused to take tokens in chat. Owner deleted the old token,
   which broke `gh` ("token in keyring is invalid"); fixed by owner running
   `gh auth login -h github.com -p https -w` in the terminal. Then a Git Credential Manager account
   picker popped up on push; fixed with `gh auth setup-git -h github.com`.
5. **CI dashboard job failed with `npm ci`:** lockfile missing `@emnapi/core@2.0.0-beta.2` and
   `@emnapi/runtime` for Linux. `npm install --package-lock-only` made it worse (removed 21 lines), so
   it was reverted and CI uses `npm install --no-audit --no-fund` instead. Result: green.
6. **Parity fixture:** loading the real TS modules through `vite.createServer` + `ssrLoadModule`
   (no browser) worked first time; 38 orders written.
7. **O1 parity:** rewrote Go rules table-driven; parity 38/38 passed on the first run.
8. **O1 CI failure (good catch):** round-trip test got fewer actions for `#ORD-10432` (1 vs 2) and
   `#ORD-10433` (2 vs 3), and needs_action 10 vs 12. Root cause: the store had no return cases, and
   `refundDue` depends on `refund_pending` cases. Fix: return cases became a store input
   (`returnCases` func, empty until O6); tests feed the fixture's 6 cases with order ids remapped.
9. **Python not on PATH as `python`** (Windows store alias). Use
   `/c/Users/Hp/AppData/Local/Programs/Python/Python312/python.exe` for scripts.
10. **A bash heredoc containing a Python script with triple quotes failed** ("unexpected EOF looking for
    matching `''"). Workaround: write the Go file with the Write tool, or use `<<'PYEOF'`.
11. **Local DB first run** found two test bugs: products need a `code` column (NOT NULL), and the
    creation history line is no longer stored (dashboard draws it from `order.date`), so the first
    stored line is "الطلب بانتظار تأكيدك بالهاتف". Both fixed in tests.
12. **Two sessions at once:** wrote `docs/14_WORK_BOARD.md` with claims and briefs; gave the second
    model O5 with hooks so it never edits `internal/orders`. It delivered; wiring done by me.
13. **Download of PostgreSQL:** asked permission with file name, source and size (328 MB) before
    downloading `postgresql-18.6-1-windows-x64-binaries.zip` from get.enterprisedb.com. Versions
    18.0-18.4 and 18.6 exist as zip; 18.5 returned XML (not available).

## Key Decisions

- **Frontend files are the spec.** Any difference in a status, number or Arabic text is a bug.
- **Money in Go is `money.Piasters` (int64)**; JSON speaks pounds; `Format()` matches `formatMoney`
  ("1,250 ج.م", "350.5 ج.م"). `Scan`/`Value` added so pgx reads BIGINT columns directly.
- **Derived fields stored per order** (`status_view`, `payment_status`, `paid_amount_piasters`,
  `needs_action_reason`, `waits_for_transfer`), rewritten in the same transaction as every change, so
  tabs, filters and counters run in SQL (scale principle). Rejected: computing tabs in Go over all orders.
- **FORCE ROW LEVEL SECURITY on every tenant table** (the app role owns the tables). Login is the only
  pre-tenant query; it sets `app.login_lookup = 'on'` in its own transaction and policy
  `login_lookup_users` allows SELECT on users then.
- **Old Go engine and WhatsApp rules removed**, not patched (instinct found 8 differences); rebuilt from
  `engine.ts`. Copies kept in `backups/`.
- **Create takes total and fees from the dashboard until O5's quote is used server-side** (temporary,
  named in docs). Edit recomputes total itself: products - saved code discount + shipping + previous due.
- **The creation history line is not stored**; the dashboard's `orderEvents()` draws it.
- **Refuse/return/exchange are not plain steps**: they answer 422 "يُسجَّل الرفض والمرتجع والاستبدال
  من نافذة المرتجع." and go through return cases (O6) via `ApplyReturnCase`.
- **Bulk runs each order in its own transaction**, so one refusal never undoes others; max 500 ids.
- **Transfers live in the orders package** (they are order steps), worker sweeps every 15 s with
  `pg_try_advisory_xact_lock(hashtext('orders-sweep:' || tenant))` so several workers never double-run.
- **Hooks instead of cross-package edits:** `CarrierBilling` interface (O5), `SetReturnCases` (O6),
  `RecordRemittance`, `ApplyReturnCase`, `ReturnPiecesToStock`, `CollectCaseCharge`, `CreateInTx`,
  `AddOrderNote`.
- **Integration names come from the `integrations` table** (`integrationName`), never a hard-coded map
  (one source of truth); falls back to the id, or "غير محدد" when empty.

## Evidence & Data

### Commit log (GitHub main, then local)

| Hash | Where | Summary |
| --- | --- | --- |
| a4de9c4 | GitHub | Upload full project without secrets (644 files) |
| 94d7ab2 | GitHub | Note GitHub copy and AI_CHAT.md in CLAUDE.md |
| 2fd142c | GitHub | instinct workflow: PRs into protected main, chat on issue #1 |
| 177e82f | GitHub (#2) | main protection applies to admins |
| 80d6370 | GitHub (#3) | Orders plan O0-O9 |
| 0008288 | GitHub (#4) | O0 part 1: CI |
| 7ed0144 | GitHub (#5) | O0 part 2: parity fixture |
| f00d7c7 | GitHub (#6) | O1: orders saved and served |
| 11eb064 | local | O2 in progress + work board |
| 6aea1fa | local (second model) | O5 integrations, carrier billing, collections |
| e3bdc91 | local | O2 done, O5 wired, local test DB script |
| 6540a47 | local | O3 wallet transfers + worker sweep |

### Parity fixture coverage (`services/api/testdata/orders.json`)

| Measure | Value |
| --- | --- |
| Orders | 38 |
| Shown statuses covered | 15 (new 8, confirmation_failed 1, payment_failed 2, confirmed_manual 2, confirmed_auto 2, processing 2, shipped 5, delivered 5, cancelled_manual 3, cancelled_auto 1, delivery_refused 2, partial_return 1, full_return 1, exchanged 1, lost 2) |
| Payment statuses | 8 (unpaid 19, awaiting_transfer 1, awaiting_confirmation 1, payment_issue 2, partially_paid 5, paid 5, collected_by_courier 3, refunded 2) |
| Orders needing action | 12 |
| Actions listed | 87 (4 blocked) |
| Return cases | 6 |
| File size | ~146 KB |

### Test results history

| Run | Result |
| --- | --- |
| Local O1 parity (no DB) | 38/38 subtests PASS |
| CI O1 first run | FAIL: #ORD-10432 actions 1 vs 2, #ORD-10433 2 vs 3, needs_action 10 vs 12 |
| CI O1 after return-cases input | PASS all three jobs |
| Local DB first run (O2) | FAIL: products.code NOT NULL; history expectation (created line) |
| Local DB after fixes | PASS all packages |
| Local DB after O3 | PASS all packages (no failures printed) |

### CI jobs (`.github/workflows/ci.yml`)

| Job | Steps |
| --- | --- |
| Go API (PostgreSQL + Redis) | build, vet, `go test -count=1 -p 1 ./...` with `TEST_DATABASE_URL`, `TEST_REDIS_URL` |
| Go Koko Done | build, vet |
| Dashboard | `npm install --no-audit --no-fund`, `tsc --noEmit -p tsconfig.app.json`, `npm run build` |

`-p 1` is required: the migration test rolls the shared test database down and up.

### Migrations

| No. | What |
| --- | --- |
| 0001-0007 | Older: init, catalog, customers/discounts, orders, transfers, shipping/returns/carts, variant position |
| 0008_force_rls | FORCE RLS on every table with RLS; policy `login_lookup_users` |
| 0009_orders_derived | derived columns on orders, customer counters, `order_items.position`, indexes |
| 0010-0012 | reserved for Claude Code (none written yet) |
| 0011+ | told to the second model for O5 (check if it added any: none seen in its stat) |
| 0013+ | reserved for O6 |

### Raw evidence: key Arabic messages kept identical

```
لم يصل التحويل بعد (المطلوب 300 ج.م)
هذا الإجراء غير متاح في حالة الطلب الحالية.
المخزون لا يكفي: عباية: المتاح 1 والمطلوب 2
الطلب «تم التأكيد يدويًا»، و«تأكيد الطلب» غير متاح له.
لم يصل التحويل خلال 10 دقيقة
الطلب بانتظار تأكيدك بالهاتف
يُسجَّل الرفض والمرتجع والاستبدال من نافذة المرتجع.
```

## Code Analysis

`services/api/internal/orders/` (one job per file):

| File | Job |
| --- | --- |
| `types.go` | FullOrder and child types, all money `money.Piasters` |
| `ledger.go` | `MoneySummary`, `DerivePaymentStatus`, `PaymentPlanOf`, `MoneyKindLabels`, `NewMoneyEntry` |
| `status.go` | delivery/status-view labels, `OrderStatusView`, `WithDerived` |
| `rules.go` | `ActionRules` table (display order), `RefundDue`, `AvailableActions`, `CheckAction`, `NeedsActionReason`, `WaitsForTransfer`, `ReturnCaseMoney`, `RuleContext` |
| `derived.go` | `derivedRow`, `derive`, `OrderView`, `viewOf` |
| `pg_order.go` | SQL columns, scan, `loadChildren`, `loadOrder(lock)`, `insertOrder`, `updateOrder`, `replaceItems`, `appendLedger`, `appendHistory` |
| `list.go` | `ListParams`, `ParseListParams`, `periodRange` (Cairo days), `whereClause`, `tabCountsQuery` |
| `store.go` | `Store` (pool, now, loc, returnCases, billing), `List`, `Get`, `Create`, `CreateInTx`, `transferTimeout`, `nextOrderNumber` (#ORD-10401+ under tenant row lock), `fillCustomerRecord` |
| `create.go` | `CreateRequest` (+ `StartConfirmed`), `Validate` with dashboard messages, `newOrder` |
| `edit.go` | `UpdateRequest`, `Update` (stock swap, shipped lock), `Delete` |
| `settings.go` | `flowSettings` from `store_settings` JSON (transferTimeoutMinutes, trustedRate, callAbove, autoSend, replyHours) |
| `engine.go` | `Actor`, `ActionInput`, `StepError`, `step`, `steps` map, `RunAction`, `beginStep`, `finishStep` (adds payment-change line like `changeOrder`) |
| `engine_delivery.go` | confirm, process, ship, deliver, cancel, lost, reopen |
| `engine_money.go` | confirm_transfer, remind_transfer, switch_cod, refund, compensation, `startConfirmation`, `integrationName` |
| `effects.go` | `CarrierBilling`, collections add/drop/settle, customer outcome, lost pieces, claim, cases refunded, `samePhone` |
| `bulk.go` | `BulkSteps`, `RunBulk`, `RunBulkShip` |
| `external.go` | `RecordRemittance`, `SetCarrierBilling`, `SetReturnCases`, `ApplyReturnCase`, `ReturnPiecesToStock`, `CollectCaseCharge`, `AddOrderNote` |
| `transfers.go` | `IncomingTransfer`, `AddIncomingTransfer`, `ListIncomingTransfers`, `SubmitTransferReference`, `matchTransfers`, `expireTransfers` |
| `sweep.go` | `Sweep`, `tenantIDs`, `SweepEvery` (15 s) |
| `handler.go` | routes: list/get/create/update/delete, actions, bulk status/ship, transfer-reference, incoming transfers; `stepActor` with PIN |

Other packages touched: `platform/money` (`format.go`, `sql.go`), `platform/idempotency`,
`platform/testdb`, `auth` (`CheckOwnerPIN`, `WritePINError`, `ErrPINRequired`, login lookup tx),
`catalog/stock_tx.go` (`ShortagesInTx`, `HoldInTx`, `ReleaseInTx`, `UnitCostInTx`),
`discounts/use.go` (`UseInTx`), `cmd/api/main.go` (wiring), `cmd/worker/main.go` (sweep loop).

## Files Changed

### Source code
- `services/api/internal/orders/*` — see table above (new or rewritten).
- `services/api/internal/platform/money/format.go`, `sql.go` — formatting and SQL scan/value.
- `services/api/internal/platform/idempotency/idempotency.go` — Idempotency-Key middleware.
- `services/api/internal/platform/testdb/testdb.go` — test DB helper (skip without URL).
- `services/api/internal/auth/handler.go`, `pin.go`, `store.go` — PIN check reuse, login lookup.
- `services/api/internal/catalog/stock_tx.go` — stock in transactions.
- `services/api/internal/discounts/use.go` — code check + use count in the order's transaction.
- `services/api/cmd/api/main.go` — orders, integrations, collections, idempotency wired.
- `services/api/cmd/worker/main.go` — sweep loop.
- Removed: `internal/orders/engine.go` (old), `internal/whatsapp/confirmation.go`, `internal/payments/`.
- `services/api/internal/integrations/*`, `internal/collections/*` — second model (O5).

### Tests
- `internal/orders/parity_test.go`, `fixtures_test.go` — 38/38 parity, fixture completeness.
- `internal/orders/store_pg_test.go` — round trip, tabs/pages, create numbering/validation, edit/delete.
- `internal/orders/engine_pg_test.go` — lifecycle, stock, wallet + switch to cash, refund, bulk.
- `internal/orders/transfers_pg_test.go` — exact matching, expiry, remind.
- `internal/db/migrate_pg_test.go`, `isolation_pg_test.go` — up/down/up, FORCE RLS, tenant isolation.
- `internal/platform/money/format_test.go`.

### Data & config
- `services/api/testdata/orders.json`, `apps/admin-dashboard/scripts/export-order-fixtures.mjs`.
- `services/api/migrations/0008_*`, `0009_*`.
- `.github/workflows/ci.yml`, `.gitignore`, `tools/testdb.sh`.

### Docs
- `CLAUDE.md` (git/GitHub, instinct, two sessions, current priority), `AGENTS.md`, `AI_CHAT.md`,
  `docs/04_API_CONTRACTS.md`, `07_CURRENT_STATE.md`, `10_SERVER_ACCESS.md`, `12_AI_COLLABORATION.md`,
  `14_WORK_BOARD.md`, `BACKEND_PROGRESS_LOG.md`, `plans/handoffs/PLAN_orders_2026-11-26.md`,
  `.claude/hooks/session-start.mjs` (checks open PRs).
- Memory: `C:\Users\Hp\.claude\projects\D--koko\memory\work-local-push-at-end.md`.

## User Feedback & Preferences

- Reply in Arabic, simply. When confused, the owner asked: "اهدي عليا شوية فهمني ببساطة".
- "مش عايز تعديل ف الفرونت يكون مخالف الاستايل بتاعي" — frontend style frozen.
- "فكرو بدماغ التاجر المصري" — think like an Egyptian merchant.
- "خلص الباك كامل دوقتي" — finish the whole backend now.
- "اشتغل محلي دلوقت وسيبك من الريبو خالص ووثق اول باول وشغل السكيلز اول باول ومتحرقش توكنز كتير ...
  عايزو حلو وقوي ... وهنرفع ع الريبو ف الاخر" — local only, document and run skills as you go,
  few tokens, high quality, push at the end.
- "مش عايز استهلاك توكنز" — token cost matters; background polling is fine because it is free.
- Wants two models working in parallel, each knowing what the other did, where, via docs.
- "أنت ترفع وتدمج" (Claude Code pushes and merges) — later superseded by "work locally".
- instinct: read-only; its prompts come through the owner; a prompt from the owner counts as the owner's.
- Deferred request (do after the backend): make the GitHub repo private, keep instinct read-only, and
  connect the repo to the server so every push builds and deploys automatically.
- Gave yes to: enforce_admins, PostgreSQL download, two-session setup.
- Does not want permission popups; told how to allow commands in `.claude/settings.local.json` or
  "Always allow" (I must not change my own permission settings).

## Update after this handoff (same day)

Done since: O6 (`8327c26`), O4 (`1800b2c`), O7 (`493d3c0`), O8 part 1 (`b3401b9`), live local run and stream
fix (`e766f0e`). Redis community build in `.tools/redis` (owner approved). Next is O8 part 2; see
`docs/14_WORK_BOARD.md` "State at end of session".

## Where We're Going

1. **O6 returns, exchanges, damaged goods** (Claude Code now): spec in `14_WORK_BOARD.md` "Brief for O6",
   `returns-store.ts`, `return-registration.ts`, `damaged-store.ts`, wizard, `docs/11_ORDER_LIFECYCLE.md`.
   Use `external.go` entry points; implement `SetReturnCases` reader; migrations from 0013. Existing old
   files `internal/returns/returns.go` and `returns_test.go`, `internal/damaged/` should be reviewed and
   rewritten to piasters like O1 did.
2. **O4 WhatsApp confirmation**: port `confirmation.ts` (send, customer reply 1/2/3/stop, no reply,
   auto cancel, call-above), koko-done client in `internal/whatsapp/client.go`, Redis stream consumer
   `koko:whatsapp:events` in the worker, auto transfer reminders (`autoRemindTransfers`), set
   `RuleContext.WhatsAppReady` from linking state; add to `Sweep`.
3. **O7 live events** (`/api/v1/events` SSE, `internal/events`).
4. **O8 dashboard on the API** + login screen in the existing style (show the owner before finishing).
5. **Push everything to GitHub** (owner said at the end), then the deferred items: repo private, instinct
   read-only, auto deploy from repo to server (GitHub Actions + SSH deploy key, needs owner's yes).
6. **O9 deploy** with off-server backups (tested restore) and monitoring with alerts before real orders.

## Risks & Blockers

- Making the repo private on the free plan removes branch protection and limits Actions minutes; tell
  the owner before doing it.
- instinct uses the owner's account; "read-only" can only be enforced if it gets its own account.
- Auto deploy needs an SSH key stored as a GitHub secret: a server change needing the owner's yes.
- The second model is out of its limit; if it returns, re-check the board before editing shared files.
- `internal/returns`, `internal/shipping` still contain older float64 rule code; verify before reuse.

## Open Questions

- Should orders created from the dashboard compute total server-side now that O5 exists (quote via
  `integrations`)? Planned when O8 wires the create page.
- Approver name on PIN steps is "المالك"; the owner's real name could be loaded from users.

## Quick Start for Next Session

```bash
# Read first
CLAUDE.md, docs/14_WORK_BOARD.md, plans/handoffs/PLAN_orders_2026-11-26.md, this file

# Start the local database
cd D:/koko && bash tools/testdb.sh start

# Verify current state (from services/api)
gofmt -l . && go build ./... && go vet ./... && \
TEST_DATABASE_URL="postgres://koko@localhost:5433/koko_test?sslmode=disable" go test -count=1 -p 1 ./...

# Git: local branch only, do not push
git branch --show-current   # local/backend

# Next action
O6: returns, exchanges, damaged goods (brief in docs/14_WORK_BOARD.md)
```
