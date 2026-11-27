# Plan: complete order management (frontend + backend)

> **Status (checked 2026-11-27):** Finished. O0 to O8 are built and live; what is still open (carrier pick and label line on the order page, cart recovery settings) is in `docs/07_CURRENT_STATE.md` section 8.

Owner's request (2026-11-26): finish order management completely, front and back, and everything
connected to it, thinking like an Egyptian merchant and following the existing system. The
frontend look is frozen: no change may break the owner's style (`CLAUDE.md` sections 2 to 5).

Split confirmed by the owner (2026-11-26): Claude Code builds every phase, pushes and merges.
instinct cannot push code; it writes the spec of each phase before it starts (on issue #1),
reviews every pull request, owns the 38-order parity expectations and the Egyptian merchant
review. Product decisions go to the owner. Details: `docs/12_AI_COLLABORATION.md`.

## Where things stand

- Frontend: the order screens, the order-flow engine (`src/lib/order-flow/`), returns, collections
  and damaged goods are complete, but all data lives in the browser and is lost on reload.
- Backend (`services/api`): auth, catalog, customers and discount codes are saved in PostgreSQL and
  served. Orders, ledger, transfers, WhatsApp confirmation, shipping charges, collections and
  returns exist only as Go rules, not saved and not served. Order money still uses `float64`.
- No local PostgreSQL, so the database code has never run against a real database.
- Server: ready (PostgreSQL, Redis, nginx), but the API, worker and dashboard are not deployed.
- The dashboard has no login screen yet; it is needed once data comes from the API.

## Rules for this work

- The Go code mirrors the frontend engine exactly (same statuses, same Arabic messages, same
  numbers). The frontend files are the specification; any difference is a bug.
- Money in Go is whole piasters (`internal/platform/money`), never `float64`.
- Every action runs in one database transaction: order, ledger, stock, history, customer.
- Every table has `tenant_id`; every query is scoped by it.
- Frontend changes replace the data source only (stores read and write through the API). Screens
  keep the same look and behavior. A new screen (login) follows `CLAUDE.md` and is shown to the
  owner before merging.
- One pull request per phase or smaller. Each pull request says what it covers, how it was
  tested and which docs it updated.
- Clean modules: one job per module, no giant files, no duplicated logic, no dead code, no
  untracked TODO. Any temporary structure is named in the pull request with the phase that removes it.
- Docs updated in the same pull request: `04_API_CONTRACTS.md` for any route, `07_CURRENT_STATE.md`
  for the real state, `BACKEND_PROGRESS_LOG.md` for what was verified, and any other doc affected.

## Phases

### O0. Foundations (Claude Code)
- GitHub Actions on every pull request: `go vet`, `go test` with real PostgreSQL and Redis
  services, and the dashboard typecheck and build. This gives both of us a real database to test on.
- Export the 38 sample orders and their expected results (status shown, payment status, money
  summary, needs-action reason, allowed actions) from the frontend into `services/api/testdata/`.

### O1. Orders saved and served (Claude Code, spec by instinct)
- Money in piasters everywhere it is still `float64`: orders, payments, returns, shipping,
  collections, damaged goods (later phases build on these types).
- Pagination (`page`, `limit`, `total`) on every list route, including the existing catalog,
  customers and discount lists.
- Tenant isolation that PostgreSQL enforces: `FORCE ROW LEVEL SECURITY` (or a separate non-owner
  app role) and a test proving one merchant never sees another's rows.
- `Idempotency-Key` on every write, so a retried request never creates a second order.
- PostgreSQL store for orders, items, ledger entries and history; list with the same filters and
  tabs as the dashboard, get, create, edit, delete (`04_API_CONTRACTS.md` 3.1).
- Parity test: the 38 sample orders give exactly the frontend's results.

### O2. Order actions (Claude Code, spec by instinct)
- `POST /orders/{id}/actions/{action}` for every engine step, with `checkAction`, the owner PIN,
  ledger, stock (row locks, no overselling) and history in one transaction.
- Bulk status and bulk ship with per-order results.
- Fix the 8 engine differences instinct found against `engine.ts` (listed on issue #1), for
  example `switchToCod` losing the transferred amount and `handToCourier` missing collection
  lines and carrier fees. The ones about transfers land in O3.

### O3. Wallet transfers (Claude Code, spec by instinct)
- Incoming transfer messages, exact matching by transaction number and amount, waiting-time
  expiry, one-time reminder, switch to cash on delivery. Worker jobs for expiry and reminders.

### O4. WhatsApp confirmation (Claude Code, spec by instinct)
- Worker reads `koko:whatsapp:events` from Koko Done, maps replies 1/2/3 with `customerReply`,
  trusted customers, call-above amount, no-reply and auto-cancel timers, daily limit per number.

### O5. Shipping, carrier billing and collections (Claude Code, spec by instinct)
- Rates by governorate and area, carrier charges (deduct, prepaid, invoice), collections,
  remittance, short amounts.

### O6. Returns, exchanges, lost shipments, damaged goods (Claude Code, spec by instinct)
- Same rules as `return-registration.ts` and the returns wizard: stock back only on arrival,
  exchange creates a linked order, refunds full amount with the owner PIN.

### O7. Live updates (Claude Code, spec by instinct)
- `/api/v1/events` SSE: new orders, status changes, transfer matched, customer replied.

### O8. Dashboard on the API (Claude Code)
- Login screen in the existing style, an API client with the token, and the order-related stores
  (orders, customers, products, discounts, returns, collections, damaged, settings) reading and
  writing through the API. The order-flow engine stays in the frontend only for showing allowed
  actions; the backend is the one that decides and saves.
- Live order stream from O7.
- The backend decides: when it refuses an action, its Arabic message is the one shown.

### O9. Going live (Claude Code, owner's yes for every server step)
- Write `deploy/deploy-api.sh` (build, upload, migrate, restart, health check), then deploy API,
  worker and dashboard.
- Before real orders: off-server backups with a tested restore, and monitoring with alerts
  (server down, slow, disk or memory full). Required even on one server.

## Merchant review (both, in parallel)
Each of us reviews the order flow as an Egyptian merchant would use it daily (cash on delivery,
wallets, refusals, carriers, collections, repeat customers, fraud) and lists gaps on issue #1. The
owner decides which become work; nothing in the product changes without that.

## Order of work
O0 first (it unblocks testing). Then O1 -> O2 -> O3 -> O4 -> O5 -> O6 -> O7 in order, each merged
before the next. O8 can start after O2 (orders and actions) and grows with each phase. O9 last.
