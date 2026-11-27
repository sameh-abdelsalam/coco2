# Handoff: cart recovery done, real own shipping next (2026-11-27)

> **Status:** Cart recovery is built and tested locally, pushed on `local/backend` (in PR #11 with the
> last file splits), not merged or deployed yet. Real own couriers and private companies not started.

## Done in this session (all on `local/backend`)
- PR #11 (open, CI green before the recovery commit): split of `data-table/components.tsx`,
  `ConfirmationSettings` (cards in `settings/confirmation/`) and `CreateOrderPage`
  (`use-order-customer`, `OrderCustomerStep`, `OrderProductsStep`); fix of the transfer reminder
  minutes field (`/\D/g`).
- Abandoned cart recovery (storefront plan S4), on top of PR #11:
  - Migration `0026_cart_recovery`: `store_settings.cart_recovery`, `abandoned_carts.cart_id`
    (unique per store cart), `first_sent_at`, `second_sent_at`, `coupon_code`.
  - `services/api/internal/carts/carts.go`: `GET/POST /admin/carts/recovery` (permission
    `carts.view`), validation with field errors.
  - `services/api/internal/storefront/recovery.go`: `SweepCarts` registers abandoned carts (phone,
    no order, 15 min idle), queues the two WhatsApp messages (outbox kind `cart_recovery`) when
    recovery is on and the number is linked (`connected` or `disconnected`), never for carts idle
    over 3 days, adds the discount line to the second message while the code is active, and marks
    `recovered_whatsapp` / `recovered_self` when the cart becomes an order. Test:
    `recovery_pg_test.go` (passes on local PostgreSQL).
  - `cmd/worker/main.go`: runs `SweepCarts` once a minute.
  - Dashboard: `src/lib/api/carts-api.ts` and `RecoveryMessagesCard` load and save on the API,
    errors under their fields.
- Owner decision: customers cannot stop store messages. The «إيقاف»/stop reply was removed from the
  API (`orders/confirmation.go`), the dashboard (`order-flow/confirmation.ts`) and the copy.

## Next (in order)
1. Merge PR #11 when the owner says (merging deploys automatically after CI).
2. Real own shipping (owner, 2026-11-27): the merchant's own couriers (`own_couriers`) and private
   companies (`private_company`) in `src/lib/integrations-store.ts` must work for real on the API;
   carrier integrations (bosta, aramex, mylerz) stay sample. Start by checking which of their
   screens still use sample data (`components/shipping/`, `ShippingAppSettingsPage.tsx`) and what
   `internal/integrations` already saves.
3. Themes (decisions in `PLAN_storefront_2026-11-26.md` S3b): server-side Liquid rendering in Go,
   home page from the theme and platform pages in the theme's colors, first 5 themes, images moved
   from files.easy-orders.net to R2.

## Checks used
`go build ./... && go vet`, `go test -p 1 ./internal/storefront ./internal/orders ./internal/whatsapp`
with `TEST_DATABASE_URL=postgres://koko@127.0.0.1:5433/koko_test?sslmode=disable`
(`bash tools/testdb.sh start`; if PostgreSQL logs "could not reserve shared memory", stop and start
it again), dashboard `tsc` and `npm run build`. Keep test output short (owner: do not burn tokens).
