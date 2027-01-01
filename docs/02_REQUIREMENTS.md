# 02. What the platform does

Every feature as the code runs it today, part by part. The live state, gaps and the task list are in
`07_CURRENT_STATE.md`; the order lifecycle in detail in `11_ORDER_LIFECYCLE.md`; security in `05_SECURITY.md`.

## 1. Dashboard

### 1.0 Look (owner, 2026-12-13 and 2026-12-14; rules in `CLAUDE.md` sections 2 to 5)

- One font, Thmanyah Sans from the owner's official files (Regular 400 and Medium 500 only, `ss01` on titles), for Arabic, English and digits; no tatweel anywhere (owner, 2026-12-04); digits are always English
  (`ar-EG-u-nu-latn` or `en-US` for every date and number).
- Colors (owner, 2026-12-13: the intro site look): dark by default (page `#0C0C0C`, surfaces
  `#161616`, text `#F2F2F2`, lime `#C6F432` with dark text on it), with a light look in the first
  palette (white, brand green `#0F9D58`) from the header sun/moon button, saved per browser
  (`lib/color-mode.ts`); sign-in and sign-up stay dark, the platform admin panel is always light.
  Pages color only through the `--c-*` variables of `src/theme.css`. Every table is the shared
  `TABLE_CARD` (border on all four sides) with 30 rows to a page (`TABLE_PAGE_SIZE`, the API default too),
  and their columns share the free width equally (`even-cols`), so the spacing is even.
- Every rounded corner is 7px. Text sizes are Tailwind's own.
- Every accordion and in-place panel opens and closes smoothly (`AccordionRow` for table rows,
  `Collapse` for the rest: filters panel, store settings sections, option blocks).
- "تحتاج تدخّلك": an amber tab on returns, abandoned carts, collections and damaged goods, with
  the reason under each row (`AttentionStrip`, reasons in `src/lib/attention.ts`); the sidebar counters
  open it. The API counts the same (`GET /admin/attention`). Orders use the status «يحتاج إجراء» instead.
- «يحتاج إجراء» (owner, 2026-12-17): one shown order status for every problem that waits for the
  merchant: no reply to the WhatsApp confirmation, a message Meta refused or failed (with Meta's
  reason), a call needed (big order or a risky customer, by the store's rule), the customer wrote a
  text, a customer's WhatsApp confirm or cancel that could not be applied, a transfer that did not
  arrive, money owed to the customer, a lost shipment awaiting compensation. Its row is red; in its
  tab each order's status panel opens by itself with the problem and what to do (`ActionNeedNote`,
  links in the words: Meta billing, WhatsApp Manager, «القوالب», «ربط القنوات», settings, and CoCo
  Orders support's WhatsApp). A store that confirms by hand keeps «جديد» with a small tip to turn on
  automatic sending. A customer's «المطلوب قبل الشحن» and advice follow the store's rule for risky
  customers (`useTierTexts` in `lib/customer-tier.ts`, server `tierAction`).
- Payment and delivery status texts in the orders table stay on one line; the order page's edit, print
  label and delete buttons are clearly styled; the order source shows the brand icon alone (Snapchat
  outlined in black).

### 1.1 Shell and pages

- Instant navigation (owner, 2026-12-03): page files are preloaded right after the first page and on sidebar hover (`components/layout/page-files.ts`); the `Suspense` boundary sits in `App.tsx` outside the keyed page and navigation is a transition, so the previous page stays until the next is ready. Reports, ad sources, store domain, store connection, webhooks, campaigns, CoCo Pay devices, team and permissions keep their last answer in memory (`src/lib/last-seen.ts`) and show it at once; a screen whose live areas did not change since reads nothing at all, and one that changed reads once in the background (live cache, owner 2026-12-14; the platform panel the same through `usePlatformRead`; kept across a reload of the tab). Store pages of every caller of the API read the database only after the store changed (`events.StoreVersion`), and the browser asks with its ETag on every view.
- Browser tab (2026-11-28): every page names the tab "CoCo Orders | <page title>" from `PAGE_METADATA`, and the favicon is the intro site's green CoCo Orders icon (`useDocumentTitle`, `src/hooks/use-document-title.ts`); the sign-in and sign-up screens name it تسجيل الدخول / إنشاء حساب.

- Global header (`AppHeader`): title and description on the right, global search and notifications on
  the left. The search opens any record by its number (`src/lib/record-numbers.ts`) and searches the
  orders for other text.
- Notifications (2026-12-08): one source, the server (`internal/notify`). Every event writes one row and streams it live (`notification.created`): the bell, its page and the side menu read again; no floating toast (owner 2026-12-10). One page holds them all (owner, 2026-12-26): the bell opens `/notifications` with the tabs all, orders, amounts, stock, messages, errors and links, subscription (`groups` in `notify.go`), each with its unread count; a press opens the thing itself, the check beside it marks it read alone, «تعليم الكل كمقروء» the whole tab; the bell shakes lightly on a new one. No page has a notifications tab. The side-menu red counter is what waits for the merchant (`GET /admin/attention`) plus the unread notifications whose link opens that page. Events: store order; order confirmed, cancelled, failed (no reply, transfer failed, told once: after the automatic reminder's new time ends too, lost), delivered, refused or returned, paid, when the change was not made by a team member (customer on WhatsApp, carrier, transfer, system); low and finished stock; a customer chat that starts waiting (opens that chat; a tap on a message button does not ring, a question typed after it does); an order notice says why (who cancelled, what it waits for); the platform's answer to a design request; a Meta channel or ad account that needs a new login, a WhatsApp template Meta refused or paused; plan ending in 7 days, tomorrow, ended, not activated (all of them go away once a payment or a platform plan makes the subscription run again, `notify.ClearKindInTx`, owner 2026-12-14); a transfer CoCo Pay read that paid no order (`transfer_unmatched`, 2026-12-14; opens the orders, and goes away by itself once an order takes the transfer); since 2026-12-26 a shipping company that refused the store's keys (`carrier_link`), a company statement that does not match what was expected (`carrier_short`), a CoCo Pay phone silent for 3 hours (`pay_phone`, checked hourly), a problem in the store's domain (`domain`), a linked website that failed 3 tries (`webhook`, once a day) and an abandoned cart that became an order after a message (`cart_recovered`). Since 2026-12-14 each member reads for themself (`notification_reads`): opening the record or the chat reads its notifications by itself, and marking read clears only their own counts, on all their tabs and devices at once (`notifications.changed`); the open tab's title starts with the unread count «(3) CoCo Orders | ...»; lists show 50 with «عرض المزيد»; the worker deletes read ones after 90 days and any after 180. Kinds and icons: `src/lib/notices.ts`. Every action the merchant makes on a screen still confirms itself with `notify` (toast): one at a time, never cards behind each other, and never when the error already shows under its field (owner, 2026-12-26).
- Routing: `src/hooks/use-active-page.ts` (URL to page id), `src/lib/page-metadata.ts`
  (`PAGE_METADATA`, `BUILT_PAGES`), `src/components/layout/PageContent.tsx`. `App.tsx` is only the shell.
- Sidebar: platform name "CoCo Orders" (`platform-brand.tsx`); red counters (owner 2026-12-10): waiting work
  (`usePendingCounts`, `GET /admin/attention`) plus the page's unread notifications (`byPage`); a click opens the waiting tab, or
  `/notifications` when only notifications wait; the footer shows the member's two-part name and a logout button (API mode
  only). Pages the member has no permission for are hidden (`PAGE_PERMISSIONS` in `app-sidebar.tsx`),
  and so are the add, edit, delete and order step buttons they may not use (`lib/permissions.ts`) and the home figures without
  `reports.view`; the API refuses them anyway. Signing out or in reaches every open tab (`coco-session` channel).
- Sign-in and sign-up (`src/components/auth/`, owner 2026-12-08): sign-in by mobile and password; sign-up asks the
  mobile (`isEgyptMobile`) and the email (required: contact, invoices, EasyKash) and sends a 6-digit code by email until Meta approves the
  WhatsApp code template, then on WhatsApp from the platform number (`PLATFORM_WA_CODES=on`) (`SignUpPage`, opened with `?signup=1`). «نسيت كلمة المرور» sends the code to the mobile on
  WhatsApp too; team members sign in by mobile (`TeamMemberPage`; the owner's mobile is not changed there). The code lasts 10 minutes with 5 tries, a new code replaces the old one, and the store, its owner
  and its settings are created only after the right code, then the owner is signed in. Sign-in stays
  for 30 days (`JWT_TTL`) and the dashboard renews it on start and every 6 hours. Every signed-in request, `/auth/me` and the live feed included, ends the sign-in at once when the password was changed after it (also by the owner for a member), the store is suspended or the member stopped (`auth.RequireLiveSignIn`, review 2026-12-08). "Forgot password"
  sends a 6-digit code the same way with the same limits and answers the same whether the email has an account.
- Leaving and entering (2026-12-01): the user's own sign-out (`logOut` in `lib/api/session.ts`) clears
  the session cookie and opens the dashboard fresh on its home page, so the next sign-in, of the same
  account or another, starts at home with nothing of the previous account in memory. A new store
  opens fresh on its home page too. Every sign-in opens home (owner, 2026-12-01), never the page that
  was open before, also after a session that only expired. The confirmation ("تم تسجيل
  الخروج", "تم إنشاء متجرك") survives the reload and shows once. Field errors on the sign-in, sign-up
  and reset screens show again on every failed try (`reshowFieldErrors`, `scrollToFirstError`).
- Sign-in limits (`auth/handler.go` Login, `auth/login_guard.go`): 20 tries a minute per internet
  address (nginx sends the real address, `httpx.RealIP`), right and wrong tries alike, and 10 wrong
  passwords in 15 minutes lock that address on that account only (`429 login_locked`), so the owner
  still signs in from any other device; a right password or a password reset from that address
  clears the count. While Redis is down the per-address count goes on in the server's memory.
  People on one connection (a home, an office, a mobile carrier's shared address) share the 20.
- The last dashboard sign-in of each account is recorded (`users.signed_in_at`, migration 0100) and
  shown in the platform panel's store details; one dashboard device per account: a newer sign-in
  ends the older one.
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
| Payments | `/payments` | `/payments/<app-id>` (settings) |
| Shipping | `/shipping` | `/shipping/<app-id>` (settings) |
| Abandoned carts | `/abandoned-carts` | - |
| Guided setup | `/setup`, `/setup/<step>` | - |
| Suspect orders | `/suspect-orders`, `/suspect-orders/attempts`, `/suspect-orders/settings` | - |
| Returns (refusal, return, exchange) | `/returns` | floating window, no route |
| Damaged goods | `/damaged` | `/damaged/new`, `/damaged/<id>/edit` |
| Collections (cash on delivery) | `/collections` | - |
| Store design | `/design/ai`, `/design/request` | landing pages: `/landing/new`, `/landing/<id>/edit` |
| Order confirmation | `/confirmation`, `/confirmation/settings`, `/confirmation/templates` | - |
| Messages | `/messages`, `/messages/auto-reply` | - |
| Channels | `/channels` | - |
| Notifications | `/notifications` (`?tab=orders`, `money`, `stock`, `messages`, `errors`, `billing`) | - |
| Ads | `/ads/<tab>` | - |
| Team (إدارة الفريق, owner only) | `/team` | `/team/new`, `/team/<id>/edit` |
| Settings | `/settings/<tab>` | - |

### 1.2 Orders (`src/components/orders/`; the engine is on the server, `services/api/internal/orders`; `src/lib/order-flow/` only shows and checks)

The full lifecycle agreed with the owner is `11_ORDER_LIFECYCLE.md`; the rules are in `CLAUDE.md`
("Orders", "Order flow").

- List (`OrdersManagementPage`): four filters (period, applied on the order date; payment status;
  payment method, listing only the installed and enabled payment apps; customer status: high
  delivery, new, risky, duplicate orders, blocked numbers), all applied by the server: the page reads
  only its page from `GET /admin/orders` (`orderListQuery`, `use-orders-page.ts`, 2026-11-29), with
  the server's tab counters and flags, and reads it again on a live event; the dashboard never loads every
  order: `ordersStore` is a cache, each screen asks the server for what it shows (one order through
  `RecordGate`, searches through `use-order-search.ts`, small sets through `use-orders-matching.ts`,
  the sidebar counter from `/admin/attention`; «الإعلانات» (`/ads/*`) reads its figures from `/admin/ads/*`
  since 2026-11-30). Customers and abandoned carts are read the same way (2026-11-29): their pages from the server (`useServerPage` in `hooks/use-server-page.ts`, shared with orders), customer lookups by phone (`useCustomerOfPhone`), the carts summary and insights from `/admin/carts/stats`, and the sidebar counters from `/admin/attention`; status tabs, table with number, source, customer,
  delivery rate, products, total, payment status, delivery status, carrier, actions. Accordions:
  customer, delivery rate, products, payment, delivery status (next steps), carrier
  (`OrderCarrierPanel`; an order that left without a tracking number takes it there, 2026-12-30). Floating bar: bulk status (`BulkStatusDialog`, simple steps only, each order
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
  owes from an earlier case (`previousDue`), and the start status. CoCo Pay's connection is shown
  in the transfer step. Every amount of a new order is the server's (2026-11-30): the page sends only the choices to
  `POST /admin/orders/quote` (`hooks/use-server-quote.ts`, a moment after each change) and shows the answer;
  saving prices the order again in the same transaction (`internal/pricing`, shared with the store
  checkout), from catalog prices, the installed apps, the code, the deposit rule and the carried
  cases. Editing reprices only new or changed lines from the catalog; stock moves only on the server.
  Excel import keeps the piece and shipping prices typed in the file (`itemPricesManual`,
  `shippingManual`); the server computes the rest.
- Statuses: stored `DeliveryStatusId` (new, confirmed, processing, shipped, delivered, cancelled
  before shipping, refused, partial return, full return, exchanged, lost); the shown status
  (`orderStatusView`) splits confirmed and cancelled into manual and automatic, shows قيد التأكيد
  for a new order waiting for the customer's answer, and «يحتاج إجراء» (server) for any problem.
  Payment status is computed from the ledger (`src/lib/payment-status.ts`).
- Steps (`rules.ts`), each in its floating window: confirm, send the WhatsApp confirmation, start
  preparing, hand to a carrier, delivered (full or a lower amount), cancel before shipping, refusal /
  return / exchange (return window), lost shipment (`LostForm`: who bears it, resend or refund; the carrier's amount is refused unless it is below the goods plus shipping, and a negative shipping cost is refused),
  reopen, confirm a transfer by hand, remind the transfer, switch to cash on delivery, register a
  deposit (تسجيل عربون: a deposit or the whole amount by transfer on a cash-on-delivery order before
  shipping), refund (the full amount owed), carrier compensation.
- Protected actions (refund, reopen, delete, and the deletes of other records): the owner acts
  directly; a team member needs a 6-digit code from a manager's authenticator app (one approval
  window, `ApprovalPrompt` and `usePinGate` in `PinGate.tsx`). With no app linked only the owner may
  act. The old owner PIN is gone (2026-11-26).
- Confirmation (`confirmation.ts`): trusted customers (the tier above) are confirmed at once; otherwise the WhatsApp
  request is sent as a Meta template with the buttons تأكيد / إلغاء (when the official number is connected
  and auto send is on); a button or the reply 1 / 3 confirms or cancels. Up to 2 reminders before the
  reply deadline (optional deadline line and discount code, quiet hours). A prepaid order gets one
  message with the payment and is confirmed when it is paid. The merchant may rewrite any message in their own words
  (values inserted by a click, same buttons); it goes once Meta approves it and the merchant chose it. Then the customer gets confirmed, payment
  received, cancelled, shipped and delivered messages (each can be turned off). Orders at or above the
  call amount still need a call; optional auto cancel. A message that fails puts the order in
  «يحتاج إجراء» with the reason.
- Wallet transfers (`internal/orders/transfers.go` on the API): the
  customer's transaction number or own mobile is matched with CoCo Pay's receipts on the exact
  amount; after the waiting time (each method's own, 30 minutes by default) the payment fails, with
  actions (remind, switch to cash on delivery, confirm by hand, cancel). An automatic reminder can go
  out once after the method's N minutes. The customer gives the number they transferred from, used in
  matching (reference + amount, else sender + amount, else the order's phone + amount). Every order
  waiting for a transfer gets a payment link (`/pay/<code>`).

### 1.2c Guided setup (owner, 2026-12-25)

- `/setup` (`components/setup/`, steps and rules in `lib/setup.ts`; owner only): every setting step by step, from the most
  to the least needed: store, products, shipping and prices, payment, WhatsApp confirmation, customers and suspect orders,
  channels and ads, abandoned carts, design, team and protection. Each step says why it is needed and shows the same
  blocks as the setting's own page, so nothing is kept twice.
- Done: store (a phone or WhatsApp), products (one published), shipping (an enabled company with a price in a
  governorate) and payment (a method the checkout offers) are read from the store itself; the others when the owner goes
  past them. Orders need products, shipping and payment.
- It opens instead of the home page when the dashboard opens (right after sign-up too) while something is left; a button
  on it turns that off and on. A small floating icon at the bottom left of every other page shows how many steps are left and opens the first one, until none is; the table's bulk bar takes its place while rows are chosen.
  Settings has a link to it always. An edit not saved keeps the step open.

### 1.3 Catalog, customers and discounts

- Products import (owner, 2026-12-25): "استيراد المنتجات" has two ways only, both reviewed product by product
  (any one can be left out) before saving; a product whose name is already in the store is skipped, so running it again
  adds only what is missing. The saving can be stopped half way.
  - Our Excel file (`product-template.ts`): downloaded, filled, uploaded. Its columns are the fields of the add-product
    page, with a sheet explaining each and one of examples; the lines pass the same checks as that page
    (`validateProduct`, `buildProduct`). No column matching: another file is refused. One line per variant.
  - The previous store's link (`internal/storeimport`): Shopify, WooCommerce, Easy Orders, Wuilt, YouCan, Zid, Salla, Odoo,
    and any store that publishes its products for search engines. Brings names, prices, variants, pictures (copied to the
    store), description, category and search texts, and saves each old address as an old link. Asked once only when the
    website does not say it: the value of its currency in pounds, and the stock. A website that refuses programs is never
    worked around: the Excel file is offered. Salla does not publish a product's options, so they are not moved. Never silent: pages that did not answer, a product with over 100 options, and a store longer than one reading (5000 new products a time, 10,000 by link) are said to the merchant; a code the store already has gets a number after it.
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
  now needs the same permission as its module (`pageAllowed`); new and edit need the module's editing one.
- Blocking: a customer is blocked and unblocked with a reason from their page or the order's page (`BlockCustomerButton`;
  an automatic block shows no button). The order's product search finds by name, variant, product code or SKU and shows
  stock and price; adding the same variant again raises its quantity.
- Money safety: a remittance line is remitted once only, takes only collected money of one company, never more than was
  collected, in Cairo time; every payment and shipping setting is checked on the server (`integrations/validate.go`). A
  company account that holds money or a debt cannot change its payment mode, be deleted or be turned off until it is
  settled, nor a shipping method with orders being prepared or shipped.
- «حساب الطلب» (`OrderPricingPanel`): every order keeps how its total was made (`orders.pricing`): products, code and
  transfer discounts, shipping or free shipping, cash on delivery fee, method fee, carried amount, total, then what is paid
  ahead and what is left at the door. The carried amount is owed again when the order is cancelled, refused, lost or
  deleted, except when the store keeps a full payment (`orders/carried.go`); a cancelled order gives its discount code's
  use back. An edit keeps the agreed discounts and fees, but a percent code is counted again on the new products (owner, 2026-12-25). Making a shipment at a company holds a lock from the check to
  the save, so two taps never make two billed shipments.
- The trip back of a refusal, return or exchange is priced by the company that carried the order, else the governorate's
  method, and charged to that company (`returns/money.go` `suggestShipping`). A shipment with no price for its address
  says so in the order's log.
- Categories: shown or hidden (a hidden one hides its products from the store too), store link, products count, image. Renaming moves products to the new
  name; deleting moves them to "بدون تصنيف".
- Stock rules on the server (`catalog/stock_tx.go`,
  `orders/engine_delivery.go`, `orders/edit.go`, `orders/external.go`, `damaged/damaged.go`): stock is
  kept per variant and changes only inside the order's own save, with the variant row locked so two
  orders never take the same last piece. A store checkout refuses a quantity above the stock at that
  moment but holds nothing; a new order holds nothing either. Confirming holds the pieces (a merchant
  may confirm knowingly without stock, then nothing is held); starting to process holds them if they
  were not held and refuses when stock is short. Cancelling or deleting an order that holds pieces
  gives them back; editing the products of a holding order gives the old pieces back and holds the new
  ones. Pieces come back from a refusal or a return only when inspected as good; damaged ones go to the
  damaged goods page, and a piece damaged in the warehouse leaves the stock. A lost shipment returns
  nothing. An order that ended (delivered, refused, returned, lost) holds no pieces, so deleting it gives none
  back. An exchange holds the replacement pieces. A product is deleted outright (its old orders keep
  the name). Every change goes to the stock log.
- "Low stock" in the products list and the bell is the store's own limit (`orderFlow.lowStockAt`, 3 by
  default); the store's own badge for customers keeps a fixed 5 (`catalog.LowStockLimit`).
- Known gaps in stock: an order line whose product is not in the catalog any more (or never was,
  for example a typed or imported name) passes the stock check and holds nothing, without a warning.
  Two customers may both order the last piece from the store; the second one is stopped only at
  confirmation.
- The tier is kept on the customer's row (`customers.tier`), refreshed by triggers and by the worker once a day
  (`customers.RefreshTiers`), so lists and filters stay fast; the page rates in full only the rows it shows.
- Platform rating (owner, 2026-12-09): beside the store's own tier, every customer and order shows how the number did on the whole platform (`platform_rating`, migration 0089): counts and a tier only, never other stores' names or orders. Only shipped outcomes count (delivered, returned and exchanged count as received; refused at the door), newest 20 shipped orders of the last 12 months; orders cancelled before shipping are only a 30-day count. Tiers: risky (3+ refusals at 2+ stores under 50%, or refusals at 2+ stores in 30 days, or blocked by 3+ stores in 90 days; one store alone never makes a number risky), new (nothing shipped), watch (under 70% or a refusal in 30 days), trusted (5+ received from 2+ stores, 85%+, no refusal in 90 days), good. Each store chooses what a platform-risky number means for it (`orderFlow.platformRisky`: warn, the default; critical, call and a deposit; block); its own block always wins. A refused order can be marked the courier's mistake (`POST /admin/orders/{id}/refusal-disputed`), which takes it out of the platform rating. All customer rules sit in Customers > إعدادات العملاء (`/customers?view=settings`). The privacy policy says the shared figures are aggregate. A WhatsApp check to the customer after a refusal is not built (optional per store, off by default; needs a Meta template).
- Customer tiers (owner, 2026-11-29): one SQL function, `customer_rating` (migration 0034, changed in 0054, 0089 and 0129), rates every
  customer live from the orders (the newest `rateWindowOrders` 10 finished orders of the last
  `rateWindowMonths` 12 months; a returned order counts as received and only raises the return rate)
  and decides the tier: new (عميل جديد, no percent), trusted (موثوق: 3+ received and the trust rate,
  auto-confirmed under the call amount, 1000 EGP by default), good (جيد, WhatsApp), risky (خطر,
  WhatsApp and a call), critical (خطر جدًا: 2+ refusals and under 50%, or 2 refusals in 30 days; one refusal alone is only risky, owner 2026-12-25; call and a deposit,
  processing refused until one is recorded), blocked (محظور: by hand or 3 refusals by default). The
  customers list, its tabs (new tabs خطر جدًا and جدد), the record, the order engine (the tier is logged
  when confirmation starts and kept in `orders.customer_tier`), the store checkout, the orders blocked
  flag and cart recovery all read it; the dashboard only draws it (`lib/customer-tier.ts`, `TierBadge`:
  "استلم 8 من 10 • 80%"). The numbers are on the customers page, tab «الإعدادات» (`CustomerSettings`).
- Customers: tier tabs, contact
  links (call, WhatsApp), address accordion, orders count, purchases and last order computed from the
  orders. Every saved order saves or updates its customer. Mobile numbers: `isEgyptMobile`, unique.
  Blocking (2026-11-28, migration `0030`): the customer page blocks a number with a reason; numbers
  with at least `autoBlockRefusals` refusals are blocked automatically (SQL `customer_rating`, same
  rule in `isCustomerBlocked`); the store refuses their checkout; the customers list has a
  "محظورون" tab; the create-order page warns about a blocked number or an order from the same number
  in the last day (`PhoneWarnings`) but lets the merchant save.
- Discount codes: percent or fixed, minimum products value, maximum uses, period, on/off; applied
  on the create-order page and in the store cart (checked by the server).
- Messages «الرسائل» (`/messages`, details `docs/15`): tab «المحادثات» (permission inbox.reply) holds every chat of the store's WhatsApp, Messenger and Instagram channels, newest first, unread counts; a press opens the chat in its own window (the whole screen on a phone; owner 2026-12-26) like WhatsApp: messages by day, pictures, videos, voice messages with a player and PDF files shown, a box that grows, a picture or video (MP4) with words, a recorded voice (5 minutes), and a product's details as a ready text (name, price, what is in stock, short description, link) to edit and send; replies go inside Meta's window (WhatsApp 24 hours; Messenger and Instagram 7 days by a person), sent / delivered / read marks; «إنشاء طلب» opens a new order filled with the chat's number, name and source. Tab «الرد التلقائي» (owner): the comment auto-answer. The channels are connected in «ربط القنوات»; with none connected the owner sees a notice with a button there. A customer known only by a WhatsApp username shows by that name and is answered the same way. WhatsApp gets a voice as a voice note; on Messenger and Instagram the words follow a picture as their own message. A file Meta no longer gives, or an old chat's file synced from the app, says it cannot be shown.

### 1.4 Payments, shipping and team

- Payments and shipping are cards on one page each (`PaymentAppsPage.tsx`) over `integrationsStore`: a switch turns a
  method on or off at once, and its page holds its settings. Cash on delivery has no switch: it is on in every store
  from sign-up and the API refuses turning it off (owner, 2027-01-01). Payment apps: cash on delivery, Vodafone Cash, InstaPay (and the other wallets in
  `order-catalog.ts`).
- Every payment rule lives on its payment method, not in Settings (owner, 2026-12-02). Each transfer method sets on its own
  page (`PrepaySettingsFields`): what the customer pays ahead (the whole amount, a deposit, or the customer's choice), how
  the deposit is worked out (shipping price, fixed amount or percent), the first-shown choice, a minimum order for the
  deposit, the transfer waiting time (1 to 60 minutes, 30 by default), the automatic reminder (after 5 minutes by
  default), a prepaid discount, an extra fee and a maximum order value; `PrepaySummaryCard` explains what the customer
  sees. Cash on delivery sets only its fee and a maximum order value. The store enforces the method's mode
  (`orders.PrepaySettings`); an order made in the dashboard may choose freely, and «تسجيل عربون» registers a deposit on a
  cash-on-delivery order before shipping.
- Shipping: «إضافة شركة شحن» (`AddShippingDialog`) adds any number of private shipping companies (`co_<id>`; each with its
  name, phone, delivery days, prices, policies, billing and account), and a company with an API is linked by its keys
  (`internal/carriers`: Bosta, Aramex, Mylerz, Turbo, ShipBlu; never tried with a real account yet). One method per
  governorate: the one enabled method that ships there with a price (`lib/shipping-coverage.ts`,
  `internal/integrations/coverage.go`); an overlap is refused under the governorate's row. The store, new orders, imports
  and return suggestions use that method. Store couriers are hidden (owner, 2026-12-10).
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
- Shipping settings: delivery days, policies (free shipping from, who pays a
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
- Payments (`/payments`, owner 2026-12-26): the methods, each a card with its switch and its own settings page: الدفع عند
  الاستلام, and فودافون كاش and انستا باي once CoCo Pay is installed and a phone is linked (`showsMethods`; a method already
  on stays reachable to turn off). A transfer method's page `/payments/<id>` (`TransferChannelCard`) holds its numbers,
  prepaying, transfer time and amounts; it cannot be turned on without a number and a phone that finished its setup
  (`phoneReady`, dashboard only). Method cards have one height and one bottom row (owner 2026-12-10), shipping companies too, with delete.
- CoCo Pay is a feature, not a method (owner 2026-12-26, `lib/coco-pay.ts`, `CocoPayStart.tsx`): its card sits under the
  methods with only its next step (تركيب, ربط الهاتف, then its phones). Its page `/payments/coco_pay` before linking is
  about linking a phone only; after it: the start steps marked from the store itself (`startSteps`: phone linked, app set
  up, number, on, a trial transfer), the phones (`CocoPayDevicesCard`: DV- numbers, last contact, stop), a late transfer (one
  choice for both methods) and «إزالة CoCo Pay» (clears both methods, keeps past transfers, refused while an order waits for
  one). An amber note shows while a method is on and no phone was seen for 60 min, a permission is closed or reading stopped
  (`phoneWarnings`). The server keeps each method as its own app; installing leaves both off.
- Waits (owner 2026-12-26): every setting that waits is a number and a unit, دقيقة / ساعة / يوم (`WaitInput`, words from
  `lib/wait-words.ts`); the no-reply alert, the automatic cancel and the confirm reminder may end a wait of days at a chosen
  hour («بعد يوم، الساعة 4 PM»; `orders/waits.go`: that hour on that calendar day, the next day when under 6 hours are left).
- Team (`src/components/team/`): members with EM- numbers, ready roles, one switch per permission,
  stop or restart, new password, and the team's performance in a period.

### 1.4b Suspect orders (owner 2026-12-25, `internal/orders/review.go`)
- A second store order from the same mobile with the same products within 24 hours is saved with its number and held: shown status «قيد المراجعة», no confirmation message, out of the orders lists, counters, reports, webhooks and ads events. The customer sees the normal thank-you page.
- Never held: a trusted or good number (store or platform), an order paid in advance, an order made in the dashboard. A failure in the check lets the order through.
- Page «الطلبات المشكوك فيها»: the reason, the first order, and the decisions «الاثنان مطلوبان / طلب سليم» (confirmation starts), «طلب وهمي» (cancelled, counted nowhere, code use given back, optional block), «إلغاء المكرر»; one or many. Untouched, it goes on by itself after `orderFlow.reviewHours` (default 2, 1 to 72).
- The same products in another quantity are held too, and the reason says so.
- More than 20 checkout tries in an hour from one address and one browser, or 100 from one address: held until the merchant decides (never goes on by itself). Refused as past the limit only when it cannot be held: the review is off, or the order waits for a transfer.
- Held for two weak signs together, never for one (`orders/signals.go`): ordered within 5 seconds of opening the cart; a random name or address; 5 mobiles from one address and browser in an hour; the same written address with 3 other mobiles in a day; the same mobile ordering other products within 24 hours. The merchant sees the reason, never the visitor's address or browser.
- Tab «محاولات لم تكتمل» (`/suspect-orders/attempts`): checkouts refused because the number is blocked or the address passed 300 tries an hour, with the products and amount, a WhatsApp button and the customer's file (to lift the block).
- A wave (`orders/flood.go`): 30 or more store orders in 10 minutes from numbers that never received one, 8 times the store's usual or more, and alike (half share a device, a third share a written address, or a third ordered within 15 seconds, not counted on a merchant's own site): held until the merchant decides, one bell an hour for the whole wave. A campaign's varied buyers never count as one. The monitor emails the platform owner when 3 stores have a wave in one hour.
- The picture check (our own, no outside service; `internal/captcha`, `apps/storefront/src/components/check/`): a doubted order, and only that, first asks the buyer to slide a piece into its place. Passing lifts the weak signs; a wave or a script's many tries stay held, with a note that the buyer passed. Three failed pictures, closing it, no answer for 2 minutes, a buyer who cannot see it (keyboard: «إكمال الطلب بدون الصورة») or a page without it (`coco.js`, the store's own server): the order is saved and held, never refused.
- Settings (owner only): `reviewOn`, `reviewDuplicates`, `reviewFlood`, `reviewHours`.

### 1.4c Home, store design and landing pages

- Home (`/`, `reports.view`, `components/dashboard/`), five tabs: overview, reports (summary, profit and loss, sales, orders,
  shipping, returns, customers, marketing, stock), money (by kind and channel, balances with shipping companies), ads and
  shipping. It shows the period's orders and how they ended, sales, money received and still held, profit and
  loss with every cost counted once (`reports/profit.go`: goods, shipping, returns, fees, damaged, ads, and what makes the
  net less certain), and the insights (ways of paying, governorates, return reasons, buyers, codes, stock). All read from
  `/admin/reports/*`.
- Store design (`StoreDesignPage`): `/design/ai` links an AI tool, lists the designs it made (publish, go back) and the
  landing pages; `/design/request` asks the platform's team for a design like a store the merchant likes.
- Landing pages (`LandingPagesPage`, `internal/themes`): one product, its own address `/<name>` in the store, its order
  form and design; draft or published; preview, publish, edit, delete.

### 1.5 Returns, damaged goods, collections, abandoned carts

- Lists read page by page from the server (2026-11-30, plan phase 4): returns, collections and
  damaged goods join orders and customers. The server filters, searches (a whole mobile or order number goes through the indexes, anything else through the stored search text), counts every tab, sums the
  tiles and sends each row's `attentionReason`; the dashboard no longer loads these lists at sign-in,
  exports page through the server, and the sidebar's waiting-work counts come only from `GET /admin/attention`.
  The return window reads the cases of its order (`?orderId=`); a damaged piece opened from a link
  is read through `RecordGate`. Indexes: migration 0048. Products, categories and discount codes are
  still loaded whole at sign-in (`sideData` in `lib/api/sync.ts`); paging them waits (`07_CURRENT_STATE.md`).
- Returns: registered and edited only in `ReturnWizardModal` (order, what happened, pieces, shipping
  and money, review). Pieces return to stock or damaged goods only on arrival (`InspectReturnDialog`).
  Money settled from the returns page (`CaseMoneyDialog`: refund, collect, carry to the next order,
  waive). A case whose pieces have not arrived and whose money is not settled can be deleted: the order, the
  customer's record and the carrier's account go back to what they were; a changed shipping cost moves the
  carrier's account by the difference. A new exchange creates a linked replacement order. Return window days in Settings. The
  window's money (shipping cost and the customer's part from the method, what the customer paid
  from the order's ledger, balance, money status, exchange difference) is the server's answer to
  `POST /admin/returns/quote` (`useServerQuote`, 2026-11-30, plan phase 2); every case answer carries `balance` (the customer's balance, computed by the server); reloading the cases keeps what the merchant already typed in the window; the merchant can type a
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
  code; by default only the first, 30 minutes, is on, 2026-12-10), quiet hours, weekly limit per phone,
  skip customers with a low delivery rate, minimum cart value in pounds (`minCartValue`, 0 = every cart:
  each message is a paid Meta marketing message), low-stock line. The messages card notes that a
  customer from a click-to-WhatsApp ad gets every message free for up to 7 days.
  The message link reopens the same cart and checkout form (`?cart=<token>`). The store saves the
  name and phone as soon as the phone is valid, the step, and the visit's ad source.

### 1.6 Settings (`src/components/settings/`, data in `src/lib/settings-store.ts`)

Tabs, each at `/settings/<tab>`, saved through `PUT /admin/settings` (owner only):
- Store (`StoreSettings`), as steps: link and own domain (`CustomDomainPanel`, see below), on/off, name and line, logo (also the browser tab's icon), contact (phone, WhatsApp, email, address: shown at the end of every store page), social accounts (written with or without https://), moving announcement line, old links.
- Settings as steps (owner 2026-12-25): each page has its own last tab «الإعدادات» with only its settings, built from `SettingsSteps` / `SettingsStep` (`components/common/SettingsSteps.tsx`): one step open at a time, `?step=<id>` opens one; the closed head says the saved value or that an edit is not saved; inside, the question, an example, what it affects, and its own save. A setting that affects two things sits with the one it affects most. Pages: products (stock alert, `lowStockAt`), returns (`returnWindowDays`, a warning only), customers (good, trusted, refusals and block, orders counted, platform rating), suspect orders (review, duplicates, waves), confirmation, abandoned carts (sending, messages, who gets them, quiet hours `waMessages.quiet` default 23 to 9 for confirm reminders and cart messages, free messages), shipping (policy text; per company: couriers or details, how it is paid, who pays, prices), payments (cash on delivery: fee, limit; CoCo Pay), ads. «الرد التلقائي» in the messages page is the comment reply. No fake settings: `tools/settings-check.mjs` fails CI when nothing on the server reads a key.
- Store style (owner 2026-12-07): first a gift card (`StyleGiftCard`, «مجانًا مع أي باقة», both ways), then the AI tools card (connect any AI tool to edit the store's theme,
  `internal/mcp` + `internal/themes`; per tool: edit and publish, or drafts the merchant publishes) and «تصميم متجرك» (`StoreDesignOffer`): a subscribed store sends a
  link, 1-5 uploaded screenshots and notes (`POST /admin/design-requests`, `billing/design.go`,
  migration 0072); one open request at a time; status and the team's reply show to the store. Not
  subscribed: refused with a «اشترك الآن» link. The AI tool is subscription-only too: `POST /admin/ai-tools` and `/mcp` answer 403 `not_subscribed` (`mcp/tokens.go`). The panel page «طلبات التصميم» sets status and reply.
  The 144 bought themes (`themes-bundle/`) were deleted (owner 2026-12-07).
- AI as the store's engineer (owner 2026-12-10, `mcp/engineer_tools.go`): a complete starter theme to rewrite (`themes.Starter`), exact find-and-replace edits of a theme or page (`edit_design`, `edit_page`), and `render_page` (the cleaned HTML customers get) so the AI checks its work before the merchant sees it. The contract lists the HTML allow-list, the search box block (`data-coco-search`), the store's policies, email, address and social links, and `formStyle`: the order form, cart, checkout and order tracking read `--coco-*` CSS variables (defaults in `apps/storefront/src/index.css`), take button words from `data-buy-label` / `data-add-label`, and expose `data-coco-part=form-*` parts, so a theme makes them match its design. Every save answers with `advice` (`themes/advice.go`, 2026-12-26): what a customer would find wrong in the rendered pages (dead links and anchors, pictures without address or alt, tags the cleaner drops, lists without page links, the order form's unset or unreadable colors, widths wider than a phone); it never blocks publishing.
- Theme data (owner 2026-12-10): `offers` (discount codes the merchant shows: switch «الظهور في المتجر» on the code page), `related` products on the product page (from its whole category), the lists (category, products and search: their own products, 24 a page, with `pagination` links and order by newest or price, 2026-12-26), the cart's piece count (`data-coco-cart-count`), and the newsletter: the theme block `data-coco-newsletter` signs visitors up (email, optional phone); the merchant lists, exports and deletes them under العملاء > النشرة البريدية (`internal/newsletter`).
- Subscription payments (owner 2026-12-07, `billing/window.go`): a Fawry or Aman code waits 3 hours (`CashWindow`, EasyKash makes it with the same expiry), a card, wallet or Apple Pay payment 10 minutes (`InstantWindow`, only for the confirmation to arrive). The page waits on the newest payment still open in its window and opened after the last paid one, with a countdown; it reads every 15 s (DB only) and the API asks EasyKash at most once a minute (`checked_at`). After its window a payment shows as expired (panel: abandoned), but paying it still counts. «سجل المدفوعات» (`GET /admin/subscription/payments`).
  At most 5 new payments per store per hour (`MaxPaysPerHour`, 429 `too_many_payments`); every open code stays payable in its window; each paid payment adds its plan's months plus gift months.
- Platform admin emails (`internal/adminnotify`, to `PLATFORM_ADMIN_EMAILS`): every new store,
  every newly paid subscription, every new design request.
- Platform WhatsApp messages to the store owner (owner 2026-12-08, `internal/platformwa`, docs/15 "Platform WhatsApp number"):
  «تم الاشتراك» after each paid payment (button to the subscription page, where «سجل المدفوعات» prints the invoice:
  subscription details with the platform name, logo and site, `lib/print/subscription-invoice.ts`), and from `coco-worker` once an hour: a pay
  reminder by email (Meta counts it as marketing) a day after sign-up for a store that never paid, «الاشتراك قرب يخلص» 7 days and 1 day before the end,
  «الاشتراك خلص» at the end; each sent once per subscription end (`billing/notices.go`, `subscription_notices`).
- Subscription lock (owner 2026-12-11): the free week ends at the start of day 7 (Cairo). A bar on every dashboard page counts the days left in the free week and the last 7 days of a paid period, with a pay button. Unpaid at the end: one full light page replaces the whole dashboard (`StoreClosedPage`, owner 2026-12-14), «انتهت التجربة المجانية» or «انتهى الاشتراك», with the plans and payment ways on it (the owner; a member is told to reach the owner), the platform's WhatsApp and sign-out, the store shows «المتجر متوقف مؤقتًا», automatic messages, timers, carts, ads and webhooks wait; data is kept. 3 days later the store is closed (gone from the web); 30 days after closing (90 if it ever paid) it is deleted, with email warnings before each. A payment reopens everything at once. Stopping a store from the platform panel (owner 2026-12-14, replacing the 2026-12-11 rule): «إيقاف» sets it `suspended` and leaves the subscription alone; its team sees the same page as «المتجر موقوف من إدارة المنصة» with the WhatsApp and sign-out, never a word about the trial (the sign-in page shows it too), the shop stops, no subscription message goes out and it is never deleted. «تفعيل» brings it back as it was; a period that ended meanwhile counts from that day. «تفعيل اشتراك» adds a plan's months, «حظر» closes for good.
- Platform subscription (`SubscriptionSettings`, owner 2026-12-07): paid through
  EasyKash (fees on CoCo). Two cards: status, then the phone and one tile per way (card, wallet,
  Apple Pay, Fawry, Aman); a tile opens EasyKash on that way alone. API `internal/billing`:
  `GET /admin/subscription`, `POST /admin/subscription/pay` (owner), signed callback
  `POST /webhooks/easykash` adds the plan's months to `tenants.paid_until` (migration 0070). Plans (owner 2026-12-10, `billing/plans.go`): every feature in each; 3 months 3,900, 6 + 1 gift 7,500, 9 + 3 gift 10,000 ج.م; the page shows per month, total and saving against the 3-month plan; 6 and 9 lock the price: a store renews a plan at the price it last paid for it while that is lower. A new store starts with 7 free days (`paid_until` at sign-up), all features open; the ending notices cover it. A missed
  callback is caught on `GET /admin/subscription`: the 5 newest unpaid payments of 3 days are asked
  of EasyKash (`cash-api/inquire`) and a PAID one counts once. Unpaid: the subscription lock above.
  Phone in its own card, filled from the store phone; a way tapped with no phone says so under
  the field. A payment opened and not confirmed shows its own card with the window above. Prices: each plan set in the platform admin panel, else the defaults (9 months: `SUBSCRIPTION_PRICE_EGP`).
- Platform admin panel (owner 2026-12-07; always the dashboard's light look, `class="light"` in `platform.html`, owner 2026-12-14): own bundle (`apps/admin-dashboard/platform.html`,
  `src/platform-admin/`, `vite.platform.config.ts` -> `dist-platform`, deployed to
  `/var/www/coco/platform`), served at a secret path from `/etc/nginx/snippets/coco-platform.conf`
  (server only). API `internal/platformadmin` at `/api/v1/platform/*`: admins listed in
  `PLATFORM_ADMIN_EMAILS`, password set by an emailed code (table `platform_admins`, migration
  0071), own HttpOnly cookie on `/api/v1/platform` and own token key. Pages: overview, stores
  (search, tabs; the row's «إجراءات» opens under it: stop/restart, activate a plan, a free trial of days or minutes (never over a running plan), block/unblock, delete the store with all its data here (Meta's side untouched), owner 2026-12-14; every table of the panel (stores, payments, design requests; shared pieces `platform-admin/cells.tsx`) opens its details under the row, and a closed row is one line from 1280px with the store's first two words and no dots, owner 2026-12-14; a store's details
  `tenants.period_kind` says what every store's period is (free trial, paid, hand activation), running or ended, on the panel and to the merchant (a store given a trial after a plan sees the free trial); panel `StoreDetailsPanel`: the owner's phone, a short id copied on click, dates with the time under them, team, devices, payments with refunds, action log),
  subscription payments (paid, activated by hand (never counted as paid), awaited, not completed; «تفعيل يدوي» or «تفعيل تلقائي»), settings (the three plan prices in
  `platform_settings`), design requests. API list: `docs/04` section 8. A stopped store (`tenants.status`
  suspended): its team cannot sign in or use the API, its shop is already hidden.
- Custom domain (2026-11-28, `internal/domains`, migration `0032`): the owner writes the domain
  (and whether www opens too); the screen shows the DNS record to add (CNAME to `stores.cocoorders.com` for
  a sub domain, A to the server's addresses for a bare domain) and the live status (waiting for DNS,
  issuing, working, not yet). coco-worker checks the DNS every few minutes, gets a free Let's Encrypt
  certificate by itself (HTTP check answered by any API server from `acme_challenges`), keeps it in
  the database with its key sealed by APP_SECRET, writes it to `/var/lib/coco/certs/<host>.crt|key`
  on every server and renews it 30 days before it ends. nginx's default server reads the certificate
  by the host name (no reload) and serves the same store build at the root of the domain; the store
  finds itself with `GET /api/v1/stores/by-host/{host}`, and the domain is allowed to call the store
  API. Blocked customers are blocked on all their numbers (main and extra).
- Moving a store in (owner, 2026-12-13): its search ranking and sales are kept.
  - Old links (`internal/oldlinks`, Settings > المتجر > الروابط القديمة): the address of each page in the previous website and
    the page it opens now, one by one or from a file. Opening one answers 301 with the ad tags kept. A page of the store
    always wins over an old link, a target that no longer exists answers 404, and a link can never leave the store.
    Works on the same domain only: addresses on another domain must be redirected by that website.
  - Products import by link (section 1.3) saves each product's old address by itself. A product saved without a picture
    or its link is listed at the end.
  - Certificate before the switch: a domain that answers another website gets TXT records; once they are in place the certificate is made
    and the status is `ready` («جاهز للنقل»). The store opens the moment the domain's record changes.
  - The platform address and www move (301) to the store's own domain while its record points here.
- Store connection (`store-connection/`): public key, secret keys, allowed addresses.
- Ads (side-menu section «الإعلانات» since 2026-12-06, `components/ads/AdsPage.tsx`, cards in
  `settings/tracking/`, on the API since 2026-11-28). Pages in the order a merchant works: الأحداث والتتبع, الجماهير والكتالوج, روابط الحملات,
  أداء الإعلانات, الإعدادات; the platforms are connected in «ربط القنوات» (owner 2026-12-10, `/ads/platforms` lands there): Meta only by the
  automatic connect inside its row (`MetaAutoConnect`, no typed pixel); TikTok, Snapchat and Google by
  pixel id and server key (kept on the server, shown only as saved, test code, server sending on/off,
  test event button), each row with its own save; «الإعدادات» `/ads/settings` as steps: sending from the server, when the purchase counts
  (ordered, confirmed, delivered), signals of real orders (confirmed, prepaid, delivered) and each store event on/off; the real event log with health and retry,
  performance per platform and campaign on delivered orders (cost per delivered order, return on
  spend) with spend per month and campaign, campaign links with short links and click counts, and
  the product feed link (`/api/v1/feeds/<slug>.xml`). Every store or theme on the storefront API
  loads the pixels and sends the events with `coco/tracking.ts`.
- Order confirmation (side-menu page «تأكيد الطلبات التلقائي» under المبيعات since 2026-12-06,
  `components/confirmation/ConfirmationPage.tsx`, cards in `settings/confirmation/`), official way only
  (owner 2026-12-08: CoCo Done parked), three top tabs (`PageTabs`, owner 2026-12-10):
  «الربط» `/confirmation` (`/confirmation/official` and `/quick` open it too): an official number
  chosen from those connected in «ربط القنوات» (or a `ConnectFirst` notice when none), whether sending works, Meta prices in US dollars (`lib/meta-prices.ts`),
  «فصل وتغيير الطريقة». «الإعدادات» `/confirmation/settings` as steps: messages on/off and auto send, no
  reply (reply time, auto cancel), calls (big orders, risky customers), the confirm reminder. «القوالب»
  `/confirmation/templates` (`WATemplatesCards.tsx`, owner 2026-12-10): first «ملخص القوالب» (`TemplatesSummary.tsx`, owner 2026-12-14: totals approved / waiting / refused or paused, a table per type) and «قوالب تحتاج انتباهك» (each unapproved one with Meta's reason and what to do); then four cards, قوالب تأكيد الطلب,
  الدفع المقدم, حالة الطلب, السلات المتروكة, each with one line on Meta's review of its messages; every
  message a same-size tile: review and reason on top, «يُرسل للعميل الآن» (base, custom or nothing yet),
  the text as a WhatsApp bubble with its buttons (no bold stars), then outside it the green send
  button when it did not reach Meta, then the price per message (EGP and USD). The dashboard no longer offers a custom template (owner 2026-12-10; the API routes stay).
  «حالة الطلب» holds the on/off of the optional messages and their save; «السلات المتروكة» holds free
  text inside 24 hours and its save. Template notices open this tab. Settings and templates ask to connect first.
- Settings are the owner's: hidden from team members in the menu, and the page says so if opened.
- Manager approval (`manager-auth/`): link an authenticator app with a QR code, linked managers,
  audit log.

### 1.7 Shared building blocks

| Area | Files |
| --- | --- |
| Stores (`createCollection`, filled from the API by `src/lib/api/sync.ts` in API mode) | `src/lib/*-store.ts` |
| API client | `src/lib/api/` (`client.ts`: token, `Idempotency-Key`, approval retry, Arabic errors; one file per area; `live.ts` + `live-stream.ts`: one live stream per browser (Web Locks leader, BroadcastChannel to the other tabs), closed after a minute with no tab in view, pages follow areas with `useLiveTick` (`src/lib/live-areas.ts`); `live.ts` reads `/api/v1/events`) |
| Order steps and checks | `src/lib/order-flow/` (`steps` sends each step to the server; `rules`, `ledger`, `stock`, `confirmation`, `payment-options`, `messages`, `derive` show and check) |
| Helpers | `money.ts`, `phone.ts`, `images.ts`, `names.ts`, `notify.ts`, `record-numbers.ts`, `order-catalog.ts` |
| Data tables | `src/components/data-table/` |
| On a phone (2026-12-25) | Under 768px every table is cards (`DataTable` and `.data-table` in `src/index.css`), the side menu closes once a page is chosen, the search opens from a button, filters start closed, bulk actions show their names and scroll sideways (`useActiveInSight` keeps the open tab in sight). Checked by `e2e/tests/screens.spec.ts` |
| Page pieces | `src/components/common/` (`ModulePage`, `form`, `ApprovalPrompt`, `PinGate`, `StatusPill`, `CopyField`, `GovernorateSelect`) |
| Save buttons (owner, 2026-12-04) | `FormActions`/`SectionActions` in `src/components/common/form.tsx`: the save sits inside the container it saves, as its last child at the left end, never floating; a settings container saves only its own fields (`useSectionSaves`). The floating bulk bar (`ui/floating-bar.ts`) is 7px like every corner (owner, 2026-12-14) |
| Tables (2026-11-29) | `TABLE_CARD` and `TABLE_PAGE_SIZE` in `src/components/data-table/table-card.ts`: a border on every side, at most 30 rows per page, as tall as its rows. `EmptyTableRow` (`data-table/empty-table-row.tsx`): "مطابقة للبحث أو الفلاتر" only with a filter applied, otherwise "مضافة بعد". No empty-then-full jump: the first orders page is read at sign-in and every orders query opens on its last answer (`cachedOrdersPage` in `lib/api/orders-api.ts`); the approvals log keeps its last page too. Floating bars use `rounded-bar` (7px) |
| Details tables (2026-11-29) | `DetailsTable` in `src/components/data-table/details-table.tsx`: outer border, light green header row, a line between every column and row. `AccordionFields` is one `DetailsTable`; product, variant, return and cart items, money movements, carrier account movements, remittance fees and the order page customer use it |
| Floating windows, calendar, switch, spinner | `src/components/ui/` (`modal-overlay`, `floating-range-calendar`, `switch`, `dots-spinner`, `toaster`) |
| Design tokens (colors, radius, motion, font `--app-font` = Thmanyah Sans) | `src/index.css` |
| Settings: البيانات الشخصية (2026-12-03) | Tab `profile` in `components/settings/ProfileSettings.tsx`, shows name, email, role, account number, store name and link, account creation date (`GET /auth/profile`, `internal/auth/profile.go`); only the email (with the current password) and the password (current password, or a code emailed through نسيت كلمة المرور) change there (`AccountChangeCards.tsx`, `POST /auth/email/change` and `/auth/password/change` in `internal/auth/account_change.go`). A team member opening `/settings/profile` sees it too; the other tabs stay for the owner. |

## 2. Backend (`services/api`)

- One Go module, two programs: `coco-api` (HTTP) and `coco-worker` (every 15 seconds per store under
  an advisory lock: transfer matching and expiry, reminders, no-reply and auto cancel timers; sends
  the WhatsApp outbox through the store's official number; with `COCO_DONE=on` also through CoCo Done
  within daily limits, reading its Redis stream `coco:whatsapp:events`).
- Packages in `internal/`: `auth` (sign-up by code, login, permissions, approval context), `team`,
  `managerauth` (authenticator approval gate and audit), `catalog`, `customers`, `discounts`,
  `orders` (engine, ledger, rules, confirmation, transfers, bulk), `integrations` (apps, prices,
  carrier billing), `collections`, `returns`, `damaged`, `carts`, `settings`, `whatsapp`, `events`
  (Redis stream per store to SSE, catch-up by Last-Event-ID), `paydevices` (CoCo Pay keys), `paypage`, `numbers`, `storekeys` (store keys,
  allowed addresses, lookup by link name), `storefront` (config, catalog, carts, checkout, tracking),
  `uploads` (images to R2), `mail`, `config`, `db`, `ads`, `carriers`, `domains`, `mcp`, `metachannels`, `msglinks`, `newsletter`, `notify`, `oldlinks`, `platformadmin`, `platformwa`, `pricing`, `reports`, `seo`, `storeimport`, `themes`, `webhooks`, `adminnotify`, `attention`, `importtemplates`, `platform` (money in piasters, httpx, idempotency,
  objectstore, testdb).
- Data rules: every tenant table has `tenant_id` with forced row-level security (`db.WithTenantTx`),
  money in integer piasters, `Idempotency-Key` on every admin write, stock held with row locks,
  every record number from the database (`assign_number` trigger and `op_counters`).
- Contracts: `04_API_CONTRACTS.md`. Tables: `03_DATABASE_SCHEMA.md`. Migrations in
  `services/api/migrations` (embedded, run at start).
- Tests: `06_TESTING_AND_QUALITY.md`.

CoCo Done (`services/coco-done`, parked since 2026-12-08: service stopped, API and worker skip it
unless `COCO_DONE=on`): one process for every store's WhatsApp number, sessions in
PostgreSQL, sending with pacing, polls after the confirmation request (a vote becomes the reply 1, 2
or 3), and events to Redis. Internal API on 127.0.0.1:8090 with a token.

## 3. Store and intro page

- `apps/storefront`: one build for every merchant at `<slug>.cocoorders.com` or its own domain (`src/coco/paths.ts`).
  The browser tab shows the store name on the home page and "<page> | <store name>" elsewhere (product and category by name, `src/coco/page-title.ts`); the customer payment page shows "صفحة الدفع | <store name>".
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
  `/track` by order number, with the phone to open the pay step (no name or address; the phone shown
  masked unless typed). A phone alone lists nothing (F-P2, 2026-12-08). One visitor address may put 30
  different phones on carts an hour, so a script cannot fill carts with other people's numbers (F-P1). A build with `VITE_COCO_STORE_KEY` opens one
  fixed store (local work).
- Cart and order steps (2026-12-25, `components/cart/`): three steps, المنتجات / التوصيل / الدفع, in one `/cart` page (a product landing page starts at التوصيل). The browser's back button goes to the step before (`coco/step-history.ts`); the address stays in the tab (`sessionStorage`) until the order is placed; a failed step puts the cursor on its first wrong field; the same amounts box (`OrderSummary`) in every step; the discount code opens from «إضافة كود خصم»; the button says «تأكيد الطلب», or «تأكيد الطلب والمتابعة إلى الدفع» when an amount is paid ahead. Shared pieces: `checkout-ui.tsx`.
- Without a saved theme the store shows its built-in home; a full AI theme (`FullThemePage`, rendered by the server) or a landing page replaces it. The 144 bought themes were deleted (owner, 2026-12-07); there is no theme bundle or picker.
- `apps/landing-site`: CoCo Orders' intro site at `cocoorders.com/` (live since 2026-11-28; it replaced the static page `apps/landing`, now deleted). It started as a copy of the owner's Coodexa site (`D:/coodexa/landing-page`) and now holds only CoCo Orders' content: marketing copy in Egyptian colloquial with an English version (owner 2026-12-13: `src/i18n.tsx` `LangProvider`/`useLang`, every text `{ ar, en }`, choice kept in the browser, floating switch bottom left `LangSwitch.tsx`, policy pages show the chosen language only), a hero with the strongest features and an iPhone showing an order's WhatsApp chat (`Hero.tsx`, `HeroMockup.tsx`; the iPhone on computers only), a cost calculator under it (`Calculator.tsx`: orders a month and services against the yearly plan, published prices of 2026-12-13 kept in that file with the year shown, no competitor named, says so when CoCo Orders costs more), the same calculator as a floating window after 8 seconds on the plans or when the mouse leaves the page, once a visit until it is used, never scrolled inside (`CalculatorPopup.tsx`), the journey of an order in four steps (`Steps.tsx`), six groups of six features (`featureGroups` in `content.ts`), the header logo «كوكو أوردرز» in `ss01`, «CoCo Orders» in English (`Logo.tsx`), a dark green glass look (overrides at the end of `index.css`, floating header, no scroll bounce), section titles stretched with `kashida.ts`, smooth wheel scrolling and header links (`smooth-scroll.ts`, Lenis, the only scroller); fast by design: only fixed panels blur, the page background is its own fixed layer, policy pages load as separate files; on phones groups of cards are rows swiped sideways (`.phone-row`), so the page stays short, three plans (3 months 3,900, 6 + 1 gift 7,500, 9 + 3 gift 10,000 ج.م) and the payment badges of the EasyKash gateway (`Plans.tsx`, `PaymentBadges.tsx`), sign-up and login on dashboard.cocoorders.com, a contact section (WhatsApp 01035036657, info@cocoorders.com, facebook.com/CocoOrders; all in `LINKS` of `src/content.ts`). The name is written «CoCo Orders» (owner, 2026-12-02) and always shown like the dashboard sidebar logo (`BrandName` / `withBrand`). Header tabs highlight the section in view (`src/nav-tabs.ts`); one wide page width (`page-wrap` in `index.css`); Thmanyah Sans only. The full privacy policy at `/privacy`, Arabic and English, is in `src/privacy-content.ts`; the picture of a shared link is `public/share.png`; the terms at `/terms` (`src/terms-content.ts`) and the refund policy at `/refund` (`src/refund-content.ts`) share `PolicyLayout`. Deploy: built with base `/store/_intro/` (nginx already serves files under `/store/`), and the built `index.html` is copied to `web/index.html`, `web/privacy.html`, `web/terms.html` and `web/refund.html`; nginx serves them at `/`, `/privacy`, `/terms` and `/refund` (`deploy/server-setup.sh`, applied on the live server 2026-11-30). Run locally with the `landing-site` launch entry (port 3001).
- Fonts (owner, 2026-12-04): Thmanyah Sans everywhere (dashboard, store, intro page, print frame, payment page, CoCo Pay) from the owner's official files, 400 and 500 only, `ss01` on titles; the `@dawod/thmanyah-font-web` package and every other font removed. The code email names the font only.

## 4. CoCo Pay (`apps/coco-pay`)

Android app for automatic payment confirmation: signs in with a dashboard account and keeps a
revocable device key (`internal/paydevices`, migration `0015`); an always-on service reads new SMS
from chosen senders and SIMs and chosen apps' notifications, reads amount, transaction number and
optionally the sender's mobile with templates marked on a real receipt, and sends them to
`POST /admin/transfers/incoming`. Any mobile wallet's receipt (Vodafone Cash, Etisalat Cash, Orange Money) may pay a
wallet order; InstaPay matches InstaPay by number (2026-12-15). Intro screens are in Egyptian colloquial (owner's exception).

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
A late reminder sends the same pay link with a new deadline.

Nothing is lost (2026-12-26): a message leaves the phone's queue only after it is saved in the app; each pass also reads the chosen senders' SMS that arrived while the phone had stopped the app (never older than the sign-in; without its message center it is `suspect`); the service starts again after a restart or an app update.

Screens (2026-12-26): the header's search finds a transfer by amount, numbers or mobile; the bell sums up today's confirmations and what waits for the merchant. Notification access is asked for only once a notification app is chosen (a store on SMS alone is ready without it). The receiving SIM may be tied to an InstaPay address, not only a wallet number. The permissions page explains Android's restricted settings and the phone maker's auto-start. A restored setup chooses its notification apps again.

## 5. Qualities the platform keeps

| What | How |
| --- | --- |
| **Stack** | Go (single module producing `coco-api` and `coco-worker`), PostgreSQL 18, Redis 8 |
| **Stateless Design** | No in-memory session/order state in API processes; horizontal scaling by adding nodes |
| **Financial Precision** | Integer piasters (`BIGINT`) in DB; immutable ledger; transactional updates |
| **Inventory Safety** | Transactional stock hold and release in PostgreSQL with row locks (a Redis reservation for flash sales is a later option) |
| **Background Work** | `coco-worker` for WhatsApp (outbox and Redis stream), transfer matching and expiry, confirmation timers |
| **One source** | Every amount, status and allowed step comes from the server; the dashboard only shows it |
| **Observability & Backups** | Structured JSON logs, `/healthz`, off-server backups with tested restore, and alerts on the server and from outside |
