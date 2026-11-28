# Plan: dashboard review fixes (owner, 2026-11-28)

**Status:** In progress
**Source:** the owner's answers to the full dashboard review (side session of 2026-11-28). The live look
is approved: keep every screen as it looks now, change only what is wrong. Home page and reports come
last (owner, 2026-11-28).

## Steps

1. Orders filters: the period filter applied to the list; the assignee filter (fake names) removed until
   order assignment is built (owner: assignment postponed).
2. No sample or fixed numbers that the merchant must set: the shipping price fallback
   (`getShippingPrice`) removed (no price for a governorate means the merchant must add one); every
   other fixed value the merchant should own found and moved to settings or removed.
3. API mode faults: retry on a failed first load, an order removed only on 404, Settings read-only for
   a team member, the design request button.
4. Rule fixes: `#1001` and first person in `HowItWorksCards`, native selects, page descriptions that
   promise what does not exist, off-system colors (same look).
5. Payment methods: no gateway the platform does not have (Paymob, Fawry, Kashier) anywhere; the
   orders payment filter lists only the installed methods.
6. Blocked numbers and duplicate orders: block a customer's number (store checkout refused, dashboard
   warns), and flag a new order from a number that already has an open order today.
7. Import products and orders from CSV (Excel saves CSV).
8. Server-side pages: orders and the big lists loaded page by page with server search and filters.
9. Custom domains: a merchant connects a domain by itself (DNS check, TLS issued automatically,
   nginx serves the store). Server changes need the owner's yes.
10. Home page on real data in the same layout: no fixed counts, store name, carriers or fake event log;
    the fake WhatsApp send and waybill windows replaced by links to the real screens. Then reports.

Next after this plan (owner): notifications center behind the bell, low-stock alert with a limit the
merchant sets, stock movement log.
Postponed (owner): assigning orders to team members and their performance.

## Progress log

- 2026-11-28: plan written.
- 2026-11-28: owner decided: delete the sample mode entirely; every filter shows only installed and enabled apps.
- 2026-11-28: step 1 done (period filter applied with `lib/order-dates.ts`, assignee filter removed, payment filter from installed apps, customer status "new" real, Saudi options gone). Step 2 shipping: no fixed fallback in the dashboard (`shippingQuote.missing`, the create page asks for the price) or on the server (`storefront/pricing.go`, `egypt.Governorates` names only). Refund channels: installed wallets and cash only. Sample mode removed everywhere except `lib/integrations-store.ts`, `lib/order-flow/engine.ts`, `lib/api/collections-api.ts`, `lib/api/integrations-api.ts` (claimed by the carrier billing session; `isApiMode` is a constant `true` until then). Sample data, `orders-data.ts`, the fixture export script and the transfer watcher deleted; failed first load shows a retry. tsc and build pass. Next: step 3 rest, then step 4.
- 2026-11-28: step 3 (order removed only on 404, Settings owner-only in the menu and page) and step 4 (no first person or `#` in the confirmation copy, page descriptions, orders filter hint; short native selects kept, they are not long lists) done; the governorate picker no longer shows fixed prices. "اطلب التصميم" left disabled until plans and billing exist. Step 6 done: migration `0030_customer_block`, `customers.IsBlocked` (+ test), store checkout refuses a blocked number (`phone` error), Settings > الطلبات والدفع "الأرقام كثيرة الرفض" (`autoBlockRefusals`), customer page block switch and reason, customers tab "محظورون", orders list marks "رقم محظور" / "طلب مكرر" (`lib/order-flags.ts`) with two filter options, create-order page warnings (`PhoneWarnings`). Next: DB tests, then step 7 (CSV import).
- 2026-11-28: DB tests pass (storefront blocked-number test added); `TestMigrationsUpDownUp` already failed before this work (0001 down cannot drop `tenants`: a later down migration leaves a dependent object), not fixed here. Step 7 done: `lib/csv.ts`, `common/ImportDialog.tsx` (`ImportButton`), `products/product-import.ts`, `orders/order-import.ts`, buttons on the products and orders toolbars. Docs 03, 04, 06, 07, 08, README and CLAUDE.md updated. tsc and build pass. Next: step 8 (server-side pages), step 9 (custom domains, needs the owner's yes for the server), step 10 (home page, reports); after the carrier billing merge, the last sample leftovers.
- 2026-11-28: owner: block the customer, not the number (main and extra numbers, store checkout and dashboard). Step 9 built (owner said start): `internal/domains` (DNS check, Let's Encrypt via x/crypto/acme, renewal, cert files for nginx), migration `0031`, `/admin/domain`, `/stores/by-host/{host}`, store at the domain root (`onOwnDomain` in the store's `paths.ts`), `CustomDomainPanel` in Settings, nginx `koko-domains` site in `deploy/server-setup.sh` (not applied on the server yet). Next: full tests, clean up, commit, push and PR (owner asked); step 8 and step 10 after.
- 2026-11-28: committed on branch `feat/dashboard-production` and merged `main` (carrier billing #27). The domains migration became `0032` (`0031` is main's carrier accounts). Go tests all pass except the old `TestMigrationsUpDownUp`.
  LEFT, in order:
  1. (done, see next line) Now that carrier billing is merged: remove the last sample leftovers (`lib/integrations-store.ts` INITIAL sample apps and `sampleRates`, `GOVERNORATES` prices in `order-catalog.ts`, `isApiMode` in `lib/api/client.ts` and its users, local paths in `lib/order-flow/engine.ts`, `lib/return-registration.ts`, `lib/order-flow/confirmation.ts`, `lib/api/collections-api.ts` and `lib/api/integrations-api.ts`); tsc, build.
  2. Push the branch and open the PR (owner asked to clean and push everything); CI must pass.
  3. Server step for custom domains (owner said start): run the `koko-domains` part of `deploy/server-setup.sh` on the server (certs folder, nginx site), then try a real domain.
  4. Step 8: server-side pages for orders and the big lists (owner asked what is best; answer given: server pages, server counters and search, indexes).
  5. Step 10: home page on real data, then reports.
  Next after the plan: notifications center (bell), low-stock limit, stock movement log. Postponed: order assignment.
- 2026-11-28: item 1 done: in-browser engine (`engine.ts`), local return registration and confirmation, sample apps and governorate prices, `isApiMode` all deleted; `Actor` and `StepInputs` in `steps.ts`; the order page now saves a carrier assignment on the server (it was local only). tsc and build pass. Next: item 2 (PR).
- 2026-11-28: item 2: merged main (shipping carriers plan, conflicts in CLAUDE.md and 07 resolved), branch pushed, PR opened. Next: item 3 (server step for custom domains, needs the owner's yes), then step 8.
- 2026-11-28: owner: do everything left, in this order: merge this PR, item 3 (domains on the server), item 4 (step 8 server pages), then `PLAN_shipping_carriers_2026-11-28.md`, then step 10 (home page and reports) last; after that the notifications center, low-stock limit and stock movement log. Order assignment stays postponed.
- 2026-11-29: PR #30 merged and deployed. Item 3: `koko-domains` nginx site applied on the server (docs 10); a real domain trial waits for the owner's own domain. Item 4 continues in `PLAN_server_pages_2026-11-29.md`.
- 2026-11-29: item 4 (server pages) steps 1 to 3 live (#32, #33); step 4 in `PLAN_server_pages_2026-11-29.md`. Owner asked for a bordered details table everywhere (`DetailsTable`) and one table card with 30 rows (`TABLE_CARD`), both live. Left here: step 10 (home page and reports), after the shipping carriers plan.
