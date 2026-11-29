# Plan: shipping methods the merchant adds (owner, 2026-11-28)

**Status:** In progress
**Source:** the owner's decisions of 2026-11-28 (main session, after the carrier billing work of PRs #26 and #27).
**Read first:** `CLAUDE.md`, `docs/07_CURRENT_STATE.md` (shipping settings), `docs/11_ORDER_LIFECYCLE.md` section 4.

## Where things stand (2026-11-28)

- Shipping methods are app-store cards built on `integrationsStore` (`apps/admin-dashboard/src/lib/integrations-store.ts`):
  `own_couriers` (مناديب المتجر: a list of couriers), `private_company` (one company the merchant deals with by hand),
  and three linked companies `bosta`, `aramex`, `mylerz` (`LINKED_SHIPPING`) that only show "قريبًا" on a real
  store (`isComingSoon`) because no company API is connected.
- Every method has delivery days, a price list per governorate and area (`ShippingPricingSection`), policies (who
  pays a refusal, a return, an exchange, and a store-fault return or exchange), and companies have "المحاسبة مع
  الشركة": five billing modes and an account with movements (`lib/carrier-billing.ts`, `CarrierAccountPanel`,
  API `internal/integrations/billing.go`, table `carrier_account_entries`, migration `0031`). Live since PR #26/#27.
- The store (`services/api/internal/storefront/config.go`, `storeCarrier`) prices shipping from ONE method: the
  one marked `isDefault`, else the first installed one. Orders pick their carrier when shipped
  (`components/orders/order-carriers.ts`: companies plus `courier:<name>` entries from `own_couriers`).
- The API keeps only installed apps; the dashboard merges them into its fixed catalog (`loadIntegrations` in
  `lib/api/integrations-api.ts`), so a shipping method the catalog does not know is not shown today.
- Another session is running `plans/handoffs/PLAN_dashboard_cleanup_2026-11-28.md` in `D:/koko` (uncommitted when
  this plan was written): it removes the sample (non-API) mode and the fixed shipping price fallback, and touches
  `lib/api`, `lib/order-flow/payment-options.ts` and `internal/storefront`. Start the code steps below only after
  that work is merged into `main` (check `docs/14_WORK_BOARD.md` and `gh pr list`), then branch from `main`.

## Decisions (owner, 2026-11-28)

1. The linked company cards (Bosta, Aramex, Mylerz, and `LINKED_SHIPPING` / `isComingSoon`) are deleted. When koko
   connects a company's API, that company gets its own plan: its API, its waybills, its tracking, its statements
   and settlement. Nothing of the manual company setup is copied onto a linked company.
2. One "إضافة جهة شحن" action with two kinds:
   - **شركة شحن**: any number of companies. Each has a name, a contact phone, delivery days, a price list, policies,
     "المحاسبة مع الشركة" (the five billing modes and the account) and fees, and whether it collects cash.
   - **مندوب**: the store's own couriers stay as they are today (one "مناديب المتجر" method holding the list of
     couriers, with its own prices and policies, no fees and no billing). Adding a courier adds a name and a phone
     to that list. The owner asked to keep it and to make sure it works end to end (step 5).
3. A governorate can be active for only one shipping method at a time (companies and couriers alike), so the store
   always knows which method and price a customer gets. The store prices each governorate from the method that
   serves it; the "default method" switch goes away.

## Steps

1. **Remove the linked cards.** Delete `bosta`, `aramex`, `mylerz` from the catalog and the sample data, delete
   `LINKED_SHIPPING`, `isComingSoon` and the linked-only fields and checks in `ShippingAppSettingsPage`
   (`accountNumber`; keep `pickupAddress` as an optional company field if it is useful). Grep for every use
   (orders sample data, `order-carriers.ts`, `collections-store.ts`, printing, docs). Past orders keep their carrier
   name as text, so nothing breaks. Done when no screen or doc mentions a linked company.
2. **Many companies.** The API creates a company: `POST /admin/integrations/shipping` `{name}` -> a new id
   (`co_<random>`) with an SH- number, installed, empty settings; `DELETE /admin/integrations/{id}` for a company
   with no open shipments (otherwise `409` with the reason). The existing `private_company` row stays as the first
   company (same id, so its orders and account keep working). `loadIntegrations` shows every company the server
   returns, not only catalog ids. Dashboard: the shipping page lists the companies and the couriers card, with one
   "إضافة جهة شحن" button that asks the kind (company: asks the name, then opens its settings; courier: opens the
   couriers settings with a new row). Company settings page = today's `ShippingAppSettingsPage` for a company.
   Done when a merchant can add, edit and delete several companies and ship orders with each.
3. **One method per governorate.** A shared check (dashboard `lib/shipping-coverage.ts`, API in
   `internal/integrations`) lists, for each governorate with `ships: true`, the enabled methods that serve it.
   Saving a method that turns on a governorate already served by another enabled method is refused, with the
   message under the governorate row naming the other method ("تشحنها شركة سريع للشحن. أوقفها هناك أولًا.").
   The price table shows those governorates as served elsewhere (read only, with a link). Enabling a method checks
   the same. A store that already has overlaps (before this rule) sees an amber warning on the shipping page listing
   them, and the store uses the first method by number until they are fixed. Remove `isDefault` and its switch.
   Done when the API refuses an overlap (test) and the dashboard shows it under the row.
4. **The store per governorate.** `storefront/config.go` and `pricing.go`: the shipping list is built from every
   enabled method, each governorate priced by the method that serves it; free shipping from and the COD fee come
   from that method's policies, so `GovernorateQuote` carries them. The cart totals and the order use the same
   method. A new order from the store records the serving method as its suggested carrier (the merchant can still
   change it when shipping). Update `docs/04_API_CONTRACTS.md` (`/storefront/config`). Done when two companies
   with different governorates price a cart correctly (storefront test).
5. **Couriers, checked end to end.** Go through and fix what fails: add, edit and remove couriers (names and
   Egyptian mobiles, `isEgyptMobile`); a removed courier's past orders still show the name; shipping an order to a
   courier (`courier:<name>`, no company fees, no account charge); the waybill and courier sheet print the courier's
   name and phone; collections list the cash each courier holds (`holderType: 'courier'`) and its remittance;
   refusal, return and exchange pickups by a courier; the couriers' prices and governorates in the store (step 3
   rule applies). Add a Go test for shipping to a courier and remitting its cash if none exists.
6. **The company account without "save first" (owner, 2026-11-28).** Today `CarrierAccountPanel` shows
   "احفظ الإعدادات أولًا، ثم يظهر هنا حساب الشركة وحركاته." when the chosen mode is not saved yet, so the
   merchant saves, comes back and saves again. Instead, the account and its movements show at once for the chosen
   mode, and "إضافة رصيد" / "تسجيل دفع للشركة" / "تصحيح المبلغ" work right away: choosing a mode card saves the
   billing mode and its settings by itself (only `settings.billing`, through a new
   `PUT /admin/integrations/{id}/billing` that validates it and keeps the balance and the amount owed, with a
   notification), and the rest of the page keeps its normal save. If the mode settings are not complete yet (for
   example a deposit with no amount), the field error shows under the field and the account waits for that field
   only, never for the whole page. The movements table is always shown, empty with its explanation when there is
   none. Remove the "save first" message.
7. **Finish.** `npx tsc --noEmit -p tsconfig.app.json` and `npm run build` in `apps/admin-dashboard`, Go tests of
   `integrations`, `orders`, `storefront`, `collections`, `returns` on the local PostgreSQL
   (`bash tools/testdb.sh start`), docs (`07_CURRENT_STATE.md`, `04_API_CONTRACTS.md`, `11_ORDER_LIFECYCLE.md`
   section 4, `CLAUDE.md` if a rule changed), PR, merge after CI, check the deploy. Mark this plan done.

## Progress log (updated after every step; read this first when resuming)

- 2026-11-28: plan written with the owner's decisions; nothing built yet. Step 6 (account without "save first") added
  by the owner the same day. Carrier billing is live (PRs #26, #27).
  Next: wait for the dashboard cleanup work to be merged into `main`, then step 1.
- 2026-11-29: steps 1 to 6 built on branch `feat/shipping-carriers`: linked cards and the fake AWB window deleted;
  any number of companies (`POST /admin/integrations/shipping`, `DELETE /admin/integrations/{id}`, `AddShippingDialog`);
  one method per governorate (`coverage.go`, `lib/shipping-coverage.ts`, 422 under the row, overlaps note);
  the store priced per governorate (`shippingInfo`, `storeCarrier(apps, governorate)`); couriers only as added
  (no made-up courier), `TestShipToCourier`; billing saves itself (`PUT .../billing`, `useBillingAutosave`).
  Tests: integrations, storefront, orders, collections, returns pass; tsc passes. Next: step 7 (build, PR, deploy).
