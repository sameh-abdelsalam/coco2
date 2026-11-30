# Plan: every calculation on the server, built for very large scale (2026-11-30)

**Status:** Paused by the owner (2026-11-30); continue only when the owner asks

Owner's request (2026-11-30): every calculation of the whole dashboard lives on the server, and the
whole platform holds hundreds of thousands of users and orders, every merchant with a dashboard and
a store. This plan comes from a review of the dashboard (`apps/admin-dashboard/src`) and the API
(`services/api`: lists, queries, indexes, row security, workers, live stream, store, uploads,
reports, operations).

## Target rules

1. Amounts, statuses, allowed steps, counters, totals, percentages, reasons, stock and prices are
   computed on the server. The dashboard keeps only labels, colors, icons, field checks while typing
   (checked again on the server), paging arithmetic and print layout sizes.
2. No screen and no endpoint reads a whole table: every list is paged, filtered, searched, counted
   and summed in SQL, with an index behind each filter.
3. Background work costs nothing for an idle store: workers pick only due work across all stores,
   never loop over every store.
4. Logs that only grow have a retention period; reports read daily summaries, not every order.

## What is already right

- Row security per store is forced on every store table and tested (`db/isolation_pg_test.go`).
- API servers are stateless (tokens), the worker is a separate program, Redis rate limits, uploads
  go to object storage, idempotency keys on writes, money in integer piasters.
- Orders, customers and carts lists are paged and filtered in SQL with indexes (orders search uses
  trigram indexes).
- Order steps, money movements, stock, transfers, WhatsApp, inspection, tiers and store checkout
  prices are on the server only.
- Daily off-server backup, weekly restore test, 5-minute monitor (`deploy/ops`).

## What the review found

### A. Money the server takes from the browser (correctness, fix first)

1. Create and edit order: shipping price, free shipping, COD fee, payment discount and fee, discount
   code amount, deposit, carried amount and total are computed in the browser
   (`use-order-payment.ts`, `payment-options.ts`, `discounts-store.ts`) and saved as sent
   (`orders/create.go` `CreateRequest.Total`, `ShippingFee`).
2. Editing an order moves stock in the browser (`holdStock`/`releaseStock`, `CreateOrderPage.tsx`).
3. Return cases: paid by the customer, shipping cost and customer share, balance and money status
   are computed in the wizard (`returns-store.ts`, `return-registration.ts`, wizard files) and saved
   after light checks (`returns/types.go`).

### B. Whole tables read at once (breaks with large stores)

4. Dashboard loads every product, discount, category, return case, collection and damaged item at
   sign-in (`lib/api/sync.ts`) and filters, pages, counts and sums them in the browser.
5. The matching endpoints have no paging: `catalog.ListProducts`, `ListCategories`,
   `discounts.List`, `returns.List`, `collections.List`, `damaged.List`.
6. The store's product list reads the whole catalog with all variants on every request and filters,
   searches (substring) and sorts in Go (`storefront/catalog.go` `listProducts`); nothing is cached.

### C. Background work loops over every store (breaks with thousands of stores)

7. `koko-worker` runs every 15 s, one job after the other, and five jobs (`orders.Sweep`,
   ads, webhooks, carrier polling, WhatsApp delivery, plus cart recovery every minute) each read
   `SELECT id FROM tenants` and open one transaction per store, idle or not. With 10,000 stores that
   is about 50,000 transactions per round, done in one line, so the 15 s round can never finish.

### D. Missing indexes

8. No index by store on `return_cases`, `return_items` (case), `collections`, `damaged_items`,
   `cod_receivables`, `tracking_events`; `customers` and `products` have none for their sort order;
   `order_money_ledger` has none by store and date (reports).

### E. Live stream

9. Every change sends `pg_notify` on one channel for all stores, and every API server receives every
   store's events. PostgreSQL serializes commits that notify, so at high write volume this slows
   every write.

### F. Data that only grows

10. No cleanup for `ad_events`, `webhook_deliveries`, `tracking_events`, `notifications`,
    `whatsapp_outbox`, `team_activity`, old `storefront_carts`, used `idempotency_keys`.
11. Reports (`internal/reports`) sum over all of a store's orders and ledger rows on each request.

### G. Calculated twice (server sends it, dashboard recomputes)

12. Order money and steps: the API returns `moneySummary`, `actions`, `refundDue`,
    `needsActionReason` (`orders/derived.go`); the dashboard recomputes them (`order-flow/derive.ts`,
    `ledger.ts`, `rules.ts`, about 25 files, prints included).
13. Attention reasons (`lib/attention.ts`, also in `internal/attention`), carrier account checks
    (`applyAccountAction`), low balance, report percentages.

### H. Operations

14. Database connection pool uses the driver default (no size set), no connection pooler, no slow
    query log, no load test on large data; one server for everything.

## Phases (one pull request each; the look of every screen stays the same)

0. **Large test data and a load test.** A generator for thousands of stores, millions of orders,
   customers, products and ledger rows on local PostgreSQL; a load script for the main endpoints and
   the store; slow query log and `pg_stat_statements`. Every later phase is measured against it.
1. **Server prices for orders (A1, A2).** `POST /admin/orders/quote` on `storefront/pricing.go`
   (shipping, free shipping, COD fee, payment terms, discount code, deposit, carried amount, stock
   shortages, carrier charges). Create and edit recompute every amount on the server; stock moves
   only on the server.
2. **Server money for returns (A3).** `POST /admin/returns/quote`; saving recomputes paid amount,
   shipping share, balance and money status.
3. **Order money and steps from the API (G12).** The dashboard reads the server's fields; delete
   the browser rules (keep labels, tones and messages).
4. **Every list paged on the server (B4, B5, D8, G13).** Products, discounts, categories, returns,
   collections, damaged goods: paged lists like orders, with filters, search, tab counts, page totals
   in SQL, computed fields and `attentionReason` per record, and the indexes they need. Pickers
   (products in an order, categories) use search endpoints. The dashboard stops loading whole tables.
5. **Workers that scale (C7).** Due work found through indexes across all stores (transfers past
   their time, confirmations waiting, events and webhooks due, carts to recover, shipments to poll),
   taken with `FOR UPDATE SKIP LOCKED`, run in parallel, so several worker servers share the load and
   an idle store costs nothing.
6. **Store catalog in SQL with a cache (B6).** Paged, sorted and searched in SQL (full-text index),
   product and home pages cached in Redis and cleared when the merchant changes a product, images
   served through a CDN.
7. **Live stream through Redis (E9).** Redis pub/sub per store instead of `pg_notify`, published
   after commit.
8. **Data growth (F10, F11).** Retention jobs for the growing logs; daily summary tables for
   reports, filled by the worker.
9. **Reports and carrier accounts (G13).** Percentages and rates in the report answers; the carrier
   account window uses the server's check.
10. **Operations for growth (H14).** Pool size from config, PgBouncer, a read replica for reports,
    the worker on its own server; the order of moving parts out is in `docs/01_ARCHITECTURE.md`.
11. **Cleanup and rules.** Delete dead helpers; add the target rules to `CLAUDE.md`; update
    `docs/07_CURRENT_STATE.md` and `docs/01_ARCHITECTURE.md`.

Each phase: Go tests of the changed package, dashboard typecheck and build, the phase 0 load test
before and after, and a compare of real records (same numbers, same buttons, same counters).
Server changes need the owner's yes before deploy (`docs/10_SERVER_ACCESS.md`).

## Progress log

- 2026-11-30: review of the dashboard and the API done, plan rewritten for very large scale. Next:
  phase 0 after the owner agrees.
- 2026-11-30: phase 0 done (owner agreed): load tools in `tools/loadtest/` and `cmd/loadtest`, the
  test ran on a throwaway copy, results in `docs/PERFORMANCE_LOAD_TEST.md`. The first limit is the
  dashboard of a big store (orders flags and customers list through `customer_rating` and a cleaned
  phone join). Next: phase 1 (server prices for orders), with the flags and customers list fixes
  from the results.
- 2026-11-30: phase 1 built (A1, A2): `internal/pricing` (one `Price` for the store checkout and the
  dashboard), `OrderPricer` reads catalog prices, apps, code, deposit rule and carried cases in the
  order's transaction; `CreateFromDashboard` prices before saving, `Update` reprices only new lines;
  `POST /admin/orders/quote` feeds the create page (`use-order-quote.ts`); browser price, discount,
  deposit and stock helpers deleted; Excel import keeps typed prices (`itemPricesManual`). Tests:
  `pricing` unit and database tests. Next: phase 2 (server money for returns).
- 2026-11-30: phase 1 merged as #137 and deployed by hand (Actions minutes out). Phase 2 built (A3):
  `returns/money.go` computes a case's shipping cost and customer part (method prices and policies),
  what the customer paid (order ledger; the window may only lower it), surcharge, balance, money
  status and exchange difference; `Register` saves only the server's numbers, `POST
  /admin/returns/quote` feeds the window; the money status is shown, not picked (owner chose to keep
  the window's look). Shared `hooks/use-server-quote.ts`. Next: phase 3 (order money and steps from the API).
- 2026-11-30: phase 3 merged as #139 and deployed. Phase 4, part 1 (the load test's first limit):
  `customers.tier` kept on the row by triggers and a daily worker pass (migration 0047); customers
  page picks its 30 rows before rating them, tabs and counters read the column (no minute cache);
  the blocked flag and filter read it too. Local big store: page 773 to 11 ms, count 443 to 5 ms,
  blocked filter 3.8 s to 95 ms, flags 1 ms. Next: phase 4 part 2 (paged lists for products,
  discounts, categories, returns, collections, damaged goods).
- 2026-11-30: phase 4 part 1 merged as #140 and deployed (migration 0047 live). Part 2 built: returns,
  collections and damaged goods paged on the server (filters, search, tab counters over every record,
  tiles, `attentionReason`), indexes in migration 0048; the dashboard reads pages through
  `useServerPage`, stops loading them at sign-in, sidebar counters only from the server; browser
  reasons deleted. Next: part 3 (products, categories, discount codes and their pickers).
- 2026-11-30: part 2 merged as #141 and deployed by hand (GitHub Actions refuses jobs: the account's
  payment failed, so CI and the automatic deploy do not run). Checked on the server: release
  `4138c59`, API and worker active, health 200, migration 0048 and its three indexes present. The
  session that built it hit its limit; another session continues. Next: part 3 (products, categories,
  discount codes and their pickers).
- 2026-11-30: paused by the owner before part 3 was written (no code changed). Where part 3 starts:
  the server side copies `damaged/list.go` (ListParams, ListPage with tab counts and sums, indexes
  in a new migration) for `catalog` products and categories and `discounts`; the dashboard copies
  `damaged-store.ts` (`fetch*Page`, `*ListQuery`, cache, change signal) and the page's
  `useServerPage`. Users of the whole lists to move to server search: `products-store`,
  `categories-store`, `discounts-store`, `sync.ts` `sideData`, `CreateOrderPage`, `order-import`,
  `product-import`, `use-product-form`, `ReplacementPicker`, `CreateDamagedPage`,
  `order-flow/stock.ts`, `use-order-payment`, `RecoveryMessagesCard`. Next: part 3 when the owner
  says to continue.
