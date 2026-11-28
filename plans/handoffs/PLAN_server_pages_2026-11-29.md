# Plan: big lists loaded page by page from the server (step 8 of the dashboard cleanup)

**Status:** In progress
**Source:** owner, 2026-11-28: "server pages, server counters and search, indexes", and "do everything
left" (order in `PLAN_dashboard_cleanup_2026-11-28.md`). Look and behavior of the screens stay as they are.

## Why
Today the dashboard reads every order (200 per request, all pages) and every customer, cart and
return after sign-in, and filters in the browser. A store with 100k orders would load all of them on
every sign-in and after every reconnect. The server already pages orders (`internal/orders/list.go`)
with tabs, period, payment status and search; the dashboard does not use it yet.

## Design
- `ordersStore` stays as the cache of the orders the dashboard has read (details page, live stream,
  dialogs). The orders page reads its page from `GET /admin/orders` with the same filters it shows
  and the server's `total` and `tabCounts`; it reads the page again when a live event arrives.
- Anything that needed "all orders" asks the server for exactly what it needs: one order by id or
  number, a customer's orders, the duplicate check of a phone.
- Flags (duplicate, blocked) and the "new customer" filter are computed by the server with the same
  rules as `lib/order-flags.ts`, so a filter covers every order, not only the loaded ones.

## Steps
1. **Server list complete.** `list.go`: payment method by installed app id (cod = cash on delivery,
   otherwise the wallet channel), customer status `new`, `duplicate`, `blocked`; `customer` (phone)
   filter; each listed order carries its flags; `GET /admin/orders/by-number/{no}`;
   `GET /admin/orders/phone-check?phone=` (open orders of that number within a day, blocked customer).
   Migration: indexes for phone and search (`pg_trgm`). Tests in `list_test.go` / pg test.
2. **Orders page on server pages.** `OrdersManagementPage` + `use-order-filters` read the page from
   the API (`lib/api/orders-api.ts` `fetchOrdersPage`), tab counters from `tabCounts`, pagination from
   `total`, export of filtered results asks the server for all of them; `loadOrders` reads only the
   first page at sign-in.
3. **The other readers of all orders.** Details page and action dialog read a missing order by id;
   `record-numbers.ts` by number; `PhoneWarnings` from phone-check; customer page from the customer
   filter; returns wizard order search from the list API; `RemitDialog`; settings previews use one
   order (or none); `use-pending-counts` from `GET /admin/attention`.
4. **Customers and abandoned carts the same way** (server paging, search, filters, counters).
5. **Finish.** tsc, build, Go tests; docs 04, 07, 08; PR.

## Progress log

- 2026-11-29: plan written; server domains site applied (`koko-domains`, docs 10). Next: step 1.
- 2026-11-29: step 1 done: list filters `paymentMethod` (cod or wallet app id), `customerStatus` new/duplicate/blocked, `customer`, `number`; `flags` on each listed order and on one order (`internal/orders/flags.go`, `customers.BlockedText`); migration `0033_order_list_indexes` (pg_trgm search, phone digits); `TestListCustomerFiltersAndFlags` passes. Owner rule: tests through `tools/test-quiet.sh`. Next: step 2 (orders page on server pages).
- 2026-11-29: step 2 done: the orders page reads its page from `GET /admin/orders` (`orderListQuery`, `use-orders-page.ts`, `fetchOrdersPage`, export through `fetchAllOrders`), tab counters from `tabCounts`, flags from the server (`FullOrder.flags`); in-browser matching and `lib/order-flags.ts` deleted; `ordersChanged` signal (live stream, delete) reads the page again. tsc passes. Next: step 3 (other readers of all orders, then `loadOrders` reads only the first page).
- 2026-11-29: step 3 part 1: sidebar orders counter from `GET /admin/attention` (`lib/api/attention-api.ts`), `OrderGate` reads a missing order before its page or edit page, `PhoneWarnings` asks the server for the number's orders, order number links fall back to the list search. tsc and build pass. Left in step 3: customers page order stats, TrackingSettings reports (with step 10), ConfirmationSettings count, returns wizard order search, RemitDialog; then `loadOrders` reads only the first page.
- 2026-11-29: owner: every table in `TABLE_CARD` (borders on all four sides) with 30 rows a page (`TABLE_PAGE_SIZE`, server default 30); CLAUDE.md updated.
- 2026-11-29: customers page without all orders: the customers list carries `ordersCount`, `totalSpent`, `lastOrderDate` (server, `scanWithTotals`), the preview reads the customer's orders with `customer=`; `ordersOfCustomer` deleted. Test passes. Next: returns wizard, RemitDialog, ConfirmationSettings, TrackingSettings, HomePage, then first page only at sign-in.
- 2026-11-29: step 3 done: returns wizard searches the server (`use-order-search.ts`) and reads a missing order, RemitDialog reads its orders, ConfirmationSettings reads new orders (`deliveryStatus` list filter, `use-orders-matching.ts`), TrackingSettings reads all orders only while open (until step 10 reports), `loadOrders` reads only the newest page. Next: build, full tests, PR; then step 4 (customers and carts on server pages).
- 2026-11-29: #32 and #33 merged and deployed (dashboard no longer loads every order, `DetailsTable`, `TABLE_CARD`). Next: step 4 (customers and abandoned carts on server pages).
- 2026-11-29: step 4 customers done: server `GET /admin/customers` pages (tab, governorate, search, phone, tab counters, governorates; `internal/customers/list.go`), dashboard `useServerPage` (shared with orders), `customersChanged`, `useCustomerOfPhone` for lookups, `RecordGate` (orders and customers), customers no longer loaded at sign-in. Next: abandoned carts.
- 2026-11-29: step 4 done: abandoned carts paged on the server (`internal/carts/list.go`), summary and insights from `/admin/carts/stats` (new value totals), sidebar carts counter from `/admin/attention`, carts and customers no longer loaded at sign-in. Tests pass. Next: step 5 (PR, deploy); then the plan is finished.
