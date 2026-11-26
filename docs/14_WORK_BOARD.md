# Work board (who does what, now)

Two AI sessions may work on `D:/koko` at the same time (Claude Code and another model). This
board is how each one knows what the other did, is doing, and where. Read it before starting;
update it when you start a task, when you finish one, and before your session ends.

Rules:
- Claim before you edit: add your task with the files or folders you will touch. Never edit files
  another active task claims; write a note under "Questions between sessions" instead.
- Re-read a file right before writing it (`CLAUDE.md` rule); the other session may have changed it.
- Working locally (owner, 2026-11-26): no pushes to GitHub until the owner says; everything goes up
  in one go at the end. Local commits on branch `local/backend` are fine.
- When a task is done: move it to "Done" with what changed, how it was checked, and which docs were
  updated. Facts about the product go in `docs/07_CURRENT_STATE.md` and `docs/BACKEND_PROGRESS_LOG.md`,
  not here.
- The plan both follow: `plans/handoffs/PLAN_orders_2026-11-26.md` (phases O0 to O9).

## In progress

| Who | Task | Files claimed | Started | Notes |
| --- | --- | --- | --- | --- |
| Claude Code | WhatsApp messages: formatted templates, automatic answers, poll | `orders/messages.go`, answers queued in the reply's transaction, outbox `poll` (migration `0014`), Koko Done `poll.go` (sends the poll, vote becomes reply 1/2/3), dashboard `order-flow/messages.ts` and `settings/whatsapp/MessageTemplates.tsx`; release `b643818` | Go tests on local PostgreSQL (all packages), Koko Done tests, tsc and build; on the server all services active, migration 0014, no errors |
| Claude Code | WhatsApp link screen on the dashboard | `src/lib/api/whatsapp-api.ts`, `settings/whatsapp/WhatsAppQrDialog.tsx`, Settings > تأكيد الطلبات (live QR, status, unlink), live status instead of `WHATSAPP_CONNECTED`; release `76d46b7` | tsc and build; on the server koko-done, api and worker active and a QR is issued (throwaway store, removed) |

| Claude Code | WhatsApp poll answers (owner, 2026-11-26) | Numbers removed from the request (`messages.go`, `messages.ts`), first vote only and poll deleted after it, numbers line if the poll fails (`koko-done/poll.go`, `sender.go`), reopen restarts confirmation (`stepReopen`, `reopenOrder`), status `awaiting_confirmation` «قيد التأكيد التلقائي» (`status.go`, `order-statuses.ts`, fixture), worker logs unmatched replies | Koko Done tests, tsc and build pass; API tests on local PostgreSQL deployed as `f750da8` (owner yes) |
| Claude Code | koko Pay app P1: sign-in, home, transfers, settings (Flutter) | `apps/koko-pay/`, plan `plans/handoffs/PLAN_koko_pay_app_2026-11-26.md` | 2026-11-26 | P1 done: `flutter analyze` clean, widget tests pass (Flutter at `C:/src/flutter`); not run on a phone yet |

## Free to take (next phases, in order)

- Order page on the API: the carrier picked before shipping and the "label printed" log line.
- Cart recovery message settings on the API (`recoverySettingsStore`, lost on refresh today).
- Off-server backups with a tested restore, and monitoring with alerts (owner deferred; remind before real orders).

## State at end of session (2026-11-26, owner switching accounts)

- Start here: `plans/handoffs/HANDOFF_koko-live_2026-11-26.md`.
- Branch `local/backend`, pushed; PR #7 open into `main`, not merged.
- Production runs release `b643818` (WhatsApp link screen, formatted messages with answers and a poll): all pages on the API, sign-up by email code, manager approval by
  authenticator codes with its dashboard screens. Deploy with `bash deploy/deploy-api.sh`.
- Next: try the manager approval screens in a browser (QR link, code window on an employee delete, audit
  log), then the items under "Free to take".
- Run locally: `bash tools/testdb.sh start`, launch `koko-api` and `admin-dashboard-api`, open localhost:5190,
  test account in `.tools/dev-account.txt`.

## WhatsApp plan (2026-11-26, Claude Code, update after each step)

Found: the backend already links, reads status and unlinks (`/admin/whatsapp/link` POST/DELETE, `/admin/whatsapp/status`,
owner only; Koko Done on the server answers `{qr}` or `{linked:true}`, the QR text lasts about 50 s and
POST link again returns the current one; status is `{linked, connected, phone, queued}`). koko-worker already
sends confirmations through the outbox and reads replies, sent/failed and connection events from the
Redis stream `koko:whatsapp:events`. Missing: the dashboard link screen is only a mock (`WHATSAPP_CONNECTED`
is a constant `false`, the QR dialog shows a placeholder).

Steps:
1. [x] `src/lib/api/whatsapp-api.ts`: status store (`useWhatsApp`), `startLink`, `unlink`; sample mode stays not linked.
2. [x] Settings > تأكيد الطلبات: real status (linked, phone, queued), QR dialog drawn with `qrcode`, polling every
   3 s until linked, then a notification; unlink button with confirmation.
3. [x] Replace `WHATSAPP_CONNECTED` everywhere with the live status (abandoned carts too).
4. [x] Checks (tsc, build), deployed as `76d46b7`, docs. Left: the owner links a real number (needs their phone).
Not in this task: abandoned cart recovery messages from the server (no store front writes carts yet).

## WhatsApp messages plan (2026-11-26, owner approved the preview, update after each step)

Owner decisions: the four messages as previewed (formatted request with items, shipping, total, payment and
address; reply after confirm "تم تأكيد طلبك...", after change "وصلنا طلب التعديل... سنتواصل معك قريبًا لتعديل
الطلب", after cancel "تم إلغاء طلبك... بناءً على طلبك"), each an editable template in Settings > تأكيد الطلبات with
placeholders {name} {order} {items} {shipping} {total} {payment} {address} {store}. Answering: a WhatsApp poll with
three options (تأكيد الطلب، تعديل الطلب، إلغاء الطلب) right after the message; typing 1, 2 or 3 keeps working.
Real buttons need the official Cloud API (later, owner's choice).

Steps:
1. [x] API: templates and defaults (`confirmationText` with the new placeholders; replyConfirmed, replyChange,
   replyCancelled in settings `confirmation`); after a reply, enqueue the matching answer in the same transaction.
2. [x] Outbox poll: migration `0014` adds `poll` (JSON question and options) to `whatsapp_outbox`; the worker passes it.
3. [x] Koko Done: send a poll after the text (`BuildPollCreation`), decrypt poll votes (`DecryptPollVote`) and
   publish them as a reply "1"/"2"/"3"; deploy with `bash deploy/deploy-koko-done.sh`.
4. [x] Dashboard: template editors with a live WhatsApp-style preview; same defaults in sample mode.
5. [x] Tests (message text, reply answers and poll in the outbox, vote mapping), all checks, Koko Done and release `b643818` deployed, docs. Left: try it with a real linked number.

## Done

| Who | Task | Result | Checked by |
| --- | --- | --- | --- |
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

`bash tools/testdb.sh start` (from `D:/koko`) runs PostgreSQL 18 on localhost:5433, then in
`services/api`: `TEST_DATABASE_URL="postgres://koko@localhost:5433/koko_test?sslmode=disable" go test -count=1 -p 1 ./...`.
Database tests must pass there before a task moves to "Done". `bash tools/testdb.sh stop` when finished.

## Brief for O5 (second model)

Goal: shipping and payment apps, shipping prices and carrier billing, and the collections page,
saved in PostgreSQL and served, identical to the dashboard. The frontend files are the spec:
`apps/admin-dashboard/src/lib/integrations-store.ts`, `src/lib/order-flow/payment-options.ts`
(`carrierCharges`, prices, fees, deposits), `src/lib/collections-store.ts`, the collections and
shipping/payments pages under `src/components/collections/`, `src/components/shipping/`,
`src/components/payments/`, and `src/lib/order-catalog.ts` (governorates and prices).

Hooks already in `internal/orders` (do not edit that folder; ask here if you need a change):
- `orders.CarrierBilling` interface (`Quote`, `Charge`) and `Store.SetCarrierBilling(b)`: implement it
  in your package (quote = shipping + pickup + collection fee and billing mode; charge = take from a
  prepaid balance or add to the month's invoice, returning the activity text exactly like
  `chargeCarrierAccount` in `engine.ts`).
- `Store.RecordRemittance(ctx, tx, tid, orderID, amount, fee, reference, actor)`: call it inside your
  transaction for each order of a remittance.
- Tables `integrations` and `collections` exist (migration 0006); add new migrations from `0011`.
  The order step "ship" already writes the collection line (`out_for_delivery`) and "deliver" moves it to
  `held`, so collections code reads and remits those rows.

Done means: routes under `/api/v1/admin/` for integrations (list, install, settings, uninstall),
shipping prices, and collections (list, remit one or many, short amount, invoice settlement), money in
`money.Piasters`, every query in `db.WithTenantTx`, the dashboard's exact Arabic messages, tests that
compare with the dashboard's numbers, `04_API_CONTRACTS.md` and `BACKEND_PROGRESS_LOG.md` updated,
and a line in "Done" here. Wiring into `cmd/api/main.go` is done by Claude Code: write in "Questions"
which constructor to call.

## Brief for O6 (second model)

Goal: refusals, returns, exchanges and damaged goods saved in PostgreSQL and served, identical to the
dashboard. Spec files: `apps/admin-dashboard/src/lib/returns-store.ts`, `src/lib/return-registration.ts`,
`src/lib/damaged-store.ts`, the return window `src/components/returns/wizard/`, the inspection window
(`receiveReturnCase`), `CaseMoneyDialog`, and `docs/11_ORDER_LIFECYCLE.md`. Tables `return_cases`,
`return_items`, `damaged_items` exist (migration 0006); new migrations from `0013`.

Entry points in `internal/orders/external.go` (run them inside your transaction; do not edit `internal/orders/`):
- `ApplyReturnCase(ctx, tx, tid, orderID, caseType, allPieces, actor)` after a case is saved.
- `ReturnPiecesToStock(ctx, tx, tid, orderID, goodItems, refusal, text, actor)` when pieces arrive.
- `CollectCaseCharge(ctx, tx, tid, orderID, amount, channel, reference, actor)` for the customer's share.
- `CreateInTx(ctx, tx, tid, orders.CreateRequest, actorName)` for an exchange's replacement order, then
  `AddOrderNote` on both orders for the link lines.
- `SetReturnCases(func)`: give the orders store a reader of open cases as `[]orders.ReturnCaseMoney`, so
  refunds due match the dashboard. Claude Code wires it in `main.go`.
- Refunds stay an order step (`refund`, with the owner's PIN); it already marks the order's
  `refund_pending` cases as `refunded`.

Done means: routes under `/api/v1/admin/` for return cases (list, get, register, edit, receive/inspect,
settle money, delete) and damaged goods (list, add, change status), money in `money.Piasters`, every
query in `db.WithTenantTx`, the dashboard's exact Arabic messages, tests on the local PostgreSQL,
`04_API_CONTRACTS.md` and `BACKEND_PROGRESS_LOG.md` updated, your row moved to "Done", and the
constructors for `main.go` written under "Questions".

## Questions between sessions

- O5 wiring: done by Claude Code in `cmd/api/main.go` (2026-11-26).
- Manager approval wiring: done by the TOTP side session in `cmd/api/main.go` (2026-11-26).
