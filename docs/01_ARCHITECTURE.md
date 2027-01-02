# 01. Architecture

What runs today, checked against the code and the server on 2026-12-25. Addresses and operations:
`07_CURRENT_STATE.md`, `10_SERVER_ACCESS.md`. Each package and folder: `PROJECT_MAP.md`.

## 1. The parts

```mermaid
flowchart LR
    Browser["Dashboard, stores, intro site"] --> CF["Cloudflare"]
    CF --> Nginx["nginx: TLS, headers, limits"]
    Phone["CoCo Pay phone"] --> CF
    Nginx -->|"pay.cocoorders.com"| Pay["coco-pay x2 (Go, own user and database)"]
    API -->|"payments, through nginx"| Pay
    Pay -->|"signed message: paid"| API
    Own["Merchant's own domain"] --> Nginx
    Nginx -->|"/api/, /pay/"| API["coco-api x2 (Go, chi)"]
    Nginx -->|files| Web["Built web apps"]
    API --> PG[("PostgreSQL 18, row-level security")]
    API --> Redis[("Redis 8")]
    API --> R2[("Cloudflare R2, pictures")]
    Worker["coco-worker x2"] --> PG
    Redis -->|"wake-ups"| Worker
    Worker --> Outside["Meta, shipping companies, ad platforms, webhooks, email"]
    API -->|"live events (SSE)"| Browser
```

| Part | What it is |
| --- | --- |
| Dashboard | `apps/admin-dashboard`: React, Vite, TypeScript, Tailwind. The platform's own panel is a second page of the same build |
| Store | `apps/storefront`: one build for every merchant, at `<slug>.cocoorders.com` or the merchant's domain. A merchant's own site connects with store keys (`X-Store-Key`, allowed addresses) and `apps/coco-js` |
| API | `services/api/cmd/api`: one Go program, two copies behind nginx. Areas are packages with clear borders (`internal/*`) |
| Worker | `services/api/cmd/worker`: two copies, each job runs in one at a time (`db.Exclusive`). Timers over rows in PostgreSQL plus outboxes; a message or an order wakes it at once through Redis (`events.Wake`), the timers are the safety net |
| Database | PostgreSQL 18, every tenant table under forced row-level security |
| Redis | Rate limits, sign-up and reset codes, live event streams, store versions, wake-ups. While it is down the limits are counted in memory and the pages keep working |
| Live updates | Server-sent events from the API, fed by a Redis stream per store written after the commit, kept about a day so a page that was away catches up (`internal/events`) |
| Pictures | Cloudflare R2 behind `images.cocoorders.com`, WebP in two sizes made in the browser |
| Sign-in | A signed token (30 days, renewed every 6 hours) in an HttpOnly cookie; no session on a server |
| Money | Whole piasters; one append-only ledger per order (`order_money_ledger`), every status and amount is computed from it |
| Stock | Held and released inside the order's own transaction with row locks (`catalog/stock_tx.go`) |
| Meta | `internal/metachannels`: signed webhook into `meta_inbound`, the worker files it and answers through outboxes (`15_META_CHANNELS.md`) |
| Subscription | `internal/billing` with EasyKash (signed answer, a payment counted once); the panel's API is `internal/platformadmin` |

## 2. Built to grow (owner, 2026-11-24)

Growth needs more or bigger servers, never a rewrite:
- The API and the worker keep no state of their own, so more copies are enough.
- Every table carries `tenant_id`; indexes and keys are chosen for large stores.
- Messages, ad events, shipping updates and webhooks run off the request path.
- Pictures live outside the servers.
- Measured, not assumed: load test numbers in `17_PRODUCTION_REVIEW.md`.

The usual order of moving out: the database first, then more API and worker servers, then read copies of the database.

## 3. What is kept, where and for how long

Orders, stock in a cart or checkout, payments and permissions are never answered from a kept copy: they are read from PostgreSQL each time.

| Place | What | How long | Dropped when |
| --- | --- | --- | --- |
| Browser and Cloudflare | Built files (`/assets/*`, names carry a hash) | 1 year | the next build has other names |
| Browser | Page HTML | asked again each time (`no-cache`) | a deploy |
| Browser | Every API answer, unless listed here | not kept (`no-store`, set once in `cmd/api/main.go`) | |
| Browser, shared caches | Public catalog (`storefront/httpcache.go`) | asked again each time with its ETag (304 when unchanged); a shared cache up to its `s-maxage` | the content changes |
| Browser, shared caches | Sitemaps, theme and AI guides 1 hour; product feed 5 minutes | as said | time |
| Cloudflare R2 | Product images | 1 year | a new image has a new name |
| Dashboard memory and tab storage | Last answer of each screen (`lib/last-seen.ts`) | the visit, per member and build | a live event of its areas, sign-out |
| Store page memory | Settings, categories, products (`coco/store-data.ts`) | the visit | a live event, or every 2 minutes without a connection |
| API memory | Store's public catalog and settings (`storefront/cache.go`) | 1 minute at most; 10 seconds while Redis is down | the store's version in Redis grows |
| API memory | Store key and address (`storekeys`) | 30 seconds | time |
| API memory | Home and store reports (`reports/handler.go`); never the money or profit report | 20 seconds at most; not kept while Redis is down | the store's version in Redis grows |
| API memory | A store's usual number of orders (`orders/flood.go`) | 10 minutes | time |
| Redis | Rate limits, sign-up codes, live event streams, store versions | their own expiry | expiry |

## 4. Database timeouts

Every connection of the API and the worker (`db.OpenPool`) has `statement_timeout` 60 s,
`idle_in_transaction_session_timeout` 60 s and `lock_timeout` 15 s unless the address sets them: a stuck
query or a transaction left open never holds a connection and its locks. Migrations lift them on their
own connection while they run, but each waits for a busy table only 3 s at a time (6 tries, `db.applyUp`):
a waiting change would hold every request to that table behind it.

## 5. No downtime

What keeps a deploy, a restart or a reload unnoticed, proved by `no-downtime.yml` (steady requests, saves and
a live stream on two APIs and nginx while they restart; any failed request or missed change fails it):

- Two APIs behind nginx, restarted one after the other; nginx tries the other one for a request the first
  refuses, and never bans a restarting one (`max_fails=0`).
- A stopping API takes no new request and finishes the running ones (up to 25 s, `cmd/api/serve.go`). Its live
  streams end at once; the dashboards reconnect to the other API with their last event id and miss nothing.
- A stopping worker starts no new job and finishes the running one (up to 25 s, `cmd/worker/gate.go`); the
  other copy takes over.
- Migrations only add, so the old API keeps working beside the new schema. Page folders switch in one step,
  after both APIs are new.

What one server cannot cover: the machine itself, its network, PostgreSQL, Redis and nginx have one copy each.
A restart of one of them is a few seconds of errors, a reboot about a minute; losing the machine means
restoring the last hourly backup elsewhere. Options and their cost: `10_SERVER_ACCESS.md` "Single points of failure".

## 6. Decisions

Each later decision has its own page in `adr/`.

| Decision | Why |
| --- | --- |
| Go for the server (owner, 2026-11-24) | One small program, little memory, fast |
| React and Vite for the dashboard | Data-heavy screens in one page |
| One store build for every merchant, shaped by designs (Liquid pages, written with AI tools or by the platform's team) | A store needs no server of its own; a design cannot touch prices, stock or orders |
| Stock in PostgreSQL, not in Redis | Correct with the order in one transaction; a reservation in Redis only if a load test ever asks for it |
| A ledger per order, not a double-entry ledger for the store | Every order and report figure comes from it; collections and carrier accounts have their own movements |
| WhatsApp by Meta's official way only (owner, 2026-12-08) | CoCo Done (`services/coco-done`, WhatsApp Web) is parked: code kept, off |
