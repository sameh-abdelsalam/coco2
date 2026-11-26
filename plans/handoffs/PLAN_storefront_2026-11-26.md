# Plan: the central API for stores (any store, any language, fully connected)

Owner's request (2026-11-26): koko's base is a complete store for every merchant, built on one
central API, so that any store, written in any language, works on the platform and is fully
connected to it (orders, abandoned carts, ads, customers, payment, shipping). This plan covers all
of it, in order. It follows ADR-003 (pure headless) and the starter-store note in
`docs/01_ARCHITECTURE.md`.

## The idea in one paragraph

koko is the one "kitchen": products, stock, carts, orders, customers, payment, shipping, WhatsApp
confirmation and ad tracking all live in the API. A store (koko's own store, a bespoke Next.js
site, PHP, WordPress, a mobile app) is only a "front": it asks the API and shows the answer. It
talks over HTTPS with JSON, which every language understands, and identifies itself with a key.
Because the cart, the checkout and the events go through the API, abandoned carts, ad tracking and
the whole order flow work for every store without any extra work on the store's side.

## Where things stand (checked 2026-11-26)

- Live on the server: the API (Go), PostgreSQL, Redis, the worker, Koko Done (WhatsApp) and the
  dashboard. The admin side (`/api/v1/admin/*`) is complete: catalog, customers, discounts,
  orders with the full flow, transfers, returns, collections, damaged goods, team, settings.
- Storefront API (`/api/v1/storefront/*`): only described in `04_API_CONTRACTS.md` section 4; no
  code. No store can send an order or a cart today.
- Tables that already exist and will be reused: `tenants` (with a unique `slug`),
  `abandoned_carts`, `tracking_events`, `idempotency_keys`, orders and everything around them.
- Store keys and custom domains: a screen in Settings only, nothing behind it.
- No storefront app exists (the repo has `apps/admin-dashboard` and `apps/koko-pay`).
- Abandoned cart recovery settings live in the browser only (`recoverySettingsStore`).
- Ads center: screens and settings ready; no real event is received or sent.

## Rules for this work

- One API for every store. koko's own store uses exactly the same public routes as any external
  store; it has no private shortcut. This is what proves the API is complete.
- The storefront API reuses the order engine on the server: a store order goes through the same
  code as a dashboard order (stock, ledger, confirmation, transfers, numbers, activity log).
  No second copy of any rule.
- Every store request is scoped to one tenant by its key or host; row-level security stays forced.
- Public routes never return private data (purchase cost, other customers, internal notes,
  employee names). A separate response type per route makes this explicit.
- Money in piasters, `Idempotency-Key` on every write, pagination on every list.
- Scale principle: stateless handlers, catalog answers cacheable (ETag and short cache headers,
  ready for a CDN), stock decrement atomic, heavy work (ad events, webhooks, messages) through the
  outbox and the worker.
- Arabic error messages in the same style as the admin API, with field keys.
- Docs in the same change: `04_API_CONTRACTS.md` for every route, `03_DATABASE_SCHEMA.md` for
  every table, `07_CURRENT_STATE.md` for the real state, `BACKEND_PROGRESS_LOG.md` for what was
  verified. The dashboard look stays frozen; new screens follow `CLAUDE.md`.
- Owner's yes before every deploy to the server. Backups off the server and alerts must exist
  before the first real store takes real orders (phase S0).

## Phases

### S0. Safety before real customers (required before S2 goes live)
- Off-server database backups every night with a tested restore (written steps, one real restore).
- Basic monitoring with alerts: API down, slow answers, disk, memory, failed worker jobs.
- Rate limits per store key and per address on public routes (nginx already limits per address).

### S1. Store keys and how a store is recognized
- Table `store_keys`: public key (`pk_live_...`, safe in a browser: read the catalog, make carts
  and orders) and secret key (`sk_live_...`, for a store's own server only: also read order
  details and receive webhooks). Keys are stored hashed; the secret is shown once; keys can be
  rotated and revoked. New record letters for the numbering system if a number is shown (agree with
  the owner first, `CLAUDE.md` Numbering).
- Recognition, in this order: `X-Store-Key` header, then the request host (custom domain or
  `kokoorders.online/<slug>`). A middleware puts the tenant on the request, like the admin auth does.
- Allowed origins per store (CORS): the store's domains only, so a key copied to another site is
  refused by browsers.
- Dashboard: Settings > ربط المتجر: show and copy the public key, create or rotate the secret key,
  allowed domains, and a "test connection" button.

### S2. Core storefront routes (the "door")
- `GET /storefront/config`: name, logo, announcement, contact and social links, style, active
  payment methods (with wallet numbers and deposit rule), active shipping methods with prices per
  governorate and area, free-shipping threshold, policies.
- `GET /storefront/categories`, `GET /storefront/products` (search, category, sort, page),
  `GET /storefront/products/{slug-or-id}`: published products only, sale price, variants, stock
  as "available / low / out" (never the exact purchase cost).
- Cart on the server: `POST /storefront/carts`, `GET/PATCH /storefront/carts/{id}` (items,
  governorate, area, coupon). The answer always carries the computed totals (products, discount,
  shipping, cash-on-delivery fee, deposit, total) from the same functions the dashboard uses.
- `POST /storefront/carts/{id}/checkout`: customer name, phone (`isEgyptMobile` rules), address,
  payment method; atomic stock decrement; creates the order with `channel: store` and its ad
  source; starts WhatsApp confirmation or the transfer timer; answers with the order number and
  what the customer must do next (wait for WhatsApp, or transfer X to number Y).
- `GET /storefront/orders/{number}?phone=...`: order tracking for the customer (status in plain
  words, no internal data). `POST /storefront/orders/{number}/transfer-reference`.
- SSE `order.created` reaches the dashboard, so a store order appears live with its notification.
- Tests: a full order from an empty cart to a confirmed order on a real database; a second tenant
  can never see the first one's products or orders; stock never goes below zero under parallel
  checkouts.

### S3. koko's own store (the starter store)
- New app `apps/storefront` (Next.js, server-rendered for speed and search engines), one fixed
  theme as agreed in ADR-003, served at `kokoorders.online/<slug>` and on custom domains.
- Pages: home, category, product, cart, checkout, order done (with transfer steps when needed),
  track my order, policies. Arabic, right to left, fast on weak mobile networks.
- Uses only the public routes of S2 through the S6 SDK (or a thin client until S6 exists).
- The dashboard's store settings (name, logo, announcement, policies, store on/off, style font,
  corners and buttons) change the store live.
- Deploy: a new service behind nginx; the deploy script builds it with the API and dashboard.

### S4. Abandoned carts and recovery
- A cart becomes "abandoned" when it has a phone number and no order after a wait set by the
  merchant (worker job). It fills `abandoned_carts` with the items and value.
- Recovery settings move to the API (`GET/PUT /admin/abandoned-carts/settings`, already in the
  contract), replacing the browser-only store.
- The worker sends the recovery WhatsApp message through Koko Done with a link that reopens the
  same cart; a cart that turns into an order is marked "recovered after WhatsApp" or "recovered
  on its own", which the dashboard page already shows.

### S5. Ads and tracking through the API
- The store sends events to `POST /storefront/events`: page view, product view, add to cart,
  begin checkout, purchase, each with one event id (no double counting) and the visit's source
  (UTM, click ids such as fbclid, ttclid, gclid).
- The order keeps its ad source automatically (already a field on orders).
- The worker sends each event from the server to Meta, TikTok, Google and Snapchat with the keys
  saved in Settings > تتبع الإعلانات, keeps a success or failure log with retries, and shows it in
  the dashboard's "recent events".
- Quality signals: confirmed, paid online and delivered are sent only when the order really
  reaches that status (from the order engine), as `09_ADS_CENTER_NEXT_PHASE.md` requires.
- Then, in this order: performance per campaign, short links with click counts, product feeds for
  Meta, TikTok and Google, the weekly report.

### S6. Make any store easy to connect
- OpenAPI file for every public route, generated from the code and checked in CI, so a developer
  in any language can generate a client in minutes.
- Developer guide in Arabic and English: keys, a full order in five calls, errors, limits,
  webhooks, with copy-ready examples (curl, JavaScript, PHP).
- `koko.js`: one script line for any website. It records the visit source, sends the events of
  S5, and offers ready helpers (add to cart, checkout). A small npm package for JavaScript stores.
- Webhooks out (secret key stores): order created, status changed, payment confirmed, stock
  changed; signed with the secret, retried by the worker, with a delivery log in the dashboard.
- Customer accounts for stores that want them: sign-in by phone with a code on WhatsApp, past
  orders, saved addresses.

### S7. Custom domains
- The merchant adds a domain in Settings (the CNAME card already exists); the server checks it,
  issues a certificate automatically and routes it to the store. Works for koko's store and for
  allowed origins of an external store.

### S8. Ready plugins (after S6 is stable)
- WooCommerce plugin, then a Shopify app: send their orders and carts into koko so they go through
  confirmation, transfers, shipping and returns, and keep stock in step.

## Order and dependencies

S0 and S1 first (S0 must be finished before any real store goes live). S2 needs S1. S3 needs S2.
S4 and S5 need S2 and can run side by side. S6 needs S2 to S5 to be stable. S7 can start after S3.
S8 is last.

## Decisions for the owner

1. The starter store's technology: Next.js (recommended: fast pages and search engines) or a
   lighter static build.
2. Whether external stores pay or have limits (number of orders, requests) per plan.
3. Abandoned cart wait time default (suggested: 30 minutes) and whether one or two recovery
   messages are sent.
4. Which ad platforms are sent from the server first (suggested: Meta, then TikTok).
5. Whether customer accounts (S6) are needed at launch or later.

## Not in this plan

- Hand-made store designs per merchant (the koko team builds them on top of this same API).
- Payment gateways for cards (the current payment methods are cash on delivery and wallet
  transfers).
- Anything copied from other platforms' themes; koko's store has its own design.
