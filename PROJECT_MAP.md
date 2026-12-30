# CoCo Orders project map

Checked against the code on 2026-12-25 (the launch review). This is the one map of the whole project:
read it instead of exploring the tree. When a part changes shape (a new package, folder, service or
migration range), the same pull request updates this file. Live work and the next step are in
`D:/koko/NOW.md`, rules in `CLAUDE.md`, the product's state in `docs/07_CURRENT_STATE.md`.

## 1. The parts

| Part | Stack | What it is | Deployed by |
| --- | --- | --- | --- |
| `services/api` | Go, chi, pgx, go-redis | The API (`cmd/api`), the background worker (`cmd/worker`) and a load tool (`cmd/loadtest`) | `.github/workflows/deploy.yml` on merge to `main` (scripts in `deploy/` by hand) |
| `services/coco-done` | Go, whatsmeow | WhatsApp service: linked numbers, sending, poll answers; internal only. Parked 2026-12-08 (official only; `COCO_DONE=on` to use) | `deploy/deploy-coco-done.sh` (never automatic: a restart drops linked numbers) |
| `apps/admin-dashboard` | React, TypeScript, Vite, Tailwind 4, Radix | Merchant dashboard at `dashboard.cocoorders.com` | with the API |
| `apps/storefront` | React, Vite | One store build for every merchant at `<slug>.cocoorders.com` or its own domain (2026-12-09) (from the owner's EGY-ORDER site) | with the API deploy above |
| `apps/landing-site` | React, Vite | Intro site at `cocoorders.com`, Arabic and English (`src/i18n.tsx`) (`/privacy`, `/terms`, `/refund`, `/data-deletion`, `/ai` the AI design guide) | with the store |
| `apps/coco-pay` | Flutter | Android-only app (the `ios/` folder is scaffold only) that reads wallet SMS and chosen apps' notifications and confirms transfers; saves its setup on the server, follows each transfer until matched, reports its health every 15 minutes | built by hand (`flutter build apk --release`, debug-signed until a signing key exists, install with adb) |
| Edge (Cloudflare) | settings, not code | Proxy, firewall, rate limit and cache rules in front of the site; pictures at `images.cocoorders.com` (R2 bucket `koko-images`); `stores` and `mail` DNS only | by hand, `docs/10_SERVER_ACCESS.md` "Cloudflare in front" |
| `apps/coco-js` | plain JS | `coco.js`: connects any website to a CoCo Orders store with one line | with the store |
| `deploy/` | bash, systemd, nginx | Server setup, one deploy script per part, `ops/` hourly backup, Friday restore test, 5-minute monitor; `staging/` builds the try-out copy at `staging.cocoorders.com`; two API copies (`coco-api`, `coco-api-b`) and two worker copies behind nginx | merge to `main` (`deploy.yml`); scripts by hand only with the owner's yes |
| `tools/` | bash, node, python | `drill/` (no-downtime drill, CI), `testdb.sh` (local PostgreSQL 5433 and Redis 6380), `dev-api.sh`, `test-quiet.sh`, `loadtest/`, `live-smoke.sh` (read-only check of the live site, run after every deploy), `graphify.py`, `docs-check.mjs` and `copy-rules.mjs` (CI), `handoff-status.mjs` | |
| `e2e/` | Playwright | End-to-end tests on the real API, worker, PostgreSQL, Redis and dashboard (`.github/workflows/e2e.yml`, every PR): accounts, orders, returns, reports match real orders, money races, random money walks, store isolation, wrong input, every page opens | CI only |
| `docs/` | Markdown | Rules details, state, architecture, schema, API, lifecycle, server | |
| `plans/handoffs/` | Markdown | Long plans with a progress log (one per big piece of work) | |

## 2. How a request flows

```
Browser / store / phone --HTTPS--> nginx --> coco-api on 127.0.0.1 (chi)
  RealIP -> RequestID -> Recoverer -> RequestLogger (id in every log line)
  /healthz, /health              database and Redis check
  /pay/<code>                    customer payment page (internal/paypage)
  /api/v1 (all)                  BusyGuard: 503 + Retry-After when no database connection is free (C7)
  /api/v1 public                 signup, login, logout, password reset, store lookup, ad links and
                                 feed, carrier pushes, MCP, theme spec
  /api/v1/platform/*             platform admin panel (own sign-in, internal/platformadmin)
  /api/v1/storefront/*           store key (X-Store-Key) + rate limit -> internal/storefront
  /api/v1 signed in              "Bearer <JWT>" or "Device <key>" (CoCo Pay)
     /auth/me, /auth/refresh, /events (live stream)
     /admin/*                    subscription lock (402) -> idempotency -> manager approval -> team permission -> handler;
                                 heavy routes capped per store (fairshare, C6)
  handler (internal/<area>) -> store (pgx SQL, row security per store) -> PostgreSQL
```

Worker (`cmd/worker/main.go`, two copies `coco-worker` and `coco-worker-b`): every job runs under
`db.Exclusive`, so one copy runs it and the other takes over if it stops (C8). Jobs: `orders-sweep`
(every `orders.SweepEvery`, 15 s: order timers), `ads`, `webhooks`, `wa-deliver`, `carriers`, `carts`,
`domains`, `tiers`, `notices` and `store-purge` (subscription), `images-sweep`, `idempotency`, `notifications-cleanup`, `pay-phones` (silent CoCo Pay phones),
`meta-inbound`, `meta-send`, `meta-spend`, `meta-audiences`, `meta-cleanup`. Stores whose
subscription stopped are skipped (`db.StoreOpen`). `meta-inbound`, `meta-send`, `wa-deliver`, `ads` and `webhooks` also run at once when `events.Wake` says so (Redis `coco:wake`). A stop finishes the running job (`gate.go`). With `COCO_DONE=on` it also reads CoCo Done's events.

Main flows, short form (detail: `docs/02`, `docs/11`, `docs/15`):

1. Sign-up/sign-in: code by email (WhatsApp with `PLATFORM_WA_CODES=on`) -> `auth` creates tenant + owner, or mobile + password -> JWT cookie; one dashboard device per account.
2. Store and subscription: sign-up starts the 7-day trial (`tenants.paid_until` + `period_kind`); EasyKash callback or a platform plan extends it; expiry locks `/admin` with 402 except subscription routes.
3. Product: dashboard -> `catalog` (variants, stock log) -> storefront catalog and feeds read the same rows.
4. Storefront checkout: store key -> `storefront` prices from catalog + `pricing` -> cart -> checkout creates the order through the order engine.
5. Order: engine steps only (confirm, prepare, ship, deliver, cancel, refuse, return, exchange, lost, reopen); each step writes order + ledger + history + stock/collections in one tenant transaction, then a live event and webhooks.
6. Payment/refund: transfer receipt (CoCo Pay, pay page or by hand) -> `orders/transfers.go` matches once -> ledger line; refunds and collections are ledger lines too, never edits.
7. Shipping/collection: `carriers` adapters (Bosta, ShipBlu, Mylerz, Aramex, Turbo) or own couriers; pushes and the poller move shipments; COD lands in `collections`/`cod_receivables`.
8. Return: `returns` case from an order; inspection restocks good pieces; money settles by refund, collect or carry-forward through the ledger.
9. Abandoned cart: storefront cart -> `carts` worker sends recovery messages on the store's delays; a recovered cart becomes an order.
10. WhatsApp confirmation: order step queues `whatsapp_outbox` -> worker sends the Meta template through the store's official number -> customer reply (button or 1/3) re-enters the engine under the row lock.
11. Meta channels: signed webhook -> `meta_inbound` -> worker files conversations/messages; replies go through `meta_outbox`; ads, audiences, comments and spend sync in the worker.
12. Live events: `events.Notify` in the transaction (or `AnnounceWrites`/`Publish`) -> Redis stream `ev:{tid}` after commit -> SSE -> dashboard areas refresh without reload; the same event grows `sfv:{tid}` for the reports and, unless an order caused it, `sfc:{tid}` for the storefront cache.
13. Platform admin: own sign-in -> `platformadmin` overview, stores (trial, plan, stop, block, delete, refund), payments, prices, design requests, action log.
14. AI design and MCP: owner token (`coco_ai_...`, hashed) -> `mcp` 24 tools (theme, pages, assets) -> draft + preview link -> publish keeps the replaced design for rollback.
15. CoCo Pay: phone sign-in -> device key; SMS/notification receipts -> `POST /admin/transfers/incoming` -> transfer matching; setup and health sync through `paydevices`.
16. Workers: `cmd/worker` jobs listed above, each under `db.Exclusive`; queues are PostgreSQL outbox/due tables, not Redis.

## 3. API packages (`services/api/internal`)

| Package | What it holds |
| --- | --- |
| `orders` | The order engine, the only code that moves an order (`engine.go` runs each step in one locked tenant tx: `RunAction` re-checks `rules.go` under the row lock, then `finishStep` saves order + money + history, derives status/payment flags, live event, webhooks). Money: `ledger.go` is the one summary (`Net = transferred + collected - refunded`, Piasters only), entries appended through `step.addMoney`; `engine_money.go` (manual transfer with store-wide reference uniqueness, audit A19; reminder; switch to cod; refund; compensation; prepay deposit) and `engine_delivery.go` (confirm holds stock, deliver collects with a Cairo day, cancel, lost, reopen). Transfers `transfers.go`: receipts drive the match (A23), reference must agree on the wallet (A25) or the sender/customer phone matches, exact missing amount, receipt claimed once; deadline expiry per method. «يحتاج إجراء» `action_need.go`: one shown status `action_needed` for every problem (`ActionNeedOf`: problem, action, links, hint, support; `withAction` sets it in `derive`/`viewOf`/`beginStep`). Confirmation `confirmation.go`: WhatsApp outbox (Meta templates, `wamessages.go`), `CustomerWrote` (a text puts the waiting order in `change_requested`), `MarkSendFailed` with Meta's reason and fix (also for a "failed" webhook matched by `wamid`), reminders `reminders.go`, reply time starts at delivery (A47), customer reply re-checked under the lock (never confirms twice), timers select only due rows (A20). `sweep.go`: reads only stores in `orders_sweep_due` (trigger, 0082) plus the next 2000 stores after a cursor each pass, one advisory lock per store, idle stores cost one EXISTS, one store's error never stops the next (A22). Refund rules read only the listed orders' return cases (`SetReturnCases`, A24). `GetInTx` locks (returns' check-then-write), `ViewInTx` does not (storefront tracking, A29). Delete closes what the order opened (stock, collection line, customer count). `handler.go` mounts the routes: steps that need approval are gated twice (the managerauth middleware plus `stepActor`/`approvedOrOwner`), bulk takes at most 500 orders and only simple steps (never refund or reopen), `ListIncomingTransfers` is capped at 500 rows. `create.go` is the one validation gate every saved order passes (dashboard create, store checkout, exchange, resend, dashboard edit): `Validate` refuses amounts that do not fit in `money.Piasters` (an int64 wrap would corrupt the total, the code discount and the ledger). `list.go` mirrors `orderListQuery` (an empty filter value means "all"); every list request also runs `tabCountsQuery`, four aggregates over the store's orders (P01 watch). Settings `settings.go`: `loadFlowSettings` reads store_settings once per step (callAbove nil = the owner's 1000 EGP default, 0 = off; trustedRate, numberAge and sendResultHours are NOT read in Go: `customer_rating()` (migration 0034) and the WhatsApp worker read them from the JSON). `prepay.go`: a transfer method's own rules (integrations.settings.prepay, amounts in pounds through `money.Piasters`), `LoadPrepay` returns the defaults only for no row or empty JSON and propagates read errors, `startTransfer` snapshots timeout and reminder on the order so later setting changes never move a waiting order. Traps: sweep/match queries filter `transfer`/`confirmation` JSON without indexes (D06/P01: partial indexes would help); transfer references are unique per store in the database (`uq_ledger_transfer_reference`, migration 0051; the violation answered with the existing 422); `whatsapp_outbox (tenant_id, order_id)` indexed (0094); `whatsapp_outbox` sends at most 30/hour per number so queue waits are normal |
| `storefront` | The stores' door: store, catalog, cart, checkout, orders from a store; public catalog kept per store while its change version (`events.CatalogVersion`) is unchanged (`cache.go`), answers `no-cache` + ETag (`httpcache.go`) |
| `auth` | Sign-in by mobile (owner 2026-12-08); sign-up (mobile + required email) and password reset by 6-digit code (email; WhatsApp from `platformwa` once `PLATFORM_WA_CODES=on`) (Redis, code HMAC-hashed with APP_SECRET, 10 minutes, 5 tries), login (bcrypt; a missing number burns a dummy hash so timing never tells which numbers exist), JWT HS256 + HttpOnly cookie (`cookie.go`; a cookie write needs `X-Coco-Client`), refresh and `/auth/me` re-read the user so a stopped member is signed out at once, password reset (same answer with or without an account), employee routes; `permissions.go` is the one permission list: every admin route needs a rule, an unlisted route is the owner's only; `PGStore.FindUserByPhone` runs under the one-shot `app.login_lookup` RLS policy |
| `managerauth` | Manager approval with authenticator codes: TOTP secrets sealed AES-256-GCM per store and manager (`totp.go`); the gate on `/admin` matches the one `Protected` list (`actions.go`, order steps mirror `orders.NeedsPin`), writes every code attempt to the audit log in the same transaction; one code approves one action for one employee while valid (batch deletes), 5 wrong codes lock 10 minutes; with no manager linked only the owner may act (no PIN since 2026-11-26); `settings.security` is defined but wires no route (the owner's call) |
| `returns` | Refusals, returns, exchanges, their money (`money.go`), inspection, paged list |
| `ads` | Ad tracking to Meta, TikTok, Snap, GA4 from the server; short links; feed; the worker reads only `ads_due` and wakes on a test or a retry |
| `carriers` | Shipping company accounts and orders sent to them, status poller and hooks, COD; adapters (1446 lines, one folder each): Bosta, ShipBlu, Mylerz, Aramex, Turbo, listed in `carriers/all` |
| `integrations` | Payment and shipping apps (install, settings), carrier billing and account movements |
| `catalog` | Products, categories, variants, stock and the stock log |
| `domains` | Merchant custom domains: DNS checks, Let's Encrypt (HTTP check, or TXT while the previous website still works) |
| `storekeys` | Store keys for any website: public `pk_live_` (browser, allowed addresses or the platform host, CORS), secret `sk_live_` shown once, SHA-256 stored, rotate and revoke; `RequireStore` verifies, limits (600/min per visitor address, 300,000/min per store) and caches the verified key 30 s; a key works only while the store is active; `/stores/{slug}`, `/stores/by-host/{host}` lookups |
| `customers` | Customers, phone normalizing, tier on the row (`customer_rating`), paged list; platform rating across stores (`rating.go`: `PlatformRatingOf`, `RateWithPlatform` applies the store's `platformRisky` rule; migration 0089) |
| `themes` | Theme contract and Liquid rendering (bounded: `limits.go`); full themes from a blank page (`full.go`), drafts with preview links, history and rollback, starter theme, page links and order of lists (`listing.go`), advice on what renders wrong (`advice.go`), landing pages and their admin API (`pages*.go`), HTML and CSS cleaning |
| `pricing` | One price calculation for the store checkout and the dashboard |
| `collections` | Remittances from carriers and money owed on delivery, paged list |
| `whatsapp` | Message outbox and delivery worker (reads only `wa_outbox_due`; official sends retried after 2-60 min, 6 tries; CoCo Done link parked), message log |
| `newsletter` | Newsletter subscribers: store sign-up `POST /storefront/newsletter` (theme block `data-coco-newsletter`), dashboard Customers > النشرة البريدية |
| `oldlinks` | Addresses of a store's previous website and the page each opens now; `seo/page.go` answers them with 301 |
| `storeimport` | Reads the products of a previous store from its link, task by task (one reader per platform, `pages.go` for the rest); saves nothing |
| `msglinks` | `/m/<token>` for WhatsApp buttons (pay, track, store, cart): one token per record, address resolved on tap |
| `metachannels` | Meta app channels (docs/15): signed webhook `/api/v1/webhooks/meta` writes `meta_inbound`, worker `Process` (woken by the webhook, every 15 s as a safety net, SKIP LOCKED) files messages into `conversations`/`messages` per store; tokens sealed per store + channel. connect flow (`connect.go`: Facebook Login for Business redirect, signed state, page/IG/WhatsApp tokens sealed, apps subscribed), inbox API (`inbox.go`: `/admin/conversations`, reply window 24 h WhatsApp, 7 days Messenger/Instagram with HUMAN_AGENT), sender (`send.go`: `meta_outbox`, retries, token revoked -> `needs_reconnect`), chat files (`media.go`: the worker copies a customer's picture, video, voice or PDF from Meta to R2 through `chat_media_due`, the merchant's go out as links; `oggopus.go` repacks a browser's WebM voice as Ogg for WhatsApp); WhatsApp through CoCo's system user token, coexistence with the WhatsApp Business app (`coexist.go`: 6-month history and saved names synced at connect, disconnect -> `needs_reconnect`); ads connect (`ads.go`, `/admin/meta/ads`) and daily spend (`insights.go` -> `ad_spend_daily`), comment auto-answer (`comments.go`, general and per-post rules), delivered/read marks (`parse.go`); customers known only by a WhatsApp username keyed on their BSUID, replies through `recipient` (`waRecipientKey`); audiences (`audiences.go`), catalog feed (`catalog.go`), WhatsApp ad Purchase events (`waevents.go`); official order messages (`templates.go`, `templates_api.go` own wordings, `wasend.go`, `confirm.go`); keys: docs/15 "Keys and settings". Dashboard: `components/messages/` (page «الرسائل», tabs المحادثات / القنوات; «إنشاء طلب» opens /orders/new filled from the chat) `send_errors.go` `metaFails`: each final Meta code as the merchant's reason and its fix key (billing, call, templates, reconnect, ...), for a refused send and a "failed" webhook alike; `saveStatus` fails an order message's outbox row by `wamid` and calls `Sender.OnWhatsAppFailed` (the worker wires `orders.MarkSendFailed`). |
| `webhooks` | Signed webhooks to the store's own systems; the worker reads only `webhooks_due` and wakes on a new delivery |
| `discounts` | Discount codes and their use |
| `reports` | Home page and report figures |
| `carts` | Abandoned carts and recovery messages |
| `damaged` | Damaged goods, paged list |
| `mcp` | MCP server for the merchant's AI tool: 24 tools (theme, pages, assets; `engineer_tools.go` starter theme, exact edits, `render_page`), the guide `/ai/llms.txt` |
| `db` | Pool, per-store transactions (`WithTenantTx` sets the RLS tenant; `WithTenantTxAgain` repeats a change that stood off with another), migrations applied under an advisory lock (`MigrateUp`/`MigrateDown`); `BusyGuard` 503 + Retry-After when no connection is free (C7); `Exclusive` one worker copy per job (C8); `DueList` the stores a job has work for, `EachStore` 8 stores at once so a slow one holds nobody; `StoreState`/`StoreOpen` SQL of a store's subscription state; tests force row security on every tenant table |
| `team` | Team members and permissions (owner only): list, create, update (the owner's row keeps its rights), password, remove (row kept for logs, email freed), performance per member from `team_activity` (Cairo days) |
| `seo` | robots.txt and sitemap.xml per store; `page.go`: every store page's head (title, description, canonical, Open Graph, JSON-LD) written by the server into `STORE_INDEX_FILE`; `WithStore` writes the store's public key in the page (`window.cocoStore`), so `index.html` starts the first reads while the app downloads |
| `paydevices` | CoCo Pay phone keys; each phone's setup (SIMs, senders, templates), health report and receipt status (`me.go`, `/admin/pay-devices/me/*`) |
| `events` | Live stream: `Notify` registers the event on the tx, `db.WithTenantTx` publishes after commit (Lua: XADD to the store's stream `ev:{tid}` ~2000 entries, 24 h, + PUBLISH); `Hub` subscribes only to stores connected to this server, fills a gap after a Redis reconnect, `ServeSSE` replays from `Last-Event-ID` (or `reset`), filters by permission (`permissions.go`), caps 5 per user and 20000 per server, closes a slow stream, 25 s heartbeat; `AnnounceWrites` (`announce.go`, on `/admin`) sends `<area>.changed` for every 2xx write, `Publish` for work outside a tx; `store.status` ends a store's streams; `visitors.go` `ServeGuest`: customers' pages (store, order, payment) hear only "changed" for what they show, own cap 15000 and 200 per address, a store's busy orders never walk through its visitors |
| `settings` | Store settings as the dashboard's JSON sections, one row per store (`store_settings`); read for every member, saved by the owner, sections sent replace, missing ones stay; ad-platform keys (`secrets.go`) are masked on read and merged on save, never returned |
| `config` | Environment variables (names only in the repo); every public address derives from `BASE_DOMAIN`; an unreadable value refuses the start |
| `uploads` | Product and category images to Cloudflare R2: the browser makes WebP/JPEG large and small, the server checks type by content, size and pixel sides, keeps them under `<tenant>/<month>/<uuid>` with a year cache; replaced files stay in storage until the owner decides on a sweep |
| `captcha` | Our own picture check at the order button, only for a doubted order: draws the picture, keeps the right place in Redis, checks once |
| `attention` | Sidebar counters: orders «يحتاج إجراء», and the "تحتاج تدخّلك" tab of every other list |
| `mail` | Platform emails (sign-up code), multipart/alternative through the local relay, no TLS or login |
| `notify` | Notifications: `AddInTx` inside each event's transaction, list (50 a page, `before`) and per-member mark-read (`notification_reads`) routes by tab (`groups`: every kind in one), hourly `Cleanup`, for the bell, its page `/notifications` and the side-menu counters (`pageOf`: the link's first part) |
| `paypage` | Customer payment page; follows its order live (`/pay/{code}/live`) |
| `billing` | Subscription to CoCo through EasyKash: plans 3m/6m/9m with gift months and a 7-day free week (`plans.go`), pay link, HMAC-signed callback adds the plan months to `tenants.paid_until`; lock, close and purge of unpaid stores (`purge.go`, worker `store-purge`); refunds (`refund.go`); store details for the panel (`details.go`); `notices.go` (worker, hourly) sends the subscription messages once each (WhatsApp; the pay reminder by email, `pay_email.go`) (`subscription_notices`) |
| `platformwa` | CoCo's own WhatsApp number (docs/15): sign-up and reset codes and subscription templates through the Graph API; nil when `PLATFORM_WA_PHONE_ID` is empty |
| `adminnotify` | Emails the platform admins on a new store, a paid subscription and a new design request; never blocks the request |
| `platformadmin` | Platform admin panel API (`/api/v1/platform`): own admins, code-set password, overview, stores (stop, activate plan, free trial, delete, block, refunds, details and action log), payments, plan prices, live stream |
| `numbers` | CL and TR numbers from `op_counters` (`Next` locks the counter row); every other record number comes from the `assign_number` trigger |
| `importtemplates` | Saved column mappings for imports |
| `platform/*` | `egypt` (governorates), `fairshare` (per-store concurrency cap on heavy routes, plan C6; in memory, requests wait), `httpx` (error contract, JSON decode with limits, request log with the chi request id), `idempotency` (replay of retried writes, key released on panic or 5xx, worker `Cleanup` drops day-old keys), `logger`, `metaver` (the one version and address of Meta's API), `money` (piasters, JSON in pounds), `objectstore` (R2, AWS v4 signing written here), `ratelimit` (Redis, count and window in one Lua call; answers at once for 5 s after Redis failed, C7; `Count`/`Clear` for the sign-in guard), `seal` (AES-256-GCM for secrets in the database, one key per purpose: carrier credentials, domain keys, manager TOTP, Meta tokens), `testdb`, `ttlcache` (per-server memory cache with singleflight, errors never kept) |

Migrations: `services/api/migrations/0001` to `0136` (embedded, one server migrates at a time; `0110`-`0121` are the full-review repairs: period_kind, owner PIN drop, tenant references, FK indexes, status/tier/discount CHECKs, record-number uniques; `0122` the «يحتاج إجراء» status and `whatsapp_outbox.wamid`; `0123` settings clean-up: `store_settings.style` and the unused tracking and shipping keys dropped, one quiet hours in `wa_messages.quiet`).
Record numbers come from the database trigger `assign_number`.

## 4. Dashboard (`apps/admin-dashboard/src`)

| Folder | What it holds |
| --- | --- |
| `App.tsx`, `main.tsx` | Shell, routes, content wrapper; pages render through `components/layout/PageContent.tsx` |
| `components/orders` | Orders list, create and edit page, order details page, action windows, money panel |
| `components/setup`, `lib/setup.ts` | The guided setup of a new store (`/setup`): its steps, what is left, the floating button; `setup-content.tsx` shows the settings' own blocks |
| `components/settings` | Settings tabs (store, team approval, store connection, subscription, profile, domains), store settings as steps (`common/SettingsSteps`, the shape of every settings tab); also the cards of the ads pages (`tracking/`, Meta automatic connect in Meta's pixel row: `MetaAutoConnect`) and of the confirmation page (`confirmation/`: choose a way, quick link, official Meta number, fixed message previews, Meta USD prices) |
| `components/ads`, `components/confirmation` | Side-menu sections (owner 2026-12-06): «الإعلانات» (`/ads/events|audiences|links|performance|settings`, `AdsPage`; `/ads/platforms` lands in «ربط القنوات») and «تأكيد الطلبات التلقائي» (`/confirmation`); both save through `lib/settings-draft.ts` |
| `components/channels` | «ربط القنوات» `/channels` (owner 2026-12-10): `ChannelsPage` (summary, WhatsApp, Facebook and Instagram, ad platforms), `MetaChannelsCards`, `use-meta-return` (Meta returns to `/messages/channels`); `common/NeedsConnection.tsx` `ConnectFirst` sends unconnected pages here |
| `components/returns` | Returns list and `wizard/` (`ReturnWizardModal`), case money window |
| `components/products` | Products list, create and edit page steps, import |
| `components/shipping` | Shipping methods (app-store cards), carrier billing windows |
| `components/common` | `ModulePage` pieces, `form.tsx` (`SectionActions`, `PasswordInput`), `DateLines` (date then time on two lines), `StatusPill`, `CopyField` |
| `components/data-table` | The smart table system: `DataTable` (a table on a computer, cards on a phone), selection, filters, accordion, toolbar, floating bar, confirm, export, `TABLE_CARD`, `DetailsTable` |
| `components/ui` | Primitives: `modal-overlay`, `floating-range-calendar`, `switch`, `dots-spinner`, `floating-bar` |
| `components/layout` | Header, sidebar, `PageContent`, `BottomBars` |
| `components/` others | `abandoned-carts`, `auth`, `categories`, `collections`, `customers`, `damaged`, `dashboard` (home), `discounts`, `landing` (landing pages), `marketing`, `suspect-orders`, `messages` (customer chats, comment and post replies), `payments`, `team` |
| `platform-admin` | The platform admin panel, its own bundle (`platform.html`, `vite.platform.config.ts`): sign-in, overview, stores and `StoreDetailsPanel`, payments, design requests, settings; its memory and stream in `use-list.ts` (`usePlatformRead`) |
| `lib/api` | API client, sync after sign-in (`sync.ts`), one file per area |
| `lib/last-seen.ts`, `lib/live-areas.ts` | Live cache: every read's last answer with the version of its live areas (`useLastSeen` / `useRead`, `isFresh`); the areas, their versions and the record a signal named (`announceArea`, `lastIdOf`, `followAreas`) |
| `lib/order-flow` | Order steps sent to the server, labels and checks only (the server decides) |
| `lib/print` | Waybills and courier sheet, every paper size |
| `lib/sheets` | Excel and CSV reading and writing |
| `lib/*.ts` | One store per module (`*-store.ts` on `createCollection`), `money`, `phone`, `attention`, `notify`, `page-metadata`, `record-numbers`, `payment-status`, `customer-tier` |
| `hooks` | `use-server-page` (paged lists), `use-server-quote`, `use-presence`, `use-image-upload` |
| `index.css` | Theme tokens, radius (7px), the MOTION SYSTEM |
| `theme.css` | The two looks (owner 2026-12-13): `--c-*` color variables, dark (default, intro site look) and light (`:root.light`, header sun/moon button, `lib/color-mode.ts`); sign-in and sign-up stay dark (`.auth-dark`) |

Read page by page from the server: orders, customers, abandoned carts, returns, collections, damaged
goods. Still loaded whole at sign-in (`lib/api/sync.ts`): products, categories, discount codes.

## 5. Store (`apps/storefront/src`)

`App.tsx` routes; `components/` (home sections, `FullThemePage` (full AI theme), `StoreSearch`, `cart/`, `order/`,
`product/`); `services/` (cart, category, order, product, settings) call the CoCo Orders storefront API;
`coco/` holds the CoCo Orders wiring (`client.ts`, `store-data.ts`, `tracking.ts`, `seo.ts`, `page-title.ts`,
`paths.ts`, `money.ts`, `step-history.ts`).

## 6. Where to change what

| To change | Go to |
| --- | --- |
| An order step, its money or what it allows | `services/api/internal/orders` (engine, ledger, `derived.go`); dashboard only shows it |
| Prices, shipping fee, discount, deposit of an order | `services/api/internal/pricing` |
| A list's filters, tabs, counters, paging | the package's `list.go` on the server, `*-store.ts` and `use-server-page` in the dashboard |
| "تحتاج تدخّلك" reasons | `services/api/internal/attention` and each list's `AttentionReason`; orders: `internal/orders/action_need.go` («يحتاج إجراء») |
| A table's look | `components/data-table/*` (never one page) |
| A form's look | `components/common/form.tsx` |
| A picker (choose one of many) | `components/common/SearchSelect.tsx` (never a native select) |
| A secret kept in the database | `internal/platform/seal` with its own purpose string |
| Cairo time on the server | `internal/platform/egypt` (`egypt.Cairo`, embedded time zone data) |
| A new page | `PAGE_METADATA` in `lib/page-metadata.ts`, route in `PageContent.tsx`, copy an existing module |
| A new table in the database | next migration in `services/api/migrations`, row security like the others |
| A new API module | package `internal/<module>`: `handler.go` (routes, JSON), `store.go` or `pgstore.go` (SQL in `db.WithTenantTx`), rules in own files, `*_test.go` beside; mount in `cmd/api/main.go`; document in `docs/03`, `docs/04` |
| WhatsApp messages | `services/api/internal/whatsapp` (outbox worker, `wa_outbox_due`, retries), `orders/wamessages.go` (settings, queueing templates), `orders/reminders.go`, `orders/confirmation.go`, `metachannels/templates.go` + `wasend.go` + `send_errors.go` + `templates_api.go`, `msglinks` (`/m/<token>`), `services/coco-done` (parked, `COCO_DONE`); dashboard `settings/confirmation/WAMessagesCards.tsx` |
| Store pages | `apps/storefront/src`, data through `coco/` and `services/` |
| Server, deploy, backups | `deploy/`, `docs/10_SERVER_ACCESS.md` |
| A route | the package's `handler.go`/`Routes`, mount in `cmd/api/main.go`, permissions in `auth/permissions.go`, document in `docs/04` (`tools/docs-check.mjs` fails otherwise) |
| A migration | next number in `services/api/migrations` (up + down, never edit an applied one), document in `docs/03` and this map |
| A dashboard store | `src/lib/<module>-store.ts` on `createCollection`, data through `src/lib/api/` |
| A worker job | `cmd/worker/main.go` (name it, run it through `job(...)` so `db.Exclusive` holds), due/outbox table if it scans |
| A live event or area | server: `events.Notify`/`Publish`/`AnnounceWrites`; dashboard: `lib/live-areas.ts`, `lib/last-seen.ts`, permission in `events/permissions.go` |
| Printing | `src/lib/print/` only (waybills, courier sheet, invoice) |
| Fonts and theme | Thmanyah Sans files in each app (`src/assets/fonts/`, `src/fonts.css`); dashboard colors only through `--c-*` in `src/theme.css`, radius/motion in `src/index.css` |
| An environment variable | `internal/config/config.go`, document in `docs/09` (docs-check) |
| A big decision | a new ADR in `docs/adr/` (next number) |

## 7. Checks and deploy

- Tests run on GitHub, never on the owner's computer (owner, 2026-12-09): push the branch, open a
  draft pull request, CI runs everything (path-filtered jobs in `ci.yml`, plus `e2e.yml` on every
  pull request and `coco-pay.yml` when the app changes; detail in `docs/06`). One command per app
  for a developer machine is in `docs/13` section "Working on this repo".
- Docs checks, runnable anywhere: `node tools/docs-check.mjs` and `node tools/copy-rules.mjs`.
- Deploy truth: merging into `main` deploys (`deploy.yml`, after CI, merged-pull-request commits
  only). The previous release stays as `.old`; when an API copy or a worker does not start, the whole
  release goes back by itself (programs and pages); migrations are never undone (detail in `docs/12`). CoCo Done deploys by hand only.
- What changed and when: `git log` and the merged pull requests on `sameh-abdelsalam/coco2`.

## 8. Docs, one fact in one place

| File | Holds |
| --- | --- |
| `D:/koko/NOW.md` (not in git) | Who works on what now, the exact next step, what waits for the owner |
| `CLAUDE.md` | The binding rules, one line each |
| `docs/14_RULES_DETAILS.md` | The full wording of each rule |
| `docs/07_CURRENT_STATE.md` | What is live, how to run and deploy, known gaps, the one task list |
| `docs/01_ARCHITECTURE.md` | The parts that run, what is kept and for how long, no downtime, decisions |
| `docs/02_REQUIREMENTS.md`, `03_DATABASE_SCHEMA.md`, `04_API_CONTRACTS.md` | What the platform does, tables, endpoints |
| `docs/08_PROJECT_STRUCTURE.md` | Dashboard folders in detail, how to add a module |
| `docs/05_SECURITY.md` | Sign-in, who may do what (table), store isolation, secrets, headers |
| `docs/18_USER_JOURNEYS.md` | What each kind of user does, start to end |
| `docs/09_ENVIRONMENT.md` | Every setting the services read |
| `docs/10_SERVER_ACCESS.md` | Server, deploy, backups and monitoring |
| `docs/12_TROUBLESHOOTING.md` | What to do when something breaks, restore, rebuild the server |
| `docs/adr/` | Big decisions and why |
| `docs/06_TESTING_AND_QUALITY.md`, `docs/17_PRODUCTION_REVIEW.md` | What CI proves; load numbers and what the reviews found |
| `docs/15_META_CHANNELS.md`, `docs/16_META_APP_REVIEW.md` | WhatsApp, Messenger, Instagram and Meta ads; the text for Meta's review |
| `docs/11_ORDER_LIFECYCLE.md` | Order statuses, money, refusal, return, exchange |
| `docs/13_DEVELOPER_GUIDE.md` | Public API, webhooks and MCP for developers; working on this repo (one command per app) |
| `plans/handoffs/PLAN_*.md` | Long work in progress only; every open item is in `docs/07` "Open work" |
