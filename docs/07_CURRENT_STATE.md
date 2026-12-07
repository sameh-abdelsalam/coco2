# 07. Current state

Last checked against the code, GitHub, Meta and the live server: 2026-12-05 (main `187da98`, #72, live).
Rules for working and for the UI are in `CLAUDE.md`. Where every file lives: `08_PROJECT_STRUCTURE.md`.
Work in progress and the next step: `D:/koko/NOW.md` (the baton between accounts, outside git). The
whole project in one page: `PROJECT_MAP.md`. There are no project skills since 2026-11-30.
Server details and deploy commands: `10_SERVER_ACCESS.md`. History of how the backend was built:
`BACKEND_PROGRESS_LOG.md` and `plans/handoffs/`.

## 1. What is live now

Domain (owner, 2026-11-30): koko is on `cocoorders.com` only (registered at LCN, DNS on Cloudflare,
records DNS only). `kokoorders.online` is dropped with no redirects. The API reads `BASE_DOMAIN`
(default `cocoorders.com`) and builds the store host, dashboard address, pay links and sender from it;
migration `0046` moved the saved store links.

| Address | What it serves | Built from |
| --- | --- | --- |
| `https://dashboard.cocoorders.com` | Merchant dashboard, on the API (`VITE_API_URL=/api/v1`) | `apps/admin-dashboard` |
| `https://cocoorders.com/` | Intro site (and `/privacy`, `/terms`, `/refund`) | `apps/landing-site` (built page; files under `/store/_intro/`) |
| `https://cocoorders.com/store/<slug>/` | The platform store, one build for every merchant | `apps/storefront` |
| `https://cocoorders.com/pay/<code>` | Customer payment page for wallet transfers | `services/api/internal/paypage` |
| `/api/v1/*` on both hosts | Go API (`koko-api`), plus `/api/v1/events` (live stream) and `/healthz` | `services/api` |

Also running on the server: `koko-worker` (timers, WhatsApp outbox, transfer matching, Meta inbox and replies), `koko-done`
(WhatsApp sessions), PostgreSQL 18 (migrations up to `0068_meta_worker_due`), Redis 8, Postfix with DKIM
for the sign-up code email. Product images are stored in Cloudflare R2. The koko Pay Android app
(`apps/koko-pay`) talks to the same API; since 2026-12-03 it saves its setup on the server (a reinstalled or second phone of the store starts from it), follows each sent transfer until it is matched, and reports its health once a minute, shown per phone on the dashboard (أجهزة Koko Pay).

Operations (2026-11-27): merging into `main` deploys automatically after CI passes (Koko Done stays
manual); the database is backed up daily and copied encrypted to Cloudflare R2 (since 2026-12-03), a restore
from that copy is tested every Friday, and a 5-minute monitor emails the owner on any failure. Details in
`10_SERVER_ACCESS.md`. Since 2026-12-02 the repo is `sameh-abdelsalam/coco2` (public, Actions free): CI runs on every pull request and a merge into `main` deploys by itself, then a live check runs.

Work of 2026-11-30 (PRs #77 to #143, all merged and live): the third live review (steps 9 to 23:
honest counters, stable dialogs, order details as stacked tables, «لا يوجد» in empty cells, a
dashboard that stays signed in); the master quality pass fixes (security of sign-in and admin routes,
uuid lookups and indexes, carrier and remittance money in one path, Cairo dates, store HTML cleaning,
lighter worker sweeps, WhatsApp delivery on its own, idempotency and migration safety); WhatsApp
message log and company statements through the import window; the move to `cocoorders.com` and the
intro site's terms, refund, prices and contact details; and the server calculations plan phases 0 to
4 part 2 (load test, order and return money priced on the server, order steps from the API, customer
tier on the row, returns, collections and damaged goods paged on the server). Paused by the owner:
that plan's phase 4 part 3 onward (`PLAN_server_calculations_2026-11-30.md`).

## 2. Parts of the system

| Part | Folder | Stack |
| --- | --- | --- |
| Dashboard | `apps/admin-dashboard` | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui on Radix, react-router-dom, date-fns, lucide-react, react-icons, qrcode |
| Store | `apps/storefront` | React 19, Vite, Tailwind 4; the owner's BigBoyz store rewired to the storefront API |
| Intro site | `apps/landing-site` | React 19, Vite, Tailwind 4, motion, react-router-dom, react-icons; live at `/`, `/privacy`, `/terms` and `/refund` |
| koko Pay | `apps/koko-pay` | Flutter (Android) |
| API and worker | `services/api` (`cmd/api`, `cmd/worker`) | Go, chi, pgx, go-redis, pquerna/otp |
| WhatsApp service | `services/koko-done` | Go on whatsmeow |
| Server setup and deploy | `deploy/` | Bash, systemd, nginx |
| Local tools | `tools/` | `testdb.sh` (local PostgreSQL and Redis), `dev-api.sh`, `graphify.py` |

The dashboard runs only on the API (owner, 2026-11-28: the sample-data mode was deleted). `VITE_API_URL`
defaults to `/api/v1`; locally the `admin-dashboard-api` launch config proxies it to the local API.
Nothing in the dashboard is a fixed sample: every list, price, payment method and company comes from
the store's own data. The in-browser order engine, the sample apps and the transfer watcher were
deleted: every step, transfer match and confirmation runs on the server, and the dashboard sends
the step and shows the server's answer (`lib/order-flow/steps.ts`).

## 3. Dashboard

### 3.0 Look (owner, 2026-11-27 and 2026-11-28; rules in `CLAUDE.md` sections 2 to 5)

- One font, Thmanyah Sans from the owner's official files (Regular 400 and Medium 500 only, `ss01` on titles), for Arabic, English and digits; no tatweel anywhere (owner, 2026-12-04); digits are always English
  (`ar-EG-u-nu-latn` or `en-US` for every date and number). Other fonts (Thmanyah, Bricolage) are deleted.
- Colors after several trials: white page and white sidebar, brand green `#0F9D58`, light green
  highlights, borders `#C8C8C8`, text `#333333`; success statuses their own green; needs-attention amber.
  Cards stand out by a clear shadow; every table is the shared `TABLE_CARD` (border on all four sides,
  2026-11-29) with 30 rows to a page (`TABLE_PAGE_SIZE`, the API default too),
  and their columns share the free width equally (`even-cols`), so the spacing is even.
- Every rounded corner is 7px. Text sizes are Tailwind's own.
- Every accordion and in-place panel opens and closes smoothly (`AccordionRow` for table rows,
  `Collapse` for the rest: filters panel, store settings sections, option blocks).
- "تحتاج تدخّلك": an amber tab on orders, returns, abandoned carts, collections and damaged goods, with
  the reason under each row (`AttentionStrip`, reasons in `src/lib/attention.ts`); the sidebar counters
  open it. The API counts the same (`GET /admin/attention`).
- Payment and delivery status texts in the orders table stay on one line; the order page's edit, print
  label and delete buttons are clearly styled; the order source shows the brand icon alone (Snapchat
  outlined in black).

### 3.1 Shell and pages

- Instant navigation (owner, 2026-12-03): page files are preloaded right after the first page and on sidebar hover (`components/layout/page-files.ts`); the `Suspense` boundary sits in `App.tsx` outside the keyed page and navigation is a transition, so the previous page stays until the next is ready. Reports, ad sources, store domain, store connection, webhooks, campaigns, koko Pay devices, team and permissions keep their last answer in memory (`src/lib/last-seen.ts`) and show it at once while reading again.
- Browser tab (2026-11-28): every page names the tab "CoCo Orders | <page title>" from `PAGE_METADATA`, and the favicon is the intro site's green koko icon (`useDocumentTitle`, `src/hooks/use-document-title.ts`); the sign-in and sign-up screens name it تسجيل الدخول / إنشاء حساب.

- Global header (`AppHeader`): title and description on the right, global search and notifications on
  the left. The search opens any record by its number (`src/lib/record-numbers.ts`) and searches the
  orders for other text.
- Routing: `src/hooks/use-active-page.ts` (URL to page id), `src/lib/page-metadata.ts`
  (`PAGE_METADATA`, `BUILT_PAGES`), `src/components/layout/PageContent.tsx`. `App.tsx` is only the shell.
- Sidebar: platform name "CoCo Orders" (`platform-brand.tsx`); red counters for waiting work
  (`usePendingCounts`); the footer shows the member's two-part name and a logout button (API mode
  only). Pages the member has no permission for are hidden (`PAGE_PERMISSIONS` in `app-sidebar.tsx`);
  the API refuses them anyway.
- Sign-in and sign-up (`src/components/auth/`): sign-in screen, and sign-up by a 6-digit code sent to
  the owner's email (`SignUpPage`, opened with `?signup=1`). Checked against the code 2026-12-01:
  the code lasts 10 minutes with 5 tries, a new code replaces the old one, and the store, its owner
  and its settings are created only after the right code, then the owner is signed in. Sign-in stays
  for 30 days (`JWT_TTL`) and the dashboard renews it on start and every 6 hours. "Forgot password"
  emails a 6-digit code with the same limits and answers the same whether the email has an account.
- Leaving and entering (2026-12-01): the user's own sign-out (`logOut` in `lib/api/session.ts`) clears
  the session cookie and opens the dashboard fresh on its home page, so the next sign-in, of the same
  account or another, starts at home with nothing of the previous account in memory. A new store
  opens fresh on its home page too. Every sign-in opens home (owner, 2026-12-01), never the page that
  was open before, also after a session that only expired. The confirmation ("تم تسجيل
  الخروج", "تم إنشاء متجرك") survives the reload and shows once. Field errors on the sign-in, sign-up
  and reset screens show again on every failed try (`reshowFieldErrors`, `scrollToFirstError`).
- Sign-in limit today (`auth/handler.go` Login): 20 tries a minute per internet address (nginx sends
  the real address, `middleware.RealIP`), right and wrong tries alike; after that "wait a minute"
  until the minute ends. While Redis is down the count goes on in the server's memory. There is no
  limit per account: someone changing internet address can keep guessing one account. People on one
  connection (a home, an office, a mobile carrier's shared address) share the 20. If Cloudflare is
  put in front later, the real address must be read from it or everyone shares one count.
- Every list page opens on "الكل" and follows the shared pattern: toolbar, filters card, tabs with
  live counters, smart table with accordions, floating action bar, pagination. Edit opens the create
  page at `/<module>/<id>/edit`.

| Module | List | Create / edit |
| --- | --- | --- |
| Home | `/` | - |
| Orders | `/orders`, details `/orders/<id>` | `/orders/new`, `/orders/<id>/edit` |
| Products | `/products`, details `/products/<id>` | `/products/new`, `/products/<id>/edit` |
| Categories | `/categories` | `/categories/new`, `/categories/<id>/edit` |
| Customers | `/customers`, details `/customers/<id>` | `/customers/new`, `/customers/<id>/edit` |
| Discount codes | `/discounts` | `/discounts/new`, `/discounts/<id>/edit` |
| Payments (app store) | `/payments` | `/payments/<app-id>` (settings) |
| Shipping (app store) | `/shipping` | `/shipping/<app-id>` (settings) |
| Abandoned carts | `/abandoned-carts` | - |
| Returns (refusal, return, exchange) | `/returns` | floating window, no route |
| Damaged goods | `/damaged` | `/damaged/new`, `/damaged/<id>/edit` |
| Collections (cash on delivery) | `/collections` | - |
| Team (إدارة الفريق, owner only) | `/team` | `/team/new`, `/team/<id>/edit` |
| Settings | `/settings/<tab>` | - |

### 3.2 Orders (`src/components/orders/`, engine in `src/lib/order-flow/`)

The full lifecycle agreed with the owner is `11_ORDER_LIFECYCLE.md`; the rules are in `CLAUDE.md`
("Orders", "Order flow").

- List (`OrdersManagementPage`): four filters (period, applied on the order date; payment status;
  payment method, listing only the installed and enabled payment apps; customer status: high
  delivery, new, risky, duplicate orders, blocked numbers), all applied by the server: the page reads
  only its page from `GET /admin/orders` (`orderListQuery`, `use-orders-page.ts`, 2026-11-29), with
  the server's tab counters and flags, and reads it again on a live event; the dashboard never loads every
  order: `ordersStore` is a cache, each screen asks the server for what it shows (one order through
  `RecordGate`, searches through `use-order-search.ts`, small sets through `use-orders-matching.ts`,
  the sidebar counter from `/admin/attention`; Settings > التتبع reads its figures from `/admin/ads/*`
  since 2026-11-30). Customers and abandoned carts are read the same way (2026-11-29): their pages from the server (`useServerPage` in `hooks/use-server-page.ts`, shared with orders), customer lookups by phone (`useCustomerOfPhone`), the carts summary and insights from `/admin/carts/stats`, and the sidebar counters from `/admin/attention`; status tabs, table with number, source, customer,
  delivery rate, products, total, payment status, delivery status, carrier, actions. Accordions:
  customer, delivery rate, products, payment, delivery status (next steps), carrier
  (`OrderCarrierPanel`). Floating bar: bulk status (`BulkStatusDialog`, simple steps only, each order
  through the engine, skipped ones listed with the reason), bulk shipping (`BulkShipDialog`), export,
  delete. Under the customer: "رقم محظور" and "طلب مكرر" (another order from the same mobile within a
  day; worked out by the API in `internal/orders/flags.go`). "استيراد من ملف" imports orders from CSV (one line per product, lines
  with the same file number make one order, cash on delivery with the method that serves the governorate).
- Details page (`OrderDetailsPage`): one column of full-width tables, one under the other with nothing beside them (owner, 2026-11-30): a statuses table (status, payment, confirmation, total, the
  needs-action reason), products, money (`OrderMoneyPanel`: plan, required transfer or الدفع الجزئي,
  received, due on delivery, held by the carrier, refunded, every ledger line and the money actions),
  next steps (`OrderActionsBar` opening `OrderActionDialog`), customer and its record, source, and
  the activity log (`OrderHistoryCard`). Edit, print label and delete in the header.
- Create and edit (`CreateOrderPage`, payment in `use-order-payment.ts` and `OrderPaymentSteps`):
  customer (a known mobile fills the rest; changing it clears them), products and notes, source for
  manual orders ("من أين جاء العميل؟"), payment from the installed apps (cash on delivery, full
  transfer, or الدفع الجزئي with the rest on delivery), shipping from the chosen carrier's
  governorate or area price (or a price the merchant types), discount code, an amount the customer
  owes from an earlier case (`previousDue`), and the start status. koko Pay's connection is shown
  in the transfer step. Every amount of a new order is the server's (2026-11-30, plan
  `PLAN_server_calculations_2026-11-30.md` phase 1): the page sends only the choices to
  `POST /admin/orders/quote` (`hooks/use-server-quote.ts`, a moment after each change) and shows the answer;
  saving prices the order again in the same transaction (`internal/pricing`, shared with the store
  checkout), from catalog prices, the installed apps, the code, the deposit rule and the carried
  cases. Editing reprices only new or changed lines from the catalog; stock moves only on the server.
  Excel import keeps the piece and shipping prices typed in the file (`itemPricesManual`,
  `shippingManual`); the server computes the rest.
- Statuses: stored `DeliveryStatusId` (new, confirmed, processing, shipped, delivered, cancelled
  before shipping, refused, partial return, full return, exchanged, lost); the shown status
  (`orderStatusView`) splits confirmed and cancelled into manual and automatic, and shows
  قيد التأكيد, فشل التأكيد and فشل التحويل for new orders.
  Payment status is computed from the ledger (`src/lib/payment-status.ts`).
- Steps (`rules.ts`), each in its floating window: confirm, send the WhatsApp confirmation, start
  preparing, hand to a carrier, delivered (full or a lower amount), cancel before shipping, refusal /
  return / exchange (return window), lost shipment (`LostForm`: who bears it, resend or refund),
  reopen, confirm a transfer by hand, remind the transfer, switch to cash on delivery, register a
  deposit (تسجيل عربون: a deposit or the whole amount by transfer on a cash-on-delivery order before
  shipping), refund (the full amount owed), carrier compensation.
- Protected actions (refund, reopen, delete, and the deletes of other records): the owner acts
  directly; a team member needs a 6-digit code from a manager's authenticator app (one approval
  window, `ApprovalPrompt` and `usePinGate` in `PinGate.tsx`). With no app linked only the owner may
  act. The old owner PIN is gone (2026-11-26).
- Confirmation (`confirmation.ts`): trusted customers (the tier above) are confirmed at once; otherwise the WhatsApp
  request is sent (when linked and auto send is on) and followed by a poll (تأكيد / تعديل / إلغاء);
  a vote or the reply 1, 2, 3 confirms, asks for a change or cancels, and the matching answer is
  sent. Orders at or above the call amount still need a call; optional auto cancel.
- Wallet transfers (`internal/orders/transfers.go` on the API): the
  customer's transaction number or own mobile is matched with koko Pay's receipts on the exact
  amount; after the waiting time (each method's own, default 10 minutes) the payment fails, with
  actions (remind, switch to cash on delivery, confirm by hand, cancel). An automatic reminder can go
  out once after the method's N minutes. The customer gives the number they transferred from, used in
  matching (reference + amount, else sender + amount, else the order's phone + amount). Every order
  waiting for a transfer gets a payment link (`/pay/<code>`).

### 3.3 Catalog, customers and discounts

- Products import (2026-11-28): "استيراد من ملف" reads a CSV (one line per variant, same name = one
  product, missing categories added), reviewed line by line before saving.
- Products (`src/components/products/`): image, name, code (PR-), category, price (one piece, with
  the old price struck through, or "لكل متغير سعر"), stock, variants accordion. Create/edit: images
  uploaded at once to R2 in two WebP sizes (`useImageUpload`), variants switch (main variants with
  sub-variants); a variant with one row has its own price and stock with no sub-variant name
  (a black shirt is just "أسود"; owner, 2026-12-01), names are asked once a second row is added, optional store page content, weight and size, category, publishing switch. Form
  state in `use-product-form.ts`, validation in `product-draft.ts`, one file per step.
- Product and customer pages (2026-12-01, owner): the preview button and the PR- and CU- numbers
  open `/products/<id>` (`ProductDetailsPage`: price, stock, status and code, images, every variant
  with all its prices and stock, store page and Google text, shipping size, stock movements) and
  `/customers/<id>` (`CustomerDetailsPage`: totals and tier, WhatsApp and call, contact and address,
  rating with what is needed before shipping, the newest 30 orders), laid out like the order's page
  with the shared `DetailsHeader`. The old preview windows are gone. A sub-page (details, edit, new)
  now needs the same permission as its module (`pageAllowed`).
- Screens changed 2026-12-01 (owner): block and unblock a customer with a reason from the customer's
  page and the order's page (`BlockCustomerButton`; an automatic block shows no button); the order's
  product search lists every variant with its SKU, stock and price and finds by product name, variant,
  product code or SKU, and adding the same product and variant again raises its quantity; the
  "full amount or part" buttons answer at once; shipping company: pickup fees and collection fees in
  their own cards, collection fees behind a switch with a worked example; shipping policies: free
  shipping behind a switch (the cash on delivery fee moved to the cash-on-delivery payment method on
  2026-12-02), the four "who pays" questions as closed rows
  showing the chosen answer; "one price for many governorates" in three numbered steps with switches
  instead of checkboxes.
- Payments, shipping and collections review (2026-12-01, owner): a remittance line is remitted
  once only (before, the same money could be written twice on an order); the remittance window
  takes only collected money of one company or courier, never more than was collected, dated in
  Cairo time; every saved payment or shipping setting is checked on the server (`integrations/
  validate.go`: no negative prices or fees, percents 0 to 100, courier numbers, who-pays rules);
  a company account that holds money or a debt is never lost: its payment mode cannot change and
  the company can be neither deleted nor uninstalled until it is settled, and a shipping method
  with orders being prepared or shipped cannot be uninstalled (owner: everything closed first);
  the unused `GET /admin/shipping/quote` route is removed. Tests: `collections/remit_pg_test.go`,
  `integrations/account_pg_test.go` (`TestOpenAccountIsKept`).
- Order account and details (2026-12-02, owner): every order keeps how its total was made
  (`orders.pricing`, migration 0049, saved by the dashboard pricer and the store checkout), and the
  order page shows it in "حساب الطلب" (`OrderPricingPanel`: products, code and transfer discounts,
  shipping or free shipping, cash on delivery fee, payment method fee, carried amount, total, then
  what is paid ahead and on delivery; an older order shows what its stored amounts do not explain
  as one line) and "بيانات الطلب" (date, entered from, source, how it was confirmed, stock held,
  pieces). An edit keeps the agreed transfer discount and fees in the total (before, it dropped
  them), on the server and on the edit page. Creating a shipment at a company holds a per-order
  lock from the check to the save, so two taps cannot create two billed shipments. Settings save
  notifications name the server's reasons.
- Shipping review (2026-12-02, owner): the price on the create-order page is asked 120 ms after a
  change instead of 250, only for what changes it (the phone once it is a whole number, never the
  transaction number or the transfer answer), with `DotsSpinner` by the total while the answer
  comes (the server answers in 2 to 3 ms, measured live); the edit page lists the saved fees and
  transfer discount. The trip back of a refusal, return or exchange is priced by the company that
  carried the order (its prices even if it no longer serves the governorate), then the governorate's
  method when there is none, and charged to that company (`returns/money.go` `suggestShipping`);
  before, the governorate's method was priced even when another company carried the order. A
  shipment with no price for its address says so in the order's log instead of a silent zero cost.
  The customer tier is colored text with no background or frame everywhere.
- Categories: shown or hidden, store link, products count, image. Renaming moves products to the new
  name; deleting moves them to "بدون تصنيف".
- Stock rules on the server (checked against the code 2026-12-01; `catalog/stock_tx.go`,
  `orders/engine_delivery.go`, `orders/edit.go`, `orders/external.go`, `damaged/damaged.go`): stock is
  kept per variant and changes only inside the order's own save, with the variant row locked so two
  orders never take the same last piece. A store checkout refuses a quantity above the stock at that
  moment but holds nothing; a new order holds nothing either. Confirming holds the pieces (a merchant
  may confirm knowingly without stock, then nothing is held); starting to process holds them if they
  were not held and refuses when stock is short. Cancelling or deleting an order that holds pieces
  gives them back; editing the products of a holding order gives the old pieces back and holds the new
  ones. Pieces come back from a refusal or a return only when inspected as good; damaged ones go to the
  damaged goods page, and a piece damaged in the warehouse leaves the stock. A lost shipment returns
  nothing. An exchange holds the replacement pieces. A product is deleted outright (its old orders keep
  the name). Every change goes to the stock log.
- Known gaps in stock (2026-12-01, not fixed): "low stock" has two numbers: the products list and the
  store badge use a fixed 5 (`LOW_STOCK_LIMIT`, `catalog.LowStockLimit`), the bell uses the store
  setting (3 by default). An order line whose product is not in the catalog any more (or never was,
  for example a typed or imported name) passes the stock check and holds nothing, without a warning.
  Two customers may both order the last piece from the store; the second one is stopped only at
  confirmation.
- Customer tiers kept on the row (2026-11-30, migration 0047, plan phase 4): `customers.tier` holds
  customer_rating's answer, refreshed by triggers (an order's status, number or date, a customer
  saved or blocked, the store's rating settings) and by the worker once a day
  (`customers.RefreshTiers`). The list's tabs and counters, and the orders filter and flag "محظور",
  read it (load test fixes: customers page 773 to 11 ms, blocked filter 3.8 s to 95 ms on a store with
  200,000 orders); the page rates in full only the 30 rows it shows.
- Customer tiers (owner, 2026-11-29): one SQL function, `customer_rating` (migration 0034), rates every
  customer live from the orders (the newest `rateWindowOrders` 10 finished orders of the last
  `rateWindowMonths` 12 months; a returned order counts as received and only raises the return rate)
  and decides the tier: new (عميل جديد, no percent), trusted (موثوق: 3+ received and the trust rate,
  auto-confirmed under the call amount, 1000 EGP by default), good (جيد, WhatsApp), risky (خطر,
  WhatsApp and a call), critical (خطر جدًا: under 50% or 2 refusals in 30 days; call and a deposit,
  processing refused until one is recorded), blocked (محظور: by hand or 3 refusals by default). The
  customers list, its tabs (new tabs خطر جدًا and جدد), the record, the order engine (the tier is logged
  when confirmation starts and kept in `orders.customer_tier`), the store checkout, the orders blocked
  flag and cart recovery all read it; the dashboard only draws it (`lib/customer-tier.ts`, `TierBadge`:
  "استلم 8 من 10 • 80%"). Settings > الطلبات والدفع > تقييم العملاء holds the numbers.
- Customers: tier tabs, contact
  links (call, WhatsApp), address accordion, orders count, purchases and last order computed from the
  orders. Every saved order saves or updates its customer. Mobile numbers: `isEgyptMobile`, unique.
  Blocking (2026-11-28, migration `0030`): the customer page blocks a number with a reason; numbers
  with at least `autoBlockRefusals` refusals are blocked automatically (`customers.IsBlocked`, same
  rule in `isCustomerBlocked`); the store refuses their checkout; the customers list has a
  "محظورون" tab; the create-order page warns about a blocked number or an order from the same number
  in the last day (`PhoneWarnings`) but lets the merchant save.
- Discount codes: percent or fixed, minimum products value, maximum uses, period, on/off; applied
  on the create-order page and in the store cart (checked by the server).

### 3.4 Payments, shipping and team

- Payments and shipping are app stores (`AppStorePage`) on `integrationsStore`: install, settings,
  uninstall. Payment apps: cash on delivery, Vodafone Cash, InstaPay (and the other wallets in
  `order-catalog.ts`).
- Every payment rule lives on its payment method now, not in Settings (2026-12-02, owner, plan
  `PLAN_payment_methods_2026-12-02.md`): each transfer method (Vodafone Cash, InstaPay) sets, on its
  own page (`PaymentAppSettingsPage`, `PrepaySettingsFields`), what the customer pays ahead (the whole
  amount, a deposit, or the customer's choice), how the deposit is worked out (shipping price, a fixed
  amount or a percent), the first-shown choice and a minimum order for the deposit, the transfer
  waiting time, the automatic reminder, a prepaid discount, an extra fee and a maximum order value;
  a card at the top (`PrepaySummaryCard`) explains from the saved rules what the store's customer sees.
  Cash on delivery sets only its own fee (moved here from the shipping policy) and a maximum order
  value. The rules are saved as `settings.prepay` on the method (`orders.PrepaySettings`); the store
  enforces each method's mode while an order created in the dashboard may choose freely, and the order
  page gained a "تسجيل عربون" step for a deposit on a cash-on-delivery order before shipping. The old
  Settings cards (transfer time, deposit, transfer reminder) and the shipping-policy cash-on-delivery
  fee were removed.
- Shipping (2026-11-29, `PLAN_shipping_carriers_2026-11-28.md`): one
  "إضافة جهة شحن" button (`AddShippingDialog`) adds any number of shipping companies (`co_<id>`, the
  first keeps `private_company`; each with its name, phone, delivery days, prices, policies, billing
  and account; deleted only with no orders being prepared or on their way) or a courier to the one
  "مناديب المتجر" list. The linked company cards (Bosta, Aramex, Mylerz) were deleted; a company whose
  API koko connects gets its own plan. One method per governorate: a governorate is served by the one
  enabled method that ships there with a price (`lib/shipping-coverage.ts`, `internal/integrations/coverage.go`);
  saving an overlap is refused with the message under the governorate row, the price table shows
  governorates served elsewhere, and an amber note lists overlaps from before the rule (the older SH
  number serves them). The default-method switch is gone: the store, new orders, imports and return
  suggestions use the method that serves the governorate. The billing choice saves with its own
  container's save button (`PUT /admin/integrations/{id}/settings`); the old autosave and its route are deleted (2026-12-04).
  The orders carrier list shows only enabled companies and the couriers the merchant added.
- Shipping work on the orders (2026-11-28): assigning a company or courier before shipping is saved
  on the API with a history line (`assign_carrier`); "طباعة البوالص" prints real A6 waybills (store,
  order number with a QR code, customer, phone, area, address, items, amount to collect, notes) and
  logs each print (`label_printed`); "كشف المندوب" prints the day's sheet per courier or company with
  the amounts to collect and signature lines (`orders/shipping-papers.ts`).
- Printing (2026-11-28, `lib/print/`): before each print a window asks for the paper (thermal 4x6 in,
  thermal 100x100 mm, A6, A5, A4 with 4 waybills per page, 80 mm roll; the sheet: A4 portrait, A4
  landscape, 80 mm roll), remembered on the device (`PrintPaperPrompt`). Exact page sizes, black only,
  sizes scaled to the paper; a Code 128 barcode (JsBarcode, MIT) for courier scanners and a QR code for
  phones; printed through a hidden frame (never blocked) with the browser's print, so any installed
  printer or "Save as PDF" works.
- Shipping prices are only the merchant's (2026-11-28): with no price for a governorate the store
  does not ship there and the create-order page asks for the price; there is no fixed general list
  (`egypt.Governorates` holds names only).
- Shipping settings: delivery days, default method, policies (free shipping from, COD fee, who pays a
  refusal, a return, an exchange, and a return or exchange that is the store's fault: each merchant
  decides, the store pays by default), prices per governorate and area (`ShippingRatesTable`), and
  "المحاسبة مع الشركة" (2026-11-28, `lib/carrier-billing.ts`, API `internal/integrations/billing.go`):
  five ways to pay a company: taken from the collections (remitted daily, weekly or every N days),
  paid per shipment (wallet, InstaPay, cash to the courier or at the branch; at pickup or later), a
  prepaid balance, a fixed deposit (with what it lacks), or a monthly invoice; plus pickup and
  collection fees in plain wording. Each shipment is charged when the order is handed over
  (`carrierCharges`, `chargeCarrierAccount`). The account (`CarrierAccountPanel`) shows the balance
  or the amount owed and the latest movements (table `carrier_account_entries`, migration `0031`);
  top-ups, payments and corrections (with a reason) go through `CarrierAccountDialog` and
  `/admin/integrations/{id}/account`. A settings save never changes the balance or the amount owed.
  The collections page lists every account that holds money or a debt (`CarrierAccountsCard`).
- CoCo Pay, the one optional gateway (owner, 2026-12-04): إدارة الدفع shows two methods, الدفع عند
  الاستلام and CoCo Pay (`lib/coco-pay.ts`; install/uninstall both channels together). Its settings
  (`/payments/coco_pay`, `CocoPaySettingsPage`) hold one `TransferChannelCard` per channel
  (Vodafone Cash, InstaPay: numbers, prepay rules, discount, limit, fee, own save) and the phones
  (`KokoPayDevicesCard`: DV- numbers, last contact, stop). A channel cannot be turned on until a
  linked phone finished its setup (`phoneReady`, dashboard only); while on, an amber note shows
  when no phone was seen for 60 min, a permission is closed or reading stopped (`phoneWarnings`).
  The server still keeps each channel as its own app.
- Team (`src/components/team/`): members with EM- numbers, ready roles, one switch per permission,
  stop or restart, new password, and the team's performance in a period.

### 3.5 Returns, damaged goods, collections, abandoned carts

- Lists read page by page from the server (2026-11-30, plan phase 4): returns, collections and
  damaged goods join orders and customers. The server filters, searches, counts every tab, sums the
  tiles and sends each row's `attentionReason`; the dashboard no longer loads these lists at sign-in,
  exports page through the server, and the sidebar counters come only from `GET /admin/attention`.
  The return window reads the cases of its order (`?orderId=`); a damaged piece opened from a link
  is read through `RecordGate`. Indexes: migration 0048. Products, categories and discount codes are
  still loaded whole at sign-in (`sideData` in `lib/api/sync.ts`); paging them is the plan's phase 4
  part 3, not started.
- Returns: registered and edited only in `ReturnWizardModal` (order, what happened, pieces, shipping
  and money, review). Pieces return to stock or damaged goods only on arrival (`InspectReturnDialog`).
  Money settled from the returns page (`CaseMoneyDialog`: refund, collect, carry to the next order,
  waive). A new exchange creates a linked replacement order. Return window days in Settings. The
  window's money (shipping cost and the customer's part from the method, what the customer paid
  from the order's ledger, balance, money status, exchange difference) is the server's answer to
  `POST /admin/returns/quote` (`useServerQuote`, 2026-11-30, plan phase 2); the merchant can type a
  cost, pick who pays, lower what was paid, and the money status is shown, not picked.
- Damaged goods: loss at purchase cost; sources return, shipping, warehouse; statuses awaiting
  decision, written off, repaired, returned to supplier, compensated.
- Collections: money held by carriers and couriers, remittance window (`RemitDialog`) with fees and
  short amounts, per-row actions, carrier accounts card (balances and invoices).
- Abandoned carts (complete, 2026-11-28): summary for a period, status tabs, columns for the step
  the customer reached, ad source and campaign, follow-up score (0-100: delivery rate, value, step;
  the abandoned tab is sorted by it) and messages sent, items accordion with the recovered order and
  amount, WhatsApp chat link, and a "why customers leave" card (step, products, source, governorate,
  amount brought back by the messages). Settings on the API, every option the merchant's: wait
  before a cart counts as abandoned, up to 3 messages (each on/off, delay, text, its own discount
  code), quiet hours, weekly limit per phone, skip customers with a low delivery rate, low-stock line.
  The message link reopens the same cart and checkout form (`?cart=<token>`). The store saves the
  name and phone as soon as the phone is valid, the step, and the visit's ad source.

### 3.6 Settings (`src/components/settings/`, data in `src/lib/settings-store.ts`)

Tabs, each at `/settings/<tab>`, saved through `PUT /admin/settings` (owner only):
- Store (`StoreSettings`): store link (set at sign-up, `cocoorders.com/store/<slug>`), storefront
  on/off, store info, policies, logo, contact and social, custom domain (`CustomDomainPanel`, see below).
- Store style (owner 2026-12-07): first a gift card (`StyleGiftCard`, «مجانًا مع أي باقة», both ways), then the AI tools card (connect any AI tool to edit the store's theme,
  `internal/mcp` + `internal/themes`) and «تصميم متجرك» (`StoreDesignOffer`): a subscribed store sends a
  link, 1-5 uploaded screenshots and notes (`POST /admin/design-requests`, `billing/design.go`,
  migration 0072); one open request at a time; status and the team's reply show to the store. Not
  subscribed: refused with a «اشترك الآن» link. The AI tool is subscription-only too: `POST /admin/ai-tools` and `/mcp` answer 403 `not_subscribed` (`mcp/tokens.go`). The panel page «طلبات التصميم» sets status and reply.
  The 144 bought themes (`themes-bundle/`) were deleted (owner 2026-12-07).
- Subscription payments (owner 2026-12-07, `billing/window.go`): a Fawry or Aman code waits 3 hours (`CashWindow`, EasyKash makes it with the same expiry), a card, wallet or Apple Pay payment 10 minutes (`InstantWindow`, only for the confirmation to arrive). The page waits on the newest payment still open in its window and opened after the last paid one, with a countdown; it reads every 15 s (DB only) and the API asks EasyKash at most once a minute (`checked_at`). After its window a payment shows as expired (panel: abandoned), but paying it still counts. «سجل المدفوعات» (`GET /admin/subscription/payments`).
  At most 5 new payments per store per hour (`MaxPaysPerHour`, 429 `too_many_payments`); every open code stays payable in its window; each paid payment adds one year.
- Platform admin emails (`internal/adminnotify`, to `PLATFORM_ADMIN_EMAILS`): every new store,
  every newly paid subscription, every new design request.
- Platform subscription (`SubscriptionSettings`, owner 2026-12-07): yearly 10,000 ج.م through
  EasyKash (fees on CoCo). Two cards: status, then the phone and one tile per way (card, wallet,
  Apple Pay, Fawry, Aman); a tile opens EasyKash on that way alone. API `internal/billing`:
  `GET /admin/subscription`, `POST /admin/subscription/pay` (owner), signed callback
  `POST /webhooks/easykash` adds one year to `tenants.paid_until` (migration 0070). A missed
  callback is caught on `GET /admin/subscription`: the 5 newest unpaid payments of 3 days are asked
  of EasyKash (`cash-api/inquire`) and a PAID one counts once. Nothing is locked when unpaid yet.
  Phone in its own card, filled from the store phone; a way tapped with no phone says so under
  the field. A payment opened and not confirmed shows its own card (Fawry/Aman: code sent to the
  phone, pay before 48 h; other ways: 30 min) and the page asks again every 10 s and on coming back,
  so no refresh is needed. Price: set in the platform admin panel, else `SUBSCRIPTION_PRICE_EGP`.
- Platform admin panel (owner 2026-12-07): own bundle (`apps/admin-dashboard/platform.html`,
  `src/platform-admin/`, `vite.platform.config.ts` -> `dist-platform`, deployed to
  `/var/www/koko/platform`), served at a secret path from `/etc/nginx/snippets/koko-platform.conf`
  (server only). API `internal/platformadmin` at `/api/v1/platform/*`: admins listed in
  `PLATFORM_ADMIN_EMAILS`, password set by an emailed code (table `platform_admins`, migration
  0071), own HttpOnly cookie on `/api/v1/platform` and own token key. Pages: overview, stores
  (search, tabs, stop/restart, add days, end subscription), subscription payments (paid, awaited,
  not completed), settings (price in `platform_settings`). A stopped store (`tenants.status`
  suspended): its team cannot sign in or use the API, its shop is already hidden.
- Custom domain (2026-11-28, `internal/domains`, migration `0032`): the owner writes the domain
  (and whether www opens too); the screen shows the DNS record to add (CNAME to cocoorders.com for
  a sub domain, A to the server's addresses for a bare domain) and the live status (waiting for DNS,
  issuing, working, not yet). koko-worker checks the DNS every few minutes, gets a free Let's Encrypt
  certificate by itself (HTTP check answered by any API server from `acme_challenges`), keeps it in
  the database with its key sealed by APP_SECRET, writes it to `/var/lib/koko/certs/<host>.crt|key`
  on every server and renews it 30 days before it ends. nginx's default server reads the certificate
  by the host name (no reload) and serves the same store build at the root of the domain; the store
  finds itself with `GET /api/v1/stores/by-host/{host}`, and the domain is allowed to call the store
  API. Blocked customers are blocked on all their numbers (main and extra).
- Store connection (`store-connection/`): public key, secret keys, allowed addresses.
- Ads (side-menu section «الإعلانات» since 2026-12-06, `components/ads/AdsPage.tsx`, cards in
  `settings/tracking/`, on the API since 2026-11-28). Pages in the order a merchant works: ربط المنصات,
  الأحداث والتتبع, الجماهير والكتالوج, روابط الحملات, أداء الإعلانات. ربط المنصات: Meta only by the
  automatic connect inside its row (`MetaAutoConnect`, no typed pixel); TikTok, Snapchat and Google by
  pixel id and server key (kept on the server, shown only as saved, test code, server sending on/off,
  test event button), each row with its own save; when the purchase counts (ordered, confirmed, delivered), quality signals (confirmed,
  paid online, delivered) and each store event on/off, the real event log with health and retry,
  performance per platform and campaign on delivered orders (cost per delivered order, return on
  spend) with spend per month and campaign, campaign links with short links and click counts, and
  the product feed link (`/api/v1/feeds/<slug>.xml`). Every store or theme on the storefront API
  loads the pixels and sends the events with `koko/tracking.ts`.
- Order confirmation (side-menu page «تأكيد الطلبات التلقائي» under المبيعات since 2026-12-06,
  `components/confirmation/ConfirmationPage.tsx`, cards in `settings/confirmation/`): `/confirmation`
  shows the two ways (`ChooseWayCard`); each opens its own page with the header back button:
  `/confirmation/quick` (الربط السريع: QR from Koko Done, number age, number health) and
  `/confirmation/official` (الربط المعتمد من Meta: an official number connected there or reused, Meta's
  review of the confirmation template, Meta prices in US dollars from `lib/meta-prices.ts`). Once one
  way is connected the other is locked (also on the server) until «فصل وتغيير الطريقة» on the
  connected way's page. After connecting, that page shows: confirmation on/off and auto send, the
  fixed messages as WhatsApp previews (not editable; a poll on the quick way, three buttons on the
  official one), the message log, and the rules (reply time, auto cancel, call amount, trusted rate;
  the send-result wait only on the quick way).
- Orders and payment (`OrderFlowSettings`): return window days, customer tiers, the stock alert, and
  the automatic block of numbers with many refusals (`autoBlockRefusals`, 0 = off). The transfer
  waiting time, the deposit rule and the transfer reminder are no longer here: they moved to each
  payment method's page in Payment management (2026-12-02). Settings are the owner's: hidden from team
  members in the menu, and the page says so if opened.
- Manager approval (`manager-auth/`): link an authenticator app with a QR code, linked managers,
  audit log.

### 3.7 Shared building blocks

| Area | Files |
| --- | --- |
| Stores (`createCollection`, filled from the API by `src/lib/api/sync.ts` in API mode) | `src/lib/*-store.ts` |
| API client | `src/lib/api/` (`client.ts`: token, `Idempotency-Key`, approval retry, Arabic errors; one file per area; `live.ts` reads `/api/v1/events`) |
| Order steps and checks | `src/lib/order-flow/` (`steps` sends each step to the server; `rules`, `ledger`, `stock`, `confirmation`, `payment-options`, `messages`, `derive` show and check) |
| Helpers | `money.ts`, `phone.ts`, `images.ts`, `names.ts`, `notify.ts`, `record-numbers.ts`, `order-catalog.ts` |
| Data tables | `src/components/data-table/` |
| Page pieces | `src/components/common/` (`ModulePage`, `form`, `ApprovalPrompt`, `PinGate`, `StatusPill`, `CopyField`, `GovernorateSelect`) |
| Floating save buttons (2026-11-29) | `FormActions` in `src/components/common/form.tsx`: save and cancel floating on their own on the left, no bar behind them (`ui/floating-bar.ts`, 15px, dark shadow), drawn with the table bar at the very bottom of the screen through `layout/BottomBars.tsx`; a spacer keeps the end of the page visible above it. Used by every create and edit page (orders, products, categories, customers, discounts, damaged goods, team, payment and shipping app settings), the settings tabs, the store addresses card (ربط المتجر) and the abandoned carts settings card (stacked above the table bar) |
| Tables (2026-11-29) | `TABLE_CARD` and `TABLE_PAGE_SIZE` in `src/components/data-table/table-card.ts`: a border on every side, at most 30 rows per page, as tall as its rows. `EmptyTableRow` (`data-table/empty-table-row.tsx`): "مطابقة للبحث أو الفلاتر" only with a filter applied, otherwise "مضافة بعد". No empty-then-full jump: the first orders page is read at sign-in and every orders query opens on its last answer (`cachedOrdersPage` in `lib/api/orders-api.ts`); the approvals log keeps its last page too. Floating bars use `rounded-bar` (15px) |
| Details tables (2026-11-29) | `DetailsTable` in `src/components/data-table/details-table.tsx`: outer border, light green header row, a line between every column and row. `AccordionFields` is one `DetailsTable`; product, variant, return and cart items, money movements, carrier account movements, remittance fees and the order page customer use it |
| Floating windows, calendar, switch, spinner | `src/components/ui/` (`modal-overlay`, `floating-range-calendar`, `switch`, `dots-spinner`, `toaster`) |
| Design tokens (colors, radius, motion, font `--app-font` = Thmanyah Sans) | `src/index.css` |
| Settings: البيانات الشخصية (2026-12-03) | Tab `profile` in `components/settings/ProfileSettings.tsx`, shows name, email, role, account number, store name and link, account creation date (`GET /auth/profile`, `internal/auth/profile.go`); only the email (with the current password) and the password (current password, or a code emailed through نسيت كلمة المرور) change there (`AccountChangeCards.tsx`, `POST /auth/email/change` and `/auth/password/change` in `internal/auth/account_change.go`). A team member opening `/settings/profile` sees it too; the other tabs stay for the owner. Last sign-in is not recorded yet |

## 4. Backend (`services/api`)

- One Go module, two programs: `koko-api` (HTTP) and `koko-worker` (every 15 seconds per store under
  an advisory lock: transfer matching and expiry, reminders, no-reply and auto cancel timers; sends
  the WhatsApp outbox through Koko Done within daily limits and reads its Redis stream
  `koko:whatsapp:events`).
- Packages in `internal/`: `auth` (sign-up by code, login, permissions, approval context), `team`,
  `managerauth` (authenticator approval gate and audit), `catalog`, `customers`, `discounts`,
  `orders` (engine, ledger, rules, confirmation, transfers, bulk), `integrations` (apps, prices,
  carrier billing), `collections`, `returns`, `damaged`, `carts`, `settings`, `whatsapp`, `events`
  (LISTEN/NOTIFY to SSE), `paydevices` (koko Pay keys), `paypage`, `numbers`, `storekeys` (store keys,
  allowed addresses, lookup by link name), `storefront` (config, catalog, carts, checkout, tracking),
  `uploads` (images to R2), `mail`, `config`, `db`, `platform` (money in piasters, httpx, idempotency,
  objectstore, testdb).
- Data rules: every tenant table has `tenant_id` with forced row-level security (`db.WithTenantTx`),
  money in integer piasters, `Idempotency-Key` on every admin write, stock held with row locks,
  every record number from the database (`assign_number` trigger and `op_counters`).
- Contracts: `04_API_CONTRACTS.md`. Tables: `03_DATABASE_SCHEMA.md`. Migrations `0001` to `0032` in
  `services/api/migrations` (embedded, run at start).
- Tests: `go test -p 1 ./...` with a real PostgreSQL (`TEST_DATABASE_URL`; database tests are
  skipped without it), including the 38-order parity test. GitHub Actions (`.github/workflows/ci.yml`)
  run Go build, vet and tests on PostgreSQL 18 and Redis 8, Koko Done build and vet, and the dashboard
  typecheck and build on every pull request.

Koko Done (`services/koko-done`): one process for every store's WhatsApp number, sessions in
PostgreSQL, sending with pacing, polls after the confirmation request (a vote becomes the reply 1, 2
or 3), and events to Redis. Internal API on 127.0.0.1:8090 with a token.

## 5. Store and intro page

- `apps/storefront`: one build for every merchant at `/store/<slug>/` (`src/koko/paths.ts`).
  The browser tab shows the store name on the home page and "<page> | <store name>" elsewhere (product and category by name, `src/koko/page-title.ts`); the customer payment page shows "صفحة الدفع | <store name>".
  `StoreLoader` gets the store's public key from `GET /api/v1/stores/{slug}`, then loads config,
  categories, products and the visitor's server cart before the pages render. Unknown store: "هذا
  المتجر غير موجود"; turned off: "<name> غير متاح حاليًا". Cart and checkout show the server's totals
  and problems, governorates, payment apps, discount code, full transfer or الدفع الجزئي, and place
  the order through the same engine (`channel: store`). The deposit / full choice at checkout follows
  the chosen method's own rule (`payments[].prepay`, 2026-12-02): shown only when the method lets the
  customer choose and the order reaches its minimum; a method set to full or to deposit fixes the plan.
  After a transfer order (CoCo Pay, 2026-12-04) the checkout answer carries `payUrl` and the store
  opens the order's pay page (`/pay/<code>`: amount, numbers, sender number, live state). The order
  page shows the amount and "ادفع الآن" to the same page (`payUrl` only when the order's phone was
  given), then "جاري مراجعة التحويل", "تم تأكيد الدفع" or "لم يصل التحويل" (polling `transferState`). Order page and
  `/track` by order number OR phone (by phone a list of that phone's orders to pick from; no name or
  address; the phone shown masked unless searched by it). A build with `VITE_KOKO_STORE_KEY` opens one
  fixed store (local work).
- The home sections (hero, marquees, partners, gallery) are still fixed BigBoyz design content.
  The 144 bought themes in `themes-bundle/` were dropped by the owner (2026-11-28); the next step is
  koko's own fixed template in Liquid, made from this home, rendered by the themes core.
- `apps/landing-site`: koko's intro site at `cocoorders.com/` (live since 2026-11-28; it replaced the static page `apps/landing`, now deleted). It started as a copy of the owner's Coodexa site (`D:/coodexa/landing-page`) and now holds only koko's content: features in five groups (`featureGroups` in `content.ts`, owner 2026-12-04, marketing copy; it names official WhatsApp and payment gateways the owner will add before launch), an Arabic header logo «كوكو أوردرز» in `ss01` (`Logo.tsx`), three plans priced in ج.م (290, 590, 990 a month) with a 14-day refund guarantee and the payment badges of the EasyKash gateway (`Plans.tsx`, `PaymentBadges.tsx`), sign-up and login on dashboard.cocoorders.com, a contact section (WhatsApp 01035036657, info@cocoorders.com, facebook.com/CocoOrders; all in `LINKS` of `src/content.ts`). The name is written «CoCo Orders» (owner, 2026-12-02) and always shown like the dashboard sidebar logo (`BrandName` / `withBrand`). Header tabs highlight the section in view (`src/nav-tabs.ts`); one wide page width (`page-wrap` in `index.css`); Thmanyah Sans only, 7px corners. The full privacy policy at `/privacy`, Arabic and English, is in `src/privacy-content.ts`, with the Google user data section for the "koko backup" OAuth app; the terms at `/terms` (`src/terms-content.ts`) and the refund policy at `/refund` (`src/refund-content.ts`) share `PolicyLayout`. Deploy: built with base `/store/_intro/` (nginx already serves files under `/store/`), and the built `index.html` is copied to `web/index.html`, `web/privacy.html`, `web/terms.html` and `web/refund.html`; nginx serves them at `/`, `/privacy`, `/terms` and `/refund` (`deploy/server-setup.sh`, applied on the live server 2026-11-30). Run locally with the `landing-site` launch entry (port 3001).
- Fonts (owner, 2026-12-04): Thmanyah Sans everywhere (dashboard, store, intro page, print frame, payment page, koko Pay) from the owner's official files, 400 and 500 only, `ss01` on titles; the `@dawod/thmanyah-font-web` package and every other font removed. The code email names the font only.

## 6. koko Pay (`apps/koko-pay`)

Android app for automatic payment confirmation: signs in with a dashboard account and keeps a
revocable device key (`internal/paydevices`, migration `0015`); an always-on service reads new SMS
from chosen senders and SIMs and chosen apps' notifications, reads amount, transaction number and
optionally the sender's mobile with templates marked on a real receipt, and sends them to
`POST /admin/transfers/incoming`. Intro screens are in Egyptian colloquial (owner's exception).

Trusted receipts (owner, 2026-12-04): a template reads a message only when its whole wording matches
the sample (non-digit words, likeness >= 0.75), so balance enquiries and offers are not read; "هذه
ليست رسالة تحويل" saves a skipped wording. Marking: sender, then its messages, then amount, the
sender's mobile (required when the message has one; InstaPay and bank messages have none) and the
number. Settings > قوالب الرسائل edits (marks again) or deletes. Each SMS template keeps the network
message center of its sample; an SMS through another center is sent as `suspect` and never confirms
an order by itself (migration `0058`, `matchTransfers`); the same receipt from the wallet app's
notification clears it. The phone checks in every 15 minutes (each receipt and the internet coming
back still send at once); the dashboard counts a phone connected for 20 minutes. Templates saved
before this show "قالب قديم" and must be marked again; not yet tried on a real phone.
The build plan is finished and deleted (in git history); left: a trial on a real phone (section 9).
#49 (2026-12-04): transfer wait 1-60 min (default 30); reminder from 1 min, no top limit, a late
reminder resends the same pay link with a new deadline; the app's screens reworked.

## 7. Run, check and deploy

- Local: `bash tools/testdb.sh start` (PostgreSQL on 5433, Redis on 6380), then the launch configs
  `koko-api` (`tools/dev-api.sh`, port 8080) and `admin-dashboard-api` (port 5190, proxies `/api`).
  Sample mode: launch config `admin-dashboard`. Test account in `.tools/dev-account.txt` (not in git).
- Checks: dashboard `npx tsc --noEmit -p tsconfig.app.json` and `npm run build`; store
  `npx tsc --noEmit` and `npm run build`; API `go vet ./...` and
  `TEST_DATABASE_URL="postgres://koko@127.0.0.1:5433/koko_test?sslmode=disable" go test -count=1 -p 1 ./...`.
- Deploy (owner's yes each time): `bash deploy/deploy-api.sh` (API, worker and dashboard from one
  commit), `bash deploy/deploy-storefront.sh` (store and intro page), `bash deploy/deploy-koko-done.sh`.
  Details in `10_SERVER_ACCESS.md`.
- GitHub Actions (repo public since 2026-12-02, minutes free): `ci.yml` on every PR and on demand
  (Actions, CI, Run workflow runs every job); `e2e.yml` (20 Playwright tests, `e2e/`) on every PR;
  `loadtest.yml` on demand (1,000 stores, 1.3M orders, fails on a full scan of a big table, results in
  `docs/PERFORMANCE_LOAD_TEST.md`); merge to `main` runs CI then `deploy.yml`, whose `live-check` job
  runs `tools/live-smoke.sh "$BASE_DOMAIN"` (repo variable `BASE_DOMAIN`). E2E runs clear the
  sign-up limit counter on the test Redis only (`E2E_REDIS_CONTAINER`).

## 8. Known gaps (checked 2026-11-28)

- Linked shipping companies are not connected to the companies' systems (shown as "قريبًا");
  delivery statuses of own couriers and private companies are moved by hand on the order.
- WhatsApp has not been tried with a real linked number yet. Real buttons need the official Cloud API.
- Ad tracking (built 2026-11-28, `internal/ads`, store `koko/tracking.ts`) is not tried with a
  merchant's real platform keys yet; the event log shows each platform's real answer. The home page
  ad and shipping sub-tabs still show figures from the dashboard data. Settings > التتبع never reads
  every order or customer (2026-11-30): orders by source, the month's delivered orders per platform
  and the weekly report come from `GET /admin/ads/sources` (`internal/ads/sources.go`), the audience
  counts from the customers list counters, and an audience's customers are read only on download.
- Custom domains (built 2026-11-28; tried by the owner with a real domain on 2026-11-30: it opens and the old link moves).
  Once the domain works, the dashboard shows it as the store link (Settings > المتجر, campaign links, the Meta domain
  check) through `storeAddress` in `lib/api/domain-api.ts`; the koko link stays the store's id for feeds.
  Old addresses move (2026-11-29): once a domain is active, every `cocoorders.com/store/<slug>/...` page answers a
  permanent 301 to the same page on the domain (`internal/domains/gate.go`, nginx `@store_page`), so a store keeps its
  Google ranking when it moves.
- Store SEO (2026-11-29): robots.txt and sitemap.xml for every store on its own domain and at
  `cocoorders.com/store/<slug>/sitemap.xml`, with a sitemap index at `cocoorders.com/sitemap.xml`
  (`internal/seo`, published categories and products only; cart, checkout and tracking kept out). Each
  product has "الظهور في جوجل" (`ProductSeoStep`: title, description, a preview of the result). Every
  store page sets its description, canonical address, link preview tags and structured data (Product
  with its offer and stock, BreadcrumbList, OnlineStore) in `apps/storefront/src/koko/seo.ts`.
- Profit report (owner, 2026-12-04): the home overview opens with "صافي المكسب" (`ProfitCard`: net green or red, every amount, a Recharts bar of where the money went, warnings for missing costs) and "مكسب كل منتج" (`ProductProfitCard`), "مكسب كل يوم", "مكسب كل حملة إعلانية" and "تكلفة كل جهة شحن" (`ProfitBreakdownCards.tsx`); the Reports tab adds payment plans, governorates, returns and reasons, customers, discount codes and stock now (`InsightsCards.tsx`, `GET /admin/reports/insights`, `internal/reports/insights.go`), from `GET /admin/reports/profit` (`internal/reports/profit.go`). Orders keep the product cost at sale (`order_items.unit_cost_piasters`) and the shipment cost on ship (`orders.shipping_cost_piasters`, `shipping_billing`), migration 0057.
- Home page and reports (2026-11-29, `PLAN_dashboard_cleanup_2026-11-28.md` step 10): every figure is counted on the
  server (`GET /admin/reports/overview`, `internal/reports`, permission `reports.view`) for a period chosen with
  presets or the floating calendar: orders by result, delivery rate, sales of received orders, money
  collected, cash with carriers and still to collect, WhatsApp and automatic confirmations, today's orders
  and shipments, carriers, each day (CSV) and the best sellers. Sub-tabs: overview, التقارير, ad tracking
  (the real event log), shipping (carriers table). The fake figures, the fake WhatsApp send window, the
  fake waybill window and the fixed store name were deleted; buttons open the real screens.
- The merchant's own AI tool (storefront plan S3c, 2026-11-29): koko's MCP server at `/api/v1/mcp`
  (`internal/mcp`, JSON-RPC over HTTP, migration `0037`). Settings > ستايل المتجر > "عدّل متجرك بأداة
  الذكاء الاصطناعي" makes a token (kept hashed, shown once) and shows the address. Tools: theme
  contract, read the design, check a template, save a checked design (no scripts), list products and
  categories (read only), the store link. No tool touches prices, stock, orders, customers or money.
  Not built yet: a draft with a preview and a version history (a save publishes at once).
- Connecting any store (storefront plan S6, 2026-11-29): `koko.js` (`apps/koko-js`, served at
  `/store/koko.js`: visit source, events, cart and checkout in a few calls), the OpenAPI file
  `services/api/openapi.yaml` (every public route, checked by `TestOpenAPICoversStorefrontRoutes`), the
  developer guide `docs/15_DEVELOPER_GUIDE.md` (Arabic and English: keys, five calls, errors, limits,
  webhooks, curl, JavaScript, PHP), and webhooks out (`internal/webhooks`, migration `0036`: order
  created, status changed, payment confirmed, stock changed; signed with HMAC-SHA256, retried by
  koko-worker, https and public addresses only, Settings > ربط المتجر > إشعارات لأنظمتك with the log).
- Financial report (2026-11-29): the home page tab "المبالغ" (`MoneyPanel`, `GET /admin/reports/money`) reads the
  orders' money ledger by the time each amount moved: in by kind and channel, refunds, carrier fees, the
  net, cash remitted, what each carrier holds, is owed or has prepaid now, and every movement as a CSV.
- Notifications center and stock (2026-11-29, migration `0035`): the bell (`NotificationsBell`, `internal/notify`)
  lists new store orders, low stock and finished stock with an unread counter (refreshed every minute,
  mark one or all read, each opens its record). Every stock change is logged in `stock_movements` with
  its reason (order, release, return, edit, initial), order and member (`catalog/stock_log.go`), shown
  on the product page (`StockMovementsStep`). The low-stock limit is Settings > الطلبات والدفع > تنبيه
  المخزون (`orderFlow.lowStockAt`, 3 by default, 0 off).
- Store speed (2026-11-29, goal: open in under 2.5 s on 4G): lists, carts, orders and gallery thumbnails
  load the 480 px image (`koko/images.ts` `thumb`) instead of the 1600 px one, images below the first
  screen load lazily, and the product pages are read side by side after the first. Every uploaded
  image is already WebP in two sizes (made in the browser, checked by `internal/uploads`). Not measured
  on a real phone yet.
- The products table does not show draft or published.
- Themes core (2026-11-28, `internal/themes`): the theme contract (every identifier, served at
  `/api/v1/themes/spec`), Liquid rendered on the server (open-source `osteele/liquid`, with the
  `{% liquid %}` block expanded), the template checker, the store design per store
  (`/admin/theme`) and the rendered home (`/storefront/home`, shown by the store's `ThemedHome`
  with `data-koko-*` actions). All 720 home templates of the 144 bought themes check and render with
  koko data (test). Not built yet: importing a bundle theme into a store (images still on the other
  platform's servers must move to R2 first), the theme picker in Settings > ستايل المتجر, and the
  MCP server for AI tools (S3c). Without a saved theme the store shows its built-in home.
- The `owner_pin_hash` column (migration `0001`) is no longer used since the PIN was removed.
- On very narrow screens the wide tables become crowded (horizontal scrolling is off on purpose).
- Real shipping prices and the real catalog still come from the owner.

## 9. Next steps

The history of finished work (the domain move, the reviews, imports, carriers, store) was moved to
`BACKEND_PROGRESS_LOG.md` on 2026-11-30. Work in progress: `D:/koko/NOW.md`. Paused plans:
`plans/handoffs/` (each starts with what is left).

Done 2026-12-02 and 2026-12-03 (coco2 #3 to #28, live `019c5c1`; the full list with PR numbers is the
lane in `NOW.md` and the Progress log of `plans/handoffs/PLAN_production_quality.md`): the production
quality pass over the API, store, dashboard, intro site and koko Pay; koko Pay tied to each store
(setup on the server, transfers followed, phone health on the dashboard); Thmanyah Sans and the
tatweel rule everywhere; smooth dashboard (no jumps, fades, instant navigation) and the form layout
rule; the personal data settings tab; purpose-clear code emails; a password change signs out
everywhere; security checks in CI; server hardening; backups on Cloudflare R2 with a proved
restore; mail delivery fixed (reverse DNS).

Done 2026-12-04 (coco2 #41 to #45): one font, no tatweel; profit and full store reports (#43);
CI Run workflow and the live check after every deploy (#44); E2E tests that reports equal real orders
to the piaster, 12 orders delivered in parallel keep stock and amounts exact, full store isolation
(orders, customers, returns, reports), wrong input and double submit never a server error (#45). Full
run 2026-12-04 on main: CI, E2E (20/20) and Load test all green.

Done 2026-12-04 (coco2 #46 to #50): docs after the tests (#46); koko Pay trusted receipts (#47:
whole-wording templates, a suspect SMS never confirms by itself); dashboard unit and component tests
T01-T03 (#48); CoCo Pay app fixes, one-hour transfer wait and late reminder (#49); one optional
payment gateway, CoCo Pay, beside cash on delivery (#50).

Done 2026-12-05 (coco2 #51 to #66), Meta Tech Provider and the unified inbox (details and every key:
`docs/17_META_CHANNELS.md`): company name as in the commercial register on the intro site, terms and
privacy (#51, #53, #56); Meta domain tag (#52); data deletion page (#54, #55); Meta business verified;
signed webhook and inbound worker (#57, #58); page «الرسائل» with tabs المحادثات and القنوات, connect,
chats and text replies (#59); inbox lighter on the server (#60); WhatsApp sends with CoCo's permanent
system token, contact names for Messenger and Instagram (#61); secret scripts on Windows PowerShell 5.1
(#63); keys documented (#64); WhatsApp coexistence, a number that stays on the WhatsApp Business app
(#65); docs (#66).

Done 2026-12-05 (coco2 #68 to #72, plan `plans/handoffs/PLAN_meta_platform.md`): tokens sent in
headers, never in URLs, and messages marked وصلت / قُرئت / لم تصل (#68); «الربط المعتمد من Meta» for
ads (then in Settings > tracking, now الإعلانات > ربط المنصات), ad account and pixel from Meta lists, pixel and server key filled by
themselves (#69, server `META_CONFIG_ADS`); spend, impressions and clicks read from Meta every 6 h into
the campaign report, fx rate for non-EGP accounts (#70); automatic answers to Facebook and Instagram
comments, a general rule and a rule per post, no comment display (#71); a person's reply on Messenger
and Instagram up to 7 days with the HUMAN_AGENT tag (#72). Meta app: pages config has 10 permissions,
webhooks Page `feed` and Instagram `comments` on. Owner decisions: CoCo never creates, pauses or edits
ads or budgets (reports, connect, advice only); App Review first (plan Phase 1), the rest after.
Not tested yet with a real number or a real comment. Message templates postponed by the owner.

Done 2026-12-05 (coco2 #74 to #76): customer lists pushed to the Meta ad account as audiences
(received, refusers, carts 30 days; SHA-256 phones; buyers lookalike 1% Egypt), card now in
الإعلانات > الجماهير والكتالوج (#74); store products into a chosen or new Meta catalog through an hourly scheduled feed (#75);
orders of chats opened by click-to-WhatsApp ads sent once to Meta as Purchase on the WhatsApp dataset
(#76). Meta loops at scale (scale/meta-workers): only stores with work due are opened (audiences due
time kept by a trigger, live ad-chat list), 8 stores at a time, an unchanged list is not sent again.

Done 2026-12-06 (coco2 #78 to #81, all deployed): ads left Settings for the side-menu section
«الإعلانات» and order confirmation for its own page «تأكيد الطلبات التلقائي» (#78); order confirmation
by an official Meta number (#79: utility template `coco_order_confirm` with confirm, change and cancel
buttons, the button reply moves the order, one way at a time enforced on the server, a number connected
for confirmations stays out of the inbox, `meta_channels.inbox`, migration 0069; fixed messages;
Meta prices in US dollars); each way on its own page with the header back button, Meta ads connect
only automatically, one save per platform row, menu items light on sub-pages (#80); the official way
hides the send-result wait (#81).

Left for Meta and confirmation (2026-12-06): a real test with a real official number and Meta's
approval of `coco_order_confirm`; templates for the other messages on the official way (shipping,
reminders, cart recovery; today they fail outside Meta's 24 h window) and marketing templates; the
server still accepts a typed Meta pixel sent outside the dashboard; P5 test store, App Review
screencasts and submit (`plans/handoffs/PLAN_meta_platform.md`); `whatsapp.Worker.Deliver` still
walks every store (scale); `TestConnectAdsFillsTrackingAndDisconnectKeepsTyped` fails on the local
machine only (cipher), passes in CI.


Known open from testing (2026-12-04): no E2E for a network drop while saving from a dashboard screen;
koko Pay Flutter changes untested (no Flutter on the work machine); on very big stores under load the
orders tab counters and orders search are still slow (`docs/PERFORMANCE_LOAD_TEST.md`).

Left from the quality pass (plan units): an external uptime check (the owner creates the
account), I01/I02 documents checked against the code, P01/P02 load test and server sizing, a release
signing key for koko Pay.

Left, in this order:

0. The owner's list from 2026-12-01 (details in `NOW.md`; the review and the order page done 2026-12-02): finish the payments, shipping and
   collections review (dashboard pages, carrier adapters and hooks, pay page, koko Pay phones,
   server logs, speed); a complete order details page with every money line and detail; the fake
   orders page once its design is agreed.
1. (Done 2026-12-01: GitHub Actions run again; CI checks every pull request and a merge into main
   deploys by itself, so no deploy by hand.)
2. Owner trials: a real custom domain, ad tracking with a merchant's real keys, printing on real
   printers, confirmation and cart recovery on a linked WhatsApp number, koko Pay on a phone, the
   store on a real 4G phone (goal under 2.5 s), an AI tool connected through MCP, a real Bosta account.
   Not reproduced in code, left for a live check: the shipping deduction gap (F-10) and lists
   needing a reload (F-17, G-7).
3. MCP: a draft with a preview link and a version history (today a save publishes at once).
4. Server calculations plan, phase 4 part 3 onward (paused by the owner).
5. Postponed by the owner: koko's own store themes (up to 5, React or Liquid not decided), the
   WooCommerce and Shopify plugins (S8), order assignment to team members, the other shipping
   companies (waiting for their API documents).

Left from the domain move to `cocoorders.com` (2026-11-30, #132; server details in
`10_SERVER_ACCESS.md` "Domain move"):

1. koko Pay: built on 2026-12-03 for `https://dashboard.cocoorders.com/api/v1` and installed on the
   owner's phone (debug-signed). Other phones need the new build. Keep the Android package id
   `online.kokoorders.koko_pay`.
2. Merchant domain `masrypay.online`: its `www` record at Hostinger is a CNAME to `kokoorders.online`
   and is down; change it to `cocoorders.com` (the bare domain is an A record and works).
3. Zoho Mail: done (checked 2026-12-05: verification TXT and the three Zoho MX records are live, SPF
   includes Zoho).
4. Dropping the old domain for good needs the owner's yes (cannot be undone): delete the
   `kokoorders.online` zone in Cloudflare and stop its registration, then on the server
   `certbot delete` for `kokoorders.online` and `dashboard.kokoorders.online` and remove
   `/etc/opendkim/keys/kokoorders.online`.
5. Done 2026-12-03: reverse DNS of the server is `mail.cocoorders.com` (mail reaches the inbox).
   Optional: add `cocoorders.com` to Google Search Console and submit the store sitemaps;
6. `STORE_HOST`, `PUBLIC_URL`, `PAY_URL` in `koko.env` were set by hand for the minutes before the
   deploy; they equal the `BASE_DOMAIN` defaults and can be removed.
7. The owner also has `cocoorders.co.uk` at LCN, unused.

Real-device trials (a linked WhatsApp number, koko Pay on a phone) are done by the owner as features
land; problems found are reported and fixed then (owner, 2026-11-27).

### Planned work (not started)

- Meta platform: `plans/handoffs/PLAN_meta_platform.md` (Phase 1 App Review: audiences, catalog, WhatsApp order events, test store, screencasts, submit; Phase 2 after).

- Feature ideas proposed to the owner (2026-11-28, not decided): cross-store customer rating (with a
  legal privacy review), real profit report, courier app, automatic voice-call confirmation, customer
  wallet, staff targets, koko marketplace and dropshipping between stores.
- Sign-in protection per account (agreed with the owner 2026-12-01, postponed by the owner): count
  only wrong passwords, per account and internet address together, so only the guesser is locked;
  when wrong tries on one account come from many addresses, ask for an email code with the password
  instead of locking the account; "forgot password" always works and clears any lock. The owner must
  never be locked out of the store.
- Cloudflare in front of the server (the owner plans it, 2026-12-01; not started): nginx must then
  take the visitor's address from Cloudflare (`set_real_ip_from` with Cloudflare's address ranges and
  `real_ip_header CF-Connecting-IP` in `deploy/server-setup.sh`), or every sign-in limit and the
  nginx request limits count all visitors as one and lock everyone out together.
- Proving the number at checkout (agreed 2026-12-01 to add later, design to be discussed): a code
  sent on WhatsApp before a store order is placed, so a fake order cannot use someone else's
  number. Each linked number sends at most 30 messages an hour and the code would take from the
  confirmation messages, so it is meant for new or risky numbers only, not every customer.
- Fake orders page (asked 2026-12-01, design not agreed yet): mark an order as fake, list such
  orders on their own page, count them in the customer's file with a warning.
- Official WhatsApp: decided 2026-12-05, CoCo Orders is a Meta Tech Provider; stores connect their own number from «الرسائل» > «القنوات» (Embedded Signup, coexistence allowed). Built: docs/17. Order confirmation can use an official number since #79 (one way at a time with Koko Done); cart recovery still uses Koko Done.


