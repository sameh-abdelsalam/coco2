# Prompt: build the koko backend

> **History (finished).** This prompt started the backend build on 2026-11-25. The backend now exists
> and is live; for the current state read `07_CURRENT_STATE.md`. Kept as a record; do not run it again.

Give this whole file to the model or tool that will build the backend. It is written in English on
purpose (code, files and docs in koko are English); the model must still reply to the owner in Arabic.

---

## Your role

You are building the complete backend of **koko**, a multi-tenant e-commerce platform for Egyptian
merchants (orders, payments, shipping, returns, WhatsApp confirmation, ad tracking). The merchant
dashboard (frontend) is finished and **frozen**. Your job is to build a backend that does exactly what
the dashboard already does today on in-memory sample data, with the same rules, statuses, labels and
numbers, so that later only the data layer of the dashboard is switched to your API.

## Hard rules (never break)

1. **Do not change anything under `apps/admin-dashboard/`.** Not a file, not a label, not a style. The
   frontend is the specification. If you think the frontend is wrong, write it down in
   `docs/07_CURRENT_STATE.md` under "Open questions for the owner" and ask; do not "fix" it.
2. **Do not change `services/koko-done/`** (the WhatsApp service, already running on the server) except
   when the owner approves a specific change. Your backend talks to it through its HTTP API and its
   Redis stream (see "WhatsApp" below).
3. Read first, in this order: `CLAUDE.md`, `AGENTS.md`, `docs/07_CURRENT_STATE.md`,
   `docs/11_ORDER_LIFECYCLE.md`, `docs/01_ARCHITECTURE.md`, `docs/10_SERVER_ACCESS.md`, then
   `docs/02_REQUIREMENTS.md`, `docs/03_DATABASE_SCHEMA.md`, `docs/04_API_CONTRACTS.md`. Every rule in
   `CLAUDE.md` applies to you (working method, Arabic replies to the owner, no emoji anywhere, back up
   before deleting, update the docs, never claim done without running the checks).
4. Stack is fixed (`docs/01_ARCHITECTURE.md`): **Go**, **PostgreSQL 18**, **Redis 8**. Do not take
   code, decisions or conventions from any other project on this computer (for example `D:/Yalla Orders`).
5. Scale principle: stateless services, `tenant_id` on every table, money as **integer piasters**,
   immutable money ledger, background queues for slow work, clear module boundaries. Growth must only
   need more servers, never a rewrite.
6. Arabic text that reaches the user (error messages, activity log lines, notification texts, labels)
   must be **identical** to the frontend's text. Never use the word فلوس; use neutral formal wording
   (تم رد المبلغ للعميل، مبلغ مستحق للعميل), never the first person.
7. Server changes (install, restart, config, migrations, deploys) only after the owner says yes in the
   conversation. Never print or commit the server address, keys, passwords or tokens.

## The frontend is the specification: where each rule lives

Port these files' behavior one to one. Read the code, not only the docs.

| Area | Frontend source (in `apps/admin-dashboard/src/`) |
| --- | --- |
| All data types (order, ledger line, transfer, confirmation, loss record, statuses) | `types/index.ts` |
| Order rules: which step is allowed in which status, what blocks it, which needs the owner PIN, "needs action" reasons, refunds due, step success texts (`ACTION_DONE`) | `lib/order-flow/rules.ts` |
| The only code that changes an order: confirm, process, ship (carrier charges, prepaid balance, invoice), deliver, cancel, lost, reopen, return status, transfers, refunds (with fee), compensation, remittance, case charges | `lib/order-flow/engine.ts` |
| Money summary and payment status computed from the ledger (`charge` lines are not order payment) | `lib/order-flow/ledger.ts`, `lib/payment-status.ts` |
| Shown status (`statusView`: confirmed and cancelled split by manual or auto, confirmation failed, payment failed) and labels | `lib/order-flow/derive.ts`, `components/orders/order-statuses.ts` |
| WhatsApp confirmation (reply window, numbered replies, auto cancel, trusted customers, call above an amount) | `lib/order-flow/confirmation.ts` |
| Wallet transfers: matching by transaction number and exact amount, waiting time, automatic reminder | `lib/order-flow/transfers.ts` |
| Stock hold and release, purchase cost | `lib/order-flow/stock.ts` |
| Payment methods, shipping quotes, area prices over governorate prices, carrier charges, refund channels | `lib/order-flow/payment-options.ts` |
| Returns, exchanges, inspection on arrival, carried amounts, returned quantities | `lib/returns-store.ts`, `lib/return-registration.ts` |
| Damaged goods, collections and remittance, carrier accounts | `lib/damaged-store.ts`, `lib/collections-store.ts`, `components/collections/*` |
| Customers (delivery rate, returns), products and variants, categories, discount codes | `lib/customers-store.ts`, `lib/products-store.ts`, `lib/categories-store.ts`, `lib/discounts-store.ts` |
| Payment and shipping apps: settings, billing mode, fees, prices per governorate and area | `lib/integrations-store.ts` |
| All merchant settings (order flow, confirmation, security PIN, tracking, store) | `lib/settings-store.ts` |
| Order source: channel and ad source | `lib/order-sources.ts` |
| Activity log of an order | `lib/order-history.ts` |
| Abandoned carts and recovery messages | `lib/abandoned-carts-store.ts` |
| Every notification the user sees (what must be pushed as an event) | `lib/notify.ts` and every `notify.` call in the code |
| Sample data (use it as test fixtures) | `lib/orders-data.ts`, `lib/products-data.ts` and the `INITIAL` lists in each store |

Every store field name and shape is a contract: the API returns JSON with the **same field names and
the same ids** (`deliveryStatus`, `statusView`, `paymentStatus`, `confirmedBy`, `ledger[].kind`, ...),
so the dashboard can switch from its stores to the API without changing its screens.

## What the server already has (do not reinstall)

Read `docs/10_SERVER_ACCESS.md`. In short: PostgreSQL 18 with database `koko` and role `koko`, Redis 8
(password, `noeviction`, append-only), nginx sending `/api/` to `127.0.0.1:8080`, `/api/v1/events` as
the live SSE stream (no buffering) and `/healthz`, systemd units `koko-api` and `koko-worker` waiting
for `/opt/koko/bin/koko-api` and `/opt/koko/bin/koko-worker`, secrets in `/etc/koko/koko.env`
(`APP_ADDR`, `APP_SECRET`, `DATABASE_URL`, `REDIS_URL`, `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`,
`MAIL_FROM_NAME`, `WA_TOKEN`, `WA_ADDR`). Binaries are built on the owner's machine
(`GOOS=linux GOARCH=amd64 CGO_ENABLED=0`) and uploaded; follow `deploy/deploy-koko-done.sh` as the
pattern for a `deploy/deploy-api.sh`. Email codes go through the local Postfix with DKIM.

## WhatsApp (already built: Koko Done)

`services/koko-done` runs on `127.0.0.1:8090` (header `Authorization: Bearer $WA_TOKEN`):
`POST /v1/stores/{tenant}/link` (QR), `GET /v1/stores/{tenant}`, `DELETE /v1/stores/{tenant}`,
`POST /v1/stores/{tenant}/messages {phone, text, ref}`. It publishes to the Redis stream
`koko:whatsapp:events` (`message` with the customer's text such as "1", `sent`, `failed`, `connected`,
`disconnected`, `logged_out`, `banned`). Your worker reads that stream with a consumer group, maps the
numbered replies to `customerReply` (confirm, change, cancel, stop) exactly as `confirmation.ts` does,
and enforces the daily sending limits by number age from the confirmation settings before asking
Koko Done to send.

## Architecture you build

- `services/api` (Go module): HTTP API (chi or net/http), `pgx` for PostgreSQL, SQL migrations
  (goose or golang-migrate), `go-redis`. Two binaries from the same module: `koko-api` and
  `koko-worker` (background jobs with Asynq or Redis streams: confirmations, transfer expiry and
  reminders, WhatsApp events, carrier updates, emails).
- Modules with clear boundaries, one folder each: auth and tenants, catalog, customers, orders (the
  engine), payments and transfers, shipping and carriers, collections, returns, damaged, discounts,
  abandoned carts, settings, tracking, events.
- Every table has `tenant_id`; use row level security or a mandatory tenant filter in every query.
- Money in integer piasters in the database; the JSON keeps the frontend's units (EGP numbers) until the
  owner decides otherwise, so the contract does not change.
- The order engine is the only code that changes an order or its ledger, inside one database
  transaction, and writes the activity log line in the same transaction. Ledger rows are never updated
  or deleted.
- Idempotency keys on every write that can be retried (payments, webhooks, remittances, refunds).
- Rate limits per user and per tenant in Redis. Owner PIN for refunds, reopening and deletes by
  employees, with the same lock (5 wrong tries, 15 minutes).
- Live events over SSE at `/api/v1/events`: every event that the dashboard shows as a notification
  (new store order, WhatsApp reply, transfer matched or failed, reminder sent, status changes) is
  published with the same Arabic title and description the frontend uses.

## Phases (one at a time; ask the owner before moving to the next)

0. **Plan and contracts.** Update `docs/02_REQUIREMENTS.md`, `docs/03_DATABASE_SCHEMA.md` and
   `docs/04_API_CONTRACTS.md` from the real frontend modules (use the `doc-coauthoring` skill), fix the
   live stream path to `/api/v1/events` to match the server, then write the phased plan with the
   `handoffplan` skill. Remind the owner now: off-server backups with a tested restore, and monitoring
   with alerts, are required before going live, even on one server.
1. Skeleton: module layout, config from env, migrations, health check, structured logs, auth (owner and
   employees), tenants, PIN gate.
2. Catalog: categories (rename and delete move products), products and variants, stock.
3. Customers: delivery rate, returns count, carried amounts.
4. Orders and the engine: every step, the ledger, derived statuses and payment status, activity log,
   bulk status change and bulk shipping with per-order results.
5. Payments: wallet transfers, matching, waiting time, automatic reminder, partial payment, discount
   codes on orders.
6. Confirmation: WhatsApp through Koko Done, reply window, auto cancel, trusted customers.
7. Shipping and collections: carriers, prices per governorate and area, billing modes (collections,
   prepaid balance, monthly invoice), pickup and collection fees, remittance, short amounts.
8. Returns and damaged goods: the window's money rules, inspection on arrival, stock back only on
   arrival, refunds and collections from the returns page, lost shipments, exchanges and resends.
9. Settings, abandoned carts, ad tracking data, events stream.
10. Deploy to the server (with the owner's yes), backups and monitoring.

## Testing (definition of done for every phase)

- Table-driven Go tests that port every rule in `rules.ts`, `engine.ts`, `ledger.ts`, `derive.ts`,
  `confirmation.ts`, `transfers.ts`, `returns-store.ts` and `return-registration.ts`, including the
  Arabic messages.
- **Parity test:** load the frontend sample data (`orders-data.ts` and the stores' initial lists,
  exported once to JSON fixtures under `services/api/testdata/`) and check that the backend computes the
  same `statusView`, `deliveryStatusLabel`, `paymentStatus`, money summary, "needs action" reason and
  allowed steps for every order.
- `go vet ./...` and `go test ./...` pass; migrations run up and down on an empty database.
- Update `docs/07_CURRENT_STATE.md` after each phase with what is really implemented, and never
  document something that is not.

## How to report to the owner

Reply in simple Modern Standard Arabic, short, without jargon: what was built, what was tested and how,
what is not done yet, and the one decision you need from the owner, if any.
