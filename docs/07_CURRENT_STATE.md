# 07. Current state

State refreshed against the code: 2026-12-20 (header and open work); 2026-12-15: the full review (#213) and its decisions (#214) are
live as main `9ddb00e2` with migrations to `0121`, checked on the server and by the live smoke; the
hourly backup is installed (the first upload to R2 fails once with 501 and succeeds on rclone's retry, as before).
Live 2026-12-17 (#217, main `552052f5`, migration `0122`, live smoke fail=0): orders' one status «يحتاج إجراء»
for every problem, Meta's late "failed" webhook reaching the order (`whatsapp_outbox.wamid`), call rules.
2026-12-20: Cloudflare in front of the site, pictures at `images.cocoorders.com` (`10_SERVER_ACCESS.md` "Cloudflare in front"); store subdomains have been live (wildcard record and certificate). #219, migration `0123`: settings clean-up (unused settings deleted, one quiet hours, each setting on its own page); #216 parks the merchants' own WhatsApp wording (dashboard only, server kept).
2026-12-21: server review (`01_ARCHITECTURE.md` "No downtime", `10_SERVER_ACCESS.md` "Server review"): a deploy cuts no running request, messages leave at once, certificates reload by themselves, lighter hourly backup. Live the same day (#225, #227, main `e0909553`, migration `0124`, live smoke fail=0): customers' pages follow the store live, jobs open only the stores that have work; numbers in the same "Server review". Waits for the owner: unused files on the server, the store's intro screen (500 ms at the first open, 450 ms a page change), a second server.
Rules for working and for the UI are in `CLAUDE.md`. What each part does: `02_REQUIREMENTS.md`.
Work in progress and the next step: `D:/koko/NOW.md` (the baton between accounts, outside git). The
whole project in one page: `PROJECT_MAP.md`. There are no project skills since 2026-11-30.
Server details and deploy commands: `10_SERVER_ACCESS.md`. History: git log.

## 1. What is live now

Domain (owner, 2026-11-30): CoCo Orders is on `cocoorders.com` only (registered at LCN, DNS on Cloudflare,
proxy on since 2026-12-20 except `stores`, `mail`, MX and TXT). `kokoorders.online` is dropped with no redirects. The API reads `BASE_DOMAIN`
(default `cocoorders.com`) and builds the store host, dashboard address, pay links and sender from it;
migration `0046` moved the saved store links.

| Address | What it serves | Built from |
| --- | --- | --- |
| `https://dashboard.cocoorders.com` | Merchant dashboard, on the API (`VITE_API_URL=/api/v1`) | `apps/admin-dashboard` |
| `https://cocoorders.com/` | Intro site (and `/privacy`, `/terms`, `/refund`, `/data-deletion`, `/ai`) | `apps/landing-site` (built page; files under `/store/_intro/`) |
| `https://<slug>.cocoorders.com/` or the store domain | The platform store, one build for every merchant | `apps/storefront` |
| `https://cocoorders.com/pay/<code>` | Customer payment page for wallet transfers | `services/api/internal/paypage` |
| `/api/v1/*` on both hosts | Go API (`coco-api` and `coco-api-b`), plus `/api/v1/events` (live stream) and `/healthz` | `services/api` |

Also running on the server: `coco-worker` and `coco-worker-b` (two copies, one runs each job; timers, WhatsApp outbox, transfer matching, Meta inbox and replies), `coco-done`
(WhatsApp sessions; parked 2026-12-08: stopped and disabled, `COCO_DONE` unset), PostgreSQL 18 (migrations to `0128`), Redis 8, Postfix with DKIM
for the platform emails (sign-up and reset codes go by email until Meta approves the platform code template and `PLATFORM_WA_CODES=on` is set; checked on the server 2026-12-08, docs/15 "Platform WhatsApp number"). Product images are stored in Cloudflare R2; uploads no record saved are deleted after 48 hours. The CoCo Pay Android app
(`apps/coco-pay`) talks to the same API; since 2026-12-03 it saves its setup on the server (a reinstalled or second phone of the store starts from it), follows each sent transfer until it is matched, and reports its health every 15 minutes (and on every receipt), shown per phone on the dashboard (أجهزة CoCo Pay).

Operations (2026-11-27): merging into `main` deploys automatically after CI passes (CoCo Done stays
manual); the database is backed up every hour and copied encrypted to Cloudflare R2 (since 2026-12-03), a restore
from that copy is tested every Friday, and a 5-minute monitor emails the owner on any failure. Details in
`10_SERVER_ACCESS.md`. Since 2026-12-02 the repo is `sameh-abdelsalam/coco2` (public, Actions free): CI runs on every pull request and a merge into `main` deploys by itself, then a live check runs.


Look (owner, 2026-12-13): the dashboard is in the intro site look, dark with lime, 7px corners in every app (back from 15px, 2026-12-14; the step-by-step sign-up), with a light mode in the first green and white palette from the header sun/moon button (saved per browser); times are 12 hours with AM/PM, a date with its time on two lines, dates in digits only (10/12/2026, 2026-12-14); every record number that opens its record is a small button; the intro site is lime on black with the phone card deck, a splash screen and the redesigned menu.

Logo (owner, 2026-12-07): one text logo «كوكو أوردرز» everywhere: dashboard `BrandLogo` (sidebar, sign-in, sign-up, platform admin), intro site `Logo.tsx`, code and admin emails, pay page, CoCo Pay app header. Names in English texts stay `CoCo Orders` / `CoCo Pay`.

The parts of the system and their stack: `PROJECT_MAP.md`. What each part does: `02_REQUIREMENTS.md`.

## 2. Run, check and deploy

- Local: `bash tools/testdb.sh start` (PostgreSQL on 5433, Redis on 6380), then the launch configs
  in `.claude/launch.json`: `coco-api` (`tools/dev-api.sh`, port 8080), `admin-dashboard-api`
  (proxies `/api`), `storefront`, `landing-site`, `admin-dashboard-live` (local dashboard against
  the live API through `API_TARGET`). There is no sample mode. Test account in
  `.tools/dev-account.txt` (not in git). Tests themselves run on GitHub (owner, 2026-12-09).
- Checks: dashboard `npx tsc --noEmit -p tsconfig.app.json` and `npm run build`; store
  `npx tsc --noEmit` and `npm run build`; API `go vet ./...` and
  `TEST_DATABASE_URL="postgres://coco@127.0.0.1:5433/coco_test?sslmode=disable" go test -count=1 -p 1 ./...`.
- Deploy: merging into `main` deploys (`deploy.yml` after CI; CoCo Done stays manual). The hand
  scripts (`deploy/deploy-api.sh`, `deploy/deploy-storefront.sh`, `deploy/deploy-coco-done.sh`)
  are for server work with the owner's yes. Details in `10_SERVER_ACCESS.md`, rollback scope in
  `12_TROUBLESHOOTING.md`.
- GitHub Actions (repo public since 2026-12-02, minutes free): `ci.yml` on every PR and on demand
  (Actions, CI, Run workflow runs every job); `e2e.yml` (Playwright, `e2e/tests/`, 26 tests) on every PR;
  `loadtest.yml` on demand (1,000 stores, 1.3M orders, fails on a full scan of a big table, results in
  load test; 2026-12-20: seeded stores are paid, before that every request got 402 since the subscription
  lock; the report insights fell from over 60 s to 1.2 s on 200,000 orders; the overview reads the period's orders once for days and sales, under load p95 30 s to 10 s and no timeouts); `attack.yml` weekly and on
  demand (break-in tries and a ZAP scan, `06_TESTING_AND_QUALITY.md`; first run: 34 tries passed, ZAP 0
  failures); `no-downtime.yml` when the server settings, the programs or the live events change; `uptime.yml` looks at the live
  site from outside every 15 minutes; merge to `main` runs CI then `deploy.yml`, whose `live-check` job
  runs `tools/live-smoke.sh "$BASE_DOMAIN"` (repo variable `BASE_DOMAIN`). E2E runs clear the
  sign-up limit counter on the test Redis only (`E2E_REDIS_CONTAINER`).

## 3. Known gaps

- Launch review (2026-12-25, PRs #234 to #240 and the docs one): steady screens, speed (`docs/17`), cache rules (`docs/01`), security (permission table in `docs/05`, script lock), missed live events sent again, an alert for an error that keeps coming back, `oxlint` in CI, every page tested on three screen sizes and for accessibility. Left on purpose: a flood of reports on stores of 200,000 orders waits its turn (a daily totals table is the answer, owner first); a store reads its whole product list when it opens; one server, so a dead machine means a restore (`docs/12` section 5).
- Production review (2026-12-09, `docs/17_PRODUCTION_REVIEW.md`): load test of 1000 stores and 1,995,000 orders on the server (0 crashes), 17,412 hostile requests on 259 routes (0 crashes). Fixed: Liquid `include` read server files (critical), unbounded Liquid loops and strings, backups/monitor/restore test broken by the rename, webhook test button 500, overview money scanned every store. Open: dashboard p50 2.4 s at 200 at once on stores of 400,000 orders (heavy reports; next: daily totals table).
- Full review 2 (2026-12-08, closed; PRs #96-#101): readiness. Tested: full Go suite on PostgreSQL (49 packages), dashboard 66 tests, e2e, load test of 1000 stores (store phase 732 requests/s, checkout p95 1.4 s, no timeouts, no full scan of a big table), live smoke after every deploy. Fixed in it: checkout froze the API at 16 checkouts at once (pricing took a second connection inside the transaction), order numbers scanned the whole store, cart phones per address, tracking by phone alone, backups every 6 hours, two APIs behind nginx, notifications from one source. Not tested here: real Meta, carriers and EasyKash (fake or sandbox only), CoCo Pay on a real phone. Left by choice: the window shell repeated in 17 dashboard files (approved UI). open: the first backup copy to R2 fails once (rclone 1.60, the retry succeeds), the overview report 0.7 s on a store of 300,000 orders under load (the daily tier refresh, 16 s for such a store, runs once a day in the worker).

- Linked shipping companies are built (`internal/carriers`: Bosta, ShipBlu, Mylerz, Aramex, Turbo adapters, pushes and a poller, COD receivables); a company the store has not connected, and own couriers, are moved by hand on the order.
- Ad tracking (built 2026-11-28, `internal/ads`, store `coco/tracking.ts`) is not tried with a
  merchant's real platform keys yet; the event log shows each platform's real answer. The home page
  ad and shipping sub-tabs still show figures from the dashboard data. «الإعلانات» (`/ads/*`) never reads
  every order or customer (2026-11-30): orders by source, the month's delivered orders per platform
  and the weekly report come from `GET /admin/ads/sources` (`internal/ads/sources.go`), the audience
  counts from the customers list counters, and an audience's customers are read only on download.
- Custom domains (built 2026-11-28; tried by the owner with a real domain on 2026-11-30: it opens and the old link moves).
  Once the domain works, the dashboard shows it as the store link (Settings > المتجر, campaign links, the Meta domain
  check) through `storeAddress` in `lib/api/domain-api.ts`; the CoCo Orders link stays the store's id for feeds.
  One address per store (owner, 2026-12-09): `<slug>.cocoorders.com`, or the own domain once active; the old
  `cocoorders.com/store/<slug>` address is gone (no redirect: no users yet). Landing pages at `<store>/<slug>`.
- Moving a store in (2026-12-13, `docs/02`): old links, pictures and the certificate before the switch are tested on GitHub only;
  not tried yet with a real domain and Let's Encrypt. A list of visited old addresses that have no page is postponed until merchants move.
- Store SEO (2026-11-29): robots.txt and sitemap.xml for every store on its own host (subdomain or domain),
  with a sitemap index at `cocoorders.com/sitemap.xml` (its first entry `?site` lists the intro site pages)
  (`internal/seo`, published categories and products only; cart, checkout and tracking kept out). Each
  product has "الظهور في جوجل" (`ProductSeoStep`: title, description, a preview of the result). Every
  store page sets its description, canonical address, link preview tags and structured data (Product
  with its offer and stock, BreadcrumbList, OnlineStore) in `apps/storefront/src/coco/seo.ts`.
- Profit report (owner, 2026-12-04): the home overview opens with "صافي المكسب" (`ProfitCard`: net green or red, every amount in a table, warnings for missing costs) and "مكسب كل منتج" (`ProductProfitCard`), "مكسب كل يوم", "مكسب كل حملة إعلانية" and "تكلفة كل جهة شحن" (`ProfitBreakdownCards.tsx`); the Reports tab adds payment plans, governorates, returns and reasons, customers, discount codes and stock now (`InsightsCards.tsx`, `GET /admin/reports/insights`, `internal/reports/insights.go`), from `GET /admin/reports/profit` (`internal/reports/profit.go`). Orders keep the product cost at sale (`order_items.unit_cost_piasters`) and the shipment cost on ship (`orders.shipping_cost_piasters`, `shipping_billing`), migration 0057. Reports are cards and tables only, no charts; the Reports tab is a hub of nine tabs (الملخص، المكسب والخسارة، المبيعات، الطلبات، الشحن، المرتجعات، العملاء، التسويق، المخزون) beside the period picker; the summary compares each figure with the previous period of the same length (`ChangeTag`, `previousRange` in `report-day.ts`); the home overview keeps only `ProfitCard` (owner, 2026-12-14).
- Home page and reports (2026-11-29, `PLAN_dashboard_cleanup_2026-11-28.md` step 10): every figure is counted on the
  server (`GET /admin/reports/overview`, `internal/reports`, permission `reports.view`) for a period chosen with
  presets or the floating calendar: orders by result, delivery rate, sales of received orders less returned pieces (2026-12-14), money
  collected, cash with carriers and still to collect, WhatsApp and automatic confirmations, today's orders
  and shipments, carriers, each day (CSV) and the best sellers. Sub-tabs: overview, التقارير, ad tracking
  (the real event log), shipping (carriers table). The fake figures, the fake WhatsApp send window, the
  fake waybill window and the fixed store name were deleted; buttons open the real screens.
- The merchant's own AI tool (storefront plan S3c, 2026-11-29): CoCo Orders' MCP server at `/api/v1/mcp`
  (`internal/mcp`, JSON-RPC over HTTP, migration `0037`). «تصميم المتجر» (`/design`) > "عدّل متجرك بأداة
  الذكاء الاصطناعي" makes a token (kept hashed, shown once) and shows the address. Tools: theme
  contract, read the design, check a template, save a checked design (no scripts), list products and
  categories (read only), the store link; 24 tools in all, including starter theme, exact edits,
  `render_page`, landing pages and assets. A save is a draft with a 24-hour preview link; publishing
  keeps the replaced design, and `store_theme_history` keeps the last 30 designs for restore. No
  tool touches prices, stock, orders, customers or money.
- Connecting any store (storefront plan S6, 2026-11-29): `coco.js` (`apps/coco-js`, served at
  `/store/coco.js`: visit source, events, cart and checkout in a few calls), the OpenAPI file
  `services/api/openapi.yaml` (every public route, checked by `TestOpenAPICoversStorefrontRoutes`), the
  developer guide `docs/13_DEVELOPER_GUIDE.md` (Arabic and English: keys, five calls, errors, limits,
  webhooks, curl, JavaScript, PHP), and webhooks out (`internal/webhooks`, migration `0036`: order
  created, status changed, payment confirmed, stock changed; signed with HMAC-SHA256, retried by
  coco-worker, https and public addresses only, Settings > ربط المتجر > إشعارات لأنظمتك with the log).
- Financial report (2026-11-29): the home page tab "المبالغ" (`MoneyPanel`, `GET /admin/reports/money`) reads the
  orders' money ledger by the time each amount moved: in by kind and channel, refunds, carrier fees, the
  net, cash remitted, what each carrier holds, is owed or has prepaid now, and every movement as a CSV.
- Notifications and stock (migration `0035`, live since 2026-12-08): one server source
  (`internal/notify`) streamed live (`notification.created`): the bell, the side menu and each
  page's «الإشعارات» tab, read per member (`notification_reads`, `0108`), no polling and no toast. Every stock change is logged in `stock_movements` with
  its reason (order, release, return, edit, initial), order and member (`catalog/stock_log.go`), shown
  on the product page (`StockMovementsStep`). The low-stock limit is المنتجات > الإعدادات
  (`/products?view=settings`, `LowStockCard`, `orderFlow.lowStockAt`, 3 by default, 0 off).
- Store speed (2026-11-29, goal: open in under 2.5 s on 4G): lists, carts, orders and gallery thumbnails
  load the 480 px image (`coco/images.ts` `thumb`) instead of the 1600 px one, images below the first
  screen load lazily, and the product pages are read side by side after the first. Every uploaded
  image is already WebP in two sizes (made in the browser, checked by `internal/uploads`). Not measured
  on a real phone yet.
- Themes core (2026-11-28, `internal/themes`): the theme contract (every identifier, served at
  `/api/v1/themes/spec`), Liquid rendered on the server (open-source `osteele/liquid`, with the
  `{% liquid %}` block expanded), the template checker, the store design per store
  (`/admin/theme`) and, since 2026-12-09, full themes: every store page rendered by `/storefront/page`
  (store `FullThemePage`, `data-coco-*` actions). All 720 home templates of the 144 bought themes check and render with
  Without a saved theme the store shows its built-in home. The 144 bought themes were deleted
  (owner, 2026-12-07): there is no theme bundle import and no theme picker; designs come from the
  AI tools (MCP, above), the design-request service, or the built-in home.

## 4. Next steps

The history of finished work is git log. Work in progress: `D:/koko/NOW.md`. Everything still to do: "Open work" at the end of this section.

Official WhatsApp: decided 2026-12-05, CoCo Orders is a Meta Tech Provider; stores connect their own number from «ربط القنوات» (since 2026-12-10; Embedded Signup, coexistence allowed). Built: docs/15. Order confirmation can use an official number since #79 (one way at a time with CoCo Done); cart recovery sends cart_reminder_1..3 by the official number. 2026-12-09: coexistence completed (#126: 6-month history and saved names synced at connect, disconnect asks for a reconnect), customers with only a username (#126), «إنشاء طلب» from a chat (#127), platform-number failures logged (#125). App Review: draft holds whatsapp_business_messaging, whatsapp_business_management, business_management, public_profile; waits for 3 videos and a test store (docs/16). Waiting on the 2,000 tier: the sign-up code template and the platform username (147002). A display-name-only account (WABA (id in `.access/IDS.md`)) is registered, its plan templates in review; the platform still sends from 01554640730.

Official Meta only (owner, 2026-12-08): CoCo Done parked, Meta pixel and channels automatic only. What is left: "Open work".

Live everywhere and capacity (owner, 2026-12-10): done 2026-12-11 (plan deleted), track L (every page live without a reload) and track C (load and reliability). L1 (this change): live events through a Redis stream per store after commit, catch-up on reconnect, permission filter, stream limits, «ربط القنوات» shows a new connect at once. L2: every dashboard write and the worker, webhook and platform changes announce `<area>.changed` (pages follow them in L3). L3: one stream per browser, closed when no tab is in view for a minute, `useLiveTick(area)` for pages (first: «ربط القنوات»), the open pages check every 30 s while the stream is down. L4: the shared lists (products, categories, discounts, integrations, settings, customers, returns, collections, damaged, carts) and the side menu counters follow their areas (`lib/api/live-stores.ts`); the subscription, design requests, landing pages and every Meta card (channels, ads, catalog, audiences, comment replies, WhatsApp templates and confirmations) follow theirs with `useLiveTick`; the home figures and the reports (overview, money, profit, insights) read again at most every 10 s after an order, return, collection, transfer, damaged, product or ad change (`useLiveTickEvery`); the order page follows its order (only orders a tab holds are read again, once per burst) and its shipments. L5: the team, campaign figures and ad sources, CoCo Pay devices and connection, the store domain and the notifications follow their areas; their timers are gone (a silent phone shows offline by a local clock, no read; the subscription page keeps a 60 s check only while a payment waits, because that read asks EasyKash). L6: the platform panel has its own stream (`GET /platform/events`); its pages read again on a new store, a payment, a status change or a design request. Customers' pages (2026-12-21): the store, the order page and the payment page follow their changes the same way (`storefront/src/coco/live.ts`, `events.ServeGuest`), with no timers while connected; the ad log too.

Subscription plans (owner, 2026-12-10): three plans with every feature (3 months 3,900; 6 + 1 gift 7,500; 9 + 3 gift 10,000 ج.م), saving shown in pounds, the 9-month plan chosen first, 6 and 9 lock the price on renewal; 7 free days at sign-up; plan prices in the platform panel; the intro site shows the plans (`billing/plans.go`, `PlanCards.tsx`, landing `Plans.tsx`).

Subscription lock and store block (owner, 2026-12-11; #187-#191): free week to the start of day 7 Cairo; bar with days left; unpaid end locks the dashboard (subscription page only) and pauses the store, closed after 3 days, deleted after 30 days (90 if it ever paid), email warnings; a payment or a plan turned on in the platform panel reopens it live. Platform «إيقاف» / «تفعيل» (owner, 2026-12-14): stop and restart without touching the subscription; a full light page (`StoreClosedPage`) replaces the dashboard for a stop, an ended trial and an ended subscription (plans and payment on it). «حظر»: closed for good, deleted 30 days after, owner phone, email and every device banned from sign-up; «فك الحظر» lifts it. One dashboard device per account: a new sign-in signs the older one out at once. Free-week WhatsApp: `cocoorders_trial_started` (Meta review); the end uses the approved plan templates. Platform panel: side menu, a page each.

AI as the store's engineer and a fuller theme API (owner, 2026-12-10): starter theme, exact edits, `render_page`, themable order form/cart/checkout (`--coco-*`), search and newsletter blocks, offers, related products, store policies; newsletter list under العملاء > النشرة البريدية. Ideas left for later: product reviews, wishlist, loyalty points (the AI says they are not available yet).

Cheaper cart messages (owner, 2026-12-10, instead of the parked unofficial number): a minimum cart value (`minCartValue`), one message on by default, and a note on click-to-WhatsApp ads (free up to 7 days).

WhatsApp message system (owner, 2026-12-08): fixed Meta
templates for every stage (confirm, reminders, payment, confirmed, cancelled, shipped, delivered, carts
1-3), `/m/<token>` links, settings on «تأكيد الطلبات التلقائي», a queue that survives restarts
(`wa_outbox_due`, retries 2-60 min, 6 tries). AI design (2026-12-08): any model edits the store look through MCP or plain HTTP with the store token; saves are drafts opened by a 24-hour preview link, published from the dashboard («تصميم المتجر») or on the merchant's request, with one-click rollback; the CSS styles every store page and loads nothing from outside the platform; public guide at cocoorders.com/ai (intro site, drawn from /api/v1/ai/llms.txt). A save changes the current design (never wipes what was not sent); «الرجوع إلى التصميم الأصلي» brings the built-in home back. «تصميم المتجر» has its own side-menu page (`/design`) with the guide card. Full theme (2026-12-09): the AI builds every store page from a blank page (layout, header, footer, home, product, category, cart, checkout, track...); publish refused on any problem; a live failure shows the whole built-in design (locked, never edited); AI tools get_started, rollback, upload_asset (images and fonts by link, checked). Dashboard tabs (2026-12-09): «تصميم المتجر» (`/design/<tab>`: AI with its history, landing pages, design like a store; tabs ordered setup first, then work, then reports), «رسائل العملاء» (chats, channels, auto-reply), abandoned carts (carts, reports, recovery), «الإعلانات والتتبع», «المنتجات والفئات», shipping (companies, couriers) are top tabs (`PageTabs`); payment and shipping methods switch on and off on their cards; «تأكيد الطلبات» opens Meta's page directly. «سجل التعديلات» is the one design table (2026-12-09): a new AI design waits on top (preview, publish, delete), then every design with its date, preview and restore. AI tool list_all_pages shows the merchant every page to pick. Landing pages (2026-12-08): side-menu page «صفحات الهبوط» (list, create, edit, preview, publish, hide, delete; a starter template with the order form), store page `/p/<slug>` with the in-page order form, AI tools.; published landing pages are in the store sitemap with their own title, description, image and product data. Subdomains (2026-12-09): every store also opens at `<slug>.cocoorders.com` (API reads the host, `auth.SubdomainSlug`; server: `deploy/ops/add-subdomains.sh`, wildcard certificate by Cloudflare DNS check); live (wildcard record and certificate in place). Search data (2026-12-09): the server writes each store page head (title, description, canonical, Open Graph, JSON-LD) through `GET /seo/page` (nginx `location /` on store hosts, plain file fallback). Next: real reviews (no reviews table yet). Merchants' own wording (2026-12-08): built on the server (own template per message), parked since
2026-12-17 (#216): the dashboard sends only the fixed templates until the next update. The order sweep reads only stores in `orders_sweep_due`
(0082) plus the next 2000 stores after a cursor each pass.

Done 2026-12-02 and 2026-12-03 (coco2 #3 to #28, live `019c5c1`; the full list with PR numbers is the
lane in `NOW.md` and the Progress log of the old production quality plan, in git history): the production
quality pass over the API, store, dashboard, intro site and CoCo Pay; CoCo Pay tied to each store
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

Done 2026-12-04 (coco2 #46 to #50): docs after the tests (#46); CoCo Pay trusted receipts (#47:
whole-wording templates, a suspect SMS never confirms by itself); dashboard unit and component tests
T01-T03 (#48); CoCo Pay app fixes, one-hour transfer wait and late reminder (#49); one optional
payment gateway, CoCo Pay, beside cash on delivery (#50).

Done 2026-12-05 (coco2 #51 to #66), Meta Tech Provider and the unified inbox (details and every key:
`docs/15_META_CHANNELS.md`): company name as in the commercial register on the intro site, terms and
privacy (#51, #53, #56); Meta domain tag (#52); data deletion page (#54, #55); Meta business verified;
signed webhook and inbound worker (#57, #58); page «الرسائل» with tabs المحادثات and القنوات, connect,
chats and text replies (#59); inbox lighter on the server (#60); WhatsApp sends with CoCo's permanent
system token, contact names for Messenger and Instagram (#61); secret scripts on Windows PowerShell 5.1
(#63); keys documented (#64); WhatsApp coexistence, a number that stays on the WhatsApp Business app
(#65); docs (#66).

Done 2026-12-05 (coco2 #68 to #72, old Meta plan, in git history): tokens sent in
headers, never in URLs, and messages marked وصلت / قُرئت / لم تصل (#68); «الربط المعتمد من Meta» for
ads (then in Settings > tracking, now «ربط القنوات», card «إعلانات ميتا»), ad account and pixel from Meta lists, pixel and server key filled by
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
buttons, the button reply moves the order, one way at a time enforced on the server, one WhatsApp connect since
2026-12-10 (migration 0093 dropped `meta_channels.inbox`); fixed messages;
Meta prices in US dollars); each way on its own page with the header back button, Meta ads connect
only automatically, one save per platform row, menu items light on sub-pages (#80); the official way
hides the send-result wait (#81).

Done 2026-12-07, the first full review (#90, live with CoCo Done the same day; its plan, now deleted (git history), had
every step; from now on docs are updated with each change): every doc checked against the code and
the server, docs renumbered (13 developer guide, 14 rules, 15 Meta), rules only in `CLAUDE.md` and
`docs/14`, old plans and other tools' rule files deleted. Security: the visitor's address only from
nginx (`httpx.RealIP`; a forged header escaped every limit), sign-in lock per account and address,
a password change check that fails closed, passwords over 72 bytes refused, failed code tries always
counted, team changes and `POST /employees` need the manager code, webhook secrets encrypted (0076),
per-store limit on AI tools, wrong store keys stopped per address, per-store concurrency cap on heavy routes (reports and bulk operations) so one store never slows others (`platform/fairshare`, C6: at most 4 at once, the rest wait, never refused); Redis down never stalls or stops the API (C7), and a full database answers 503 with Retry-After (`db.BusyGuard`). Two worker copies (`coco-worker`, `coco-worker-b`, C8): each job runs in one copy at a time (`db.Exclusive`). Money: subscription amounts in
piasters (0074). Data: order phones saved in English digits (ratings and matching missed Arabic
digits), settings read as numbers checked on save, unused uploaded images deleted after 48 h (0075),
`owner_pin_hash` dropped (0073). CoCo Done: holds messages while reconnecting, and after a restart
the worker puts back what it handed. Code: one `platform/seal` for every encrypted secret, one
`SearchSelect` picker (no native select), font weights match the two font files, `staticcheck` in CI.
Reviewed and sound: CoCo Pay and EasyKash payments, Meta channels, the store API end to end
(`TestStoreAPIOverHTTP`), customer rating rules.

Left from the 2026-12-07 review, in this order (each needs the owner's yes or design):
1. Done: CoCo Done deployed by hand 2026-12-07.
2. Server: done 2026-12-07: leftovers deleted (`coco-worker.broken`, an old monitor copy; `.old`
   files stay as the rollback copies), the last day's logs in the daily backup; `kokoorders.online` dropped (Cloudflare zone, certificates,
   DKIM keys; hostname now `mail.cocoorders.com`). Cloudflare: merchants' own domains point at
   `stores.cocoorders.com` (`DOMAIN_TARGET`, DNS only), nginx reads `CF-Connecting-IP` from
   Cloudflare's ranges (`/etc/nginx/conf.d/cloudflare-realip.conf`), SSL mode Full (strict). The proxy is on
   since 2026-12-20 (`10_SERVER_ACCESS.md` "Cloudflare in front"). `mail.cocoorders.com` and the SPF record still show the server address (mail needs it).
3. Sign-in protection part 2 (owner 2026-12-07: later): an email code when wrong tries on one account come from many
   addresses (needs the sign-in page; the logo work is done).
4. Checkout WhatsApp code as a store setting the merchant turns on or off (owner 2026-12-07; design next).
5. Rating questions for the owner: should the return rate change the tier; should one refused first
   order make a customer critical.
6. ESLint for the frontend and a test coverage report.

Left for Meta and confirmation (2026-12-06): a real test with a real official number and Meta's
approval of `coco_order_confirm`; templates for the other messages on the official way (shipping,
reminders, cart recovery; today they fail outside Meta's 24 h window) and marketing templates; the
server still accepts a typed Meta pixel sent outside the dashboard; P5 test store, App Review
screencasts and submit; `whatsapp.Worker.Deliver` still
walks every store (scale); `TestConnectAdsFillsTrackingAndDisconnectKeepsTyped` fails on the local
machine only (cipher), passes in CI.


Known open from testing (2026-12-04): no E2E for a network drop while saving from a dashboard screen;
CoCo Pay Flutter changes untested (no Flutter on the work machine); on very big stores under load the
orders tab counters and orders search are still slow (to be measured again).

Left from the quality pass (plan units): an external uptime check (the owner creates the
account), I01/I02 documents checked against the code, P01/P02 load test and server sizing, a release
signing key for CoCo Pay.

Left, in this order:

0. The owner's list from 2026-12-01 (details in `NOW.md`; the review and the order page done 2026-12-02): finish the payments, shipping and
   collections review (dashboard pages, carrier adapters and hooks, pay page, CoCo Pay phones,
   server logs, speed); a complete order details page with every money line and detail; the fake
   orders page once its design is agreed.
1. (Done 2026-12-01: GitHub Actions run again; CI checks every pull request and a merge into main
   deploys by itself, so no deploy by hand.)
2. Owner trials: a real custom domain, ad tracking with a merchant's real keys, printing on real
   printers, confirmation and cart recovery on a linked WhatsApp number, CoCo Pay on a phone, the
   store on a real 4G phone (goal under 2.5 s), an AI tool connected through MCP, a real Bosta account.
   Not reproduced in code, left for a live check: the shipping deduction gap (F-10) and lists
   needing a reload (F-17, G-7).
3. MCP: a draft with a preview link and a version history (today a save publishes at once).
4. Server calculations plan, phase 4 part 3 onward (paused by the owner).
5. Postponed by the owner: order assignment to team members, customer accounts on the stores, the
   fake orders page, the other shipping companies (waiting for their API documents), CoCo Pay as its
   own review (release signing key, which notifications count as receipts). Dropped (owner
   2026-12-07): CoCo ready-made themes (a merchant edits the theme with AI, or the platform team
   builds and uploads one), the WooCommerce and Shopify plugins.
6. Before any real store goes live (from the store plan, S0): off-server backups with a tested
   restore, alerts and usage limits checked end to end.

Left from the domain move to `cocoorders.com` (2026-11-30, #132; server details in
`10_SERVER_ACCESS.md` "Domain move"):

1. CoCo Pay: built on 2026-12-03 for `https://dashboard.cocoorders.com/api/v1` and installed on the
   owner's phone (debug-signed). Other phones need the new build. The Android package id is
   `com.cocoorders.coco_pay` (decided 2026-12-15, before any merchant installed it).
2. Merchant domain `masrypay.online`: its `www` record at Hostinger is a CNAME to `kokoorders.online`
   and is down; change it to `cocoorders.com` (the bare domain is an A record and works).
3. Zoho Mail: done (checked 2026-12-05: verification TXT and the three Zoho MX records are live, SPF
   includes Zoho).
4. Done 2026-12-07: the old domain dropped (Cloudflare zone, certificates, DKIM keys).
5. Done 2026-12-03: reverse DNS of the server is `mail.cocoorders.com` (mail reaches the inbox).
   Optional: add `cocoorders.com` to Google Search Console and submit the store sitemaps;
6. `STORE_HOST`, `PUBLIC_URL`, `PAY_URL` in `coco.env` were set by hand for the minutes before the
   deploy; they equal the `BASE_DOMAIN` defaults and can be removed.
7. The owner also has `cocoorders.co.uk` at LCN, unused.

Real-device trials (a linked WhatsApp number, CoCo Pay on a phone) are done by the owner as features
land; problems found are reported and fixed then (owner, 2026-11-27).

### Open work (the one list, 2026-12-09)

Every plan was merged here on 2026-12-09; the old plan files are in git history. New long work may
still open a plan (CLAUDE.md), and its open items come back here when it ends.

**Waiting on others**
- Meta App Review, WhatsApp first: the reviewer uses store fareda (owner 2026-12-20; the owner sets its temporary password), its WABA payment method added 2026-12-20; left: 3 videos, usage text in `docs/16`, find why fareda's 10/12 confirmation failed; then submit. The other 16 permissions after it (manage_events needs a live Click-to-WhatsApp ad).
- Meta 2,000 tier: sign-up code template on WhatsApp (`PLATFORM_WA_CODES=on`), username CoCo.Orders.
- Display-name-only account: plan templates in review; a test message, then `PLATFORM_WA_PHONE_ID` switched only with the owner's yes.
- Meta support case (id in `.access/IDS.md`).
- Template `cocoorders_theme_fallback` sent to Meta 2026-12-09 (not in code yet): once approved, build one WhatsApp note to the merchant when a live AI theme fails.
- Each merchant: a payment method in Meta for the messages the store starts.
- Real shipping prices and the real catalog (owner).

**Waiting on the owner's decision**
- Guided setup in `/settings` (recommendation B, `plans/handoffs/PLAN_SETTINGS_SETUP.md`).
- Second server (F-1136) and the Google Play release key and account (F-1016) (`plans/handoffs/PLAN_review_decisions.md`).
- Live cache stage 3 (server ids) is code (`plans/handoffs/PLAN_live_cache.md`); stage 7 (CDN) is live since 2026-12-20.
- Old dumps on the server (`/var/backups/coco-before-rename`, `/var/backups/before-*.dump`) and fareda's reset dump (after filming): keep or delete.
- Unused on the server, 7 GB: the load-test database (`18/load`, 5.9 GB; load tests run on GitHub now) and `/opt/coco-loadtest` (1 GB), PostgreSQL 16 of the first install (stopped since 2026-11-22), `/var/www/coco/store*`, old setting copies in `/root/koko-*`: delete or keep.
- Single points of failure and what closing them costs (`10_SERVER_ACCESS.md`).

**Approved, postponed until the owner says (2026-12-13)**
- Move a store's products by its link, on the server, with a review before saving: Shopify, WooCommerce, Easy Orders, Zid,
  YouCan and Salla first; Wuilt, Odoo and Wix after; any other website by its search data (JSON-LD), else by file.

**Before going live**
- Move a real domain with a working website (TXT certificate, then the switch).
- A real Embedded Signup with a merchant number; a real comment answered on a reconnected page.
- Ad tracking tried with a merchant's real keys.
- Store speed measured on a real phone.

**WhatsApp and messages** (`docs/15`)
- One thread per customer for every message (confirmation and recovery replies, inbox).
- Media in and out: images, voice, documents, location (to object storage), product cards.
- Number health: quality rating, messaging tier, display name status, alert on a drop.
- Chat linked to the customer: side panel with tier, orders, open order.
- AI fill for «إنشاء طلب» (the button is built); needs an AI key on the server.
- Send a product, cart or pay link from the chat.
- Quick replies, assign a chat to a team member, notes, labels.
- The ad behind a chat carried to the order and its result.
- AI answer for comments (AI key); a comment counted as the order's source.
- WhatsApp check to the customer after a refusal (optional per store, needs a template).
- Proving the number at checkout by a WhatsApp code (store setting, new or risky numbers only).

**Ads** (`docs/15`)
- Tracking health (Dataset Quality API); report per ad set, product and governorate with profit after shipping and returns; `net_revenue` on Purchase and ConfirmedOrder for cash on delivery; campaign checks; loss alert (no changes to campaigns); advice from delivered profit; Advantage+ catalog ads and catalog product cards in chats.

**Store and design**
- Real reviews and rating (no reviews table yet), sold count, shipping price per governorate, active coupons, related products.
- Importing a bought theme bundle (its images to R2 first).
- Customer accounts with a code; merchants' own payment gateways (later, a feature of their own).

**Orders, customers, shipping**
- Suspect orders: live since 2026-12-25 (docs/02 section 1.4b). Tune the limits from the merchants' own decisions once real orders come.
- Products table shows draft or published.

**Security**
- Sign-in protection part 2: an email code when wrong tries on one account come from many addresses.

**Quality and tests**
- Reports checked against real orders, profit included.
- Load: orders counters and search on big stores; database and API pool settings that follow the server size.
- E2E: sign-up, login, password reset and change, email change; catalog with variants, stock, images, import; store order cash and prepaid, tracking, recovery link, prices from the server; lifecycle amounts against the ledger; exchange; team permissions; customers, discounts, shipping, collections, damaged, carts, payments, ads, webhooks, domain, themes, counters, notifications, WhatsApp settings, settings; isolation on every module, wrong input, double submit, fuzz on orders, broken network.
- CI gate: required check, a flaky test fails, coverage floor per package; CoCo Pay Flutter tests.
- Server calculations (paused by the owner 2026-11-30, continue only when asked): every dashboard figure on the server, no whole-table reads, workers only on due work, retention on growing logs.
- Narrow screens: wide tables are crowded (no horizontal scroll on purpose).

**Dropped** (owner 2026-12-07): courier app, voice-call confirmation, customer wallet, staff targets, marketplace, dropshipping. Customer reviews postponed.
