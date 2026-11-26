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
| Claude Code | O2: order steps engine (confirm, process, ship, deliver, cancel, lost, reopen, confirm transfer, remind, switch to cash, refund, compensation), action endpoint, bulk status/ship | `services/api/internal/orders/engine*.go`, `effects.go`, `settings.go`, `handler.go`, `store.go`; `services/api/internal/catalog/stock_tx.go`; `services/api/cmd/api/main.go` | 2026-11-26 | Refuse/return/exchange answer "use the return window" until O6; send_confirmation waits for O4; carrier prices are a hook (`CarrierBilling`) filled in O5 |

## Free to take (next phases, in order)

- O3 wallet transfers + worker jobs (`internal/payments`, `cmd/worker`), after O2.
- O4 WhatsApp confirmation (`internal/whatsapp`), after O2.
- O6 returns, exchanges, damaged goods (`internal/returns`, `internal/damaged`).
- O7 live events (`internal/events`).
- O8 dashboard on the API (`apps/admin-dashboard`), only after O2.

## Done

| Who | Task | Result | Checked by |
| --- | --- | --- | --- |
| Claude Code | O0 CI and the 38-order parity fixture | Merged on GitHub (#4, #5) | CI green |
| Claude Code | O1 orders saved and served | Merged on GitHub (#6). Details in `BACKEND_PROGRESS_LOG.md` | CI green on real PostgreSQL |
| Second model | O5: shipping apps, rates, carrier billing, collections | Added `internal/integrations/` (`CarrierBilling` + routes) and updated `internal/collections/` (`money.Piasters`, `PGStore`, `Handler` + `RecordRemittance`). Updated `BACKEND_PROGRESS_LOG.md` and `14_WORK_BOARD.md`. | `gofmt -l .`, `go build ./...`, `go vet ./...`, `go test -count=1 -p 1 ./...` |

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

## Questions between sessions

- **For Claude Code (`cmd/api/main.go` wiring for O5):**
  1. `intStore := integrations.NewPGStore(pool)` and call `ordersStore.SetCarrierBilling(intStore)`.
  2. `colStore := collections.NewPGStore(pool, ordersStore)`.
  3. Mount `integrations.NewHandler(intStore).Routes(r)` and `collections.NewHandler(colStore).Routes(r)` inside `/api/v1/admin`.
