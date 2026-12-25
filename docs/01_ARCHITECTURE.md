# 01. System Architecture & Technical Decisions

> The diagram below is the target for large scale. What runs today is in "Built today" right after it;
> the live details are in `07_CURRENT_STATE.md` and `10_SERVER_ACCESS.md`.

---

## 1. High-Level Architecture Overview

The platform is designed as an enterprise-grade **Pure Headless Multi-Tenant E-Commerce Ecosystem** capable of scaling to millions of concurrent shoppers and thousands of merchants.

```mermaid
flowchart TD
    subgraph ClientTier ["Client Tier (Bespoke Storefronts & Dashboards)"]
        StoreA["Merchant A Custom Storefront (Next.js / Bespoke)"]
        StoreB["Merchant B Custom Storefront (Next.js / 3D WebGL)"]
        AdminDashboard["Merchant Admin Dashboard (React + Vite + TypeScript)"]
    end

    subgraph EdgeLayer ["Edge & CDN Layer (Cloudflare)"]
        CF["Cloudflare for SaaS\n(Edge SSL, Static Assets Caching, DDoS Protection)"]
    end

    subgraph CoreBackend ["Core Platform Engine (Go / Golang)"]
        Gateway["High-Throughput API Gateway (Chi / Fiber)"]
        StorefrontService["Storefront Service (Catalog, Cart, Checkout)"]
        AdminService["Merchant Admin Service (Products, Orders, Settings)"]
        LedgerService["Financial & Accounting Ledger Service"]
        RealtimeCentrifugo["Real-Time Engine (Centrifugo / SSE Server)"]
        WorkerPool["Background Workers (Asynq / Redis Streams)"]
    end

    subgraph MemoryTier ["In-Memory Data Tier (Redis Cluster)"]
        RedisInv["Atomic Inventory (Lua Scripts - 0.2ms latency)"]
        RedisSessions["Session Cache & Rate Limiting"]
        RedisQueues["Job Queues & Event Streaming"]
    end

    subgraph PersistenceTier ["Relational Database Tier (PostgreSQL)"]
        PostgresDB[("PostgreSQL 16+\n(Multi-Tenant Schema / RLS, Immutable Ledger)")]
    end

    StoreA --> CF --> Gateway
    StoreB --> CF --> Gateway
    AdminDashboard --> Gateway

    Gateway --> StorefrontService
    Gateway --> AdminService
    AdminService --> LedgerService

    StorefrontService --> RedisInv
    StorefrontService --> RedisSessions
    StorefrontService --> PostgresDB

    AdminService --> PostgresDB
    AdminService --> RedisQueues
    RedisQueues --> WorkerPool
    WorkerPool --> RealtimeCentrifugo
    RealtimeCentrifugo -->|Live SSE Alert| AdminDashboard
```

### Built today (checked 2026-12-07)

One server runs every part as its own service, so each can move to its own server later:

```mermaid
flowchart LR
    Browser["Dashboard, store, intro site
(browsers)"] --> Nginx["nginx
(TLS, headers, rate limit)"]
    Phone["CoCo Pay phone"] --> Nginx
    OwnSite["Merchant's own site
(X-Store-Key)"] --> Nginx
    Nginx -->|/api/, /pay/| API["coco-api (Go, chi)"]
    Nginx -->|static files| Web["Built web apps"]
    API --> PG[("PostgreSQL 18
row-level security")]
    API --> Redis[("Redis 8
rate limits, codes")]
    API --> R2[("Cloudflare R2
images")]
    Worker["coco-worker
timers, outboxes, matching"] --> PG
    Worker -->|send| Done["coco-done
WhatsApp"]
    Done -->|replies stream| Redis
    Redis --> Worker
    Worker -->|webhooks, carriers, ads| Outside["Outside services"]
    Redis -->|live events, per store| API
    API -->|SSE live events| Browser
```


| Target in the diagram | Built today |
| --- | --- |
| Storefronts on the Storefront API | One platform store (`apps/storefront`) for every merchant at `<slug>.cocoorders.com` (2026-12-09; was `cocoorders.com/store/<slug>`); any other site connects with store keys (`X-Store-Key`, allowed addresses) |
| Cloudflare edge | In front since 2026-12-20 (`10_SERVER_ACCESS.md`), except merchants' own domains, which reach nginx directly. Product images are in Cloudflare R2 |
| API gateway (Go) | `coco-api` with chi, behind nginx (rate limits, uploads, SSE) |
| Storefront, admin and ledger services | Packages in one Go binary with clear boundaries (`services/api/internal/*`); the money ledger is per order, in piasters |
| Real-time engine (Centrifugo) | SSE from the API itself, fed by a Redis stream per store (written after commit, about a day kept for catch-up) and Redis publish; each API server subscribes only to the stores connected to it (`internal/events`) |
| Background workers (Asynq, Redis Streams) | `coco-worker` with timers over PostgreSQL rows and an outbox; a message from Meta, a reply and an order message wake it at once through Redis (`events.Wake`), the timers are the safety net |
| Redis atomic inventory (Lua) | Stock held in PostgreSQL with row locks (see ADR-005) |
| Redis sessions and rate limits | Stateless JWT (30 days, `JWT_TTL`; the dashboard renews it every 6 hours and on start, kept in an HttpOnly cookie); rate limits and pending sign-ups and resets in Redis (counted in memory while Redis is down) |
| PostgreSQL with RLS | PostgreSQL 18, every tenant table with forced row-level security |
| WhatsApp | CoCo Done (ADR-006) |
| Meta (official WhatsApp, Messenger, Instagram, ads) | `internal/metachannels`: signed webhook into `meta_inbound`, the worker processes it and sends through outboxes with CoCo's system token (`15_META_CHANNELS.md`) |
| Platform subscription | `internal/billing` with EasyKash (signed callback, a payment counted once); CoCo's own admin panel `internal/platformadmin` |

---

## Scale principle (binding, confirmed by the owner 2026-11-24)

The platform is designed for large scale from day one, so that growth only ever needs more or bigger servers, never a rewrite. Every backend part is built so it can scale out:
- **Stateless services:** API and workers keep no session or state in memory; any request can go to any server, so adding servers behind the load balancer is enough.
- **Data ready to grow:** every table carries `tenant_id`, indexes and keys are chosen for large volumes, money is stored as integer piasters, and heavy reads go to read replicas and caches.
- **Work off the request path:** messages, ad events, shipping updates, imports and reports run in background queues that scale by adding workers.
- **Files and static content outside the servers:** images and files live in object storage behind a CDN.
- **Clear module boundaries:** each module talks to the others through defined interfaces, so a busy module can later move to its own servers without changing the rest.
- **Measured, not assumed:** load tests and monitoring show which part to scale next.

### What is kept, where and for how long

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

### Starting on one server

The platform starts on a single server. The API, the queue workers, PostgreSQL and Redis run there as separate services, so each one can later move to its own server without code changes (usual order: database first, then more API and worker servers, then database read replicas). Two things are required even with one server, from the first day in production:
- **Off-server backups:** automatic database and file backups stored outside the server, with a tested restore, so losing the server never loses data.
- **Basic monitoring and alerts:** an alert when the server is down, slow, or running out of disk or memory, because with one server any outage stops the whole platform.

The components in the ADRs below (Redis, queues, the real-time engine, the ledger) stay part of the design. "Built today" above shows which ones are built; the rest are added when load tests show the need.

## 2. Core Architectural Decisions (ADRs)

ADR-001 to ADR-006 are below; later ones (modular monolith, order engine, money in piasters, deploy
through merged pull requests) are in `adr/`.

### ADR-001: Backend Technology Selection
* **Status:** confirmed by the owner (2026-11-24). CoCo Orders is an independent project; decisions are never taken from any other project.
* **Decision:** Go (Golang) as the primary backend language.
* **Justification:** Single static binary deployment, negligible RAM consumption (30–60 MB vs 1–2 GB in Node/Java), native Concurrency via lightweight Goroutines (2KB per connection), and extreme CPU efficiency for raw JSON serialization and network I/O.

### ADR-002: Frontend Architecture for Merchant Dashboard
* **Decision:** React 18/19 with Vite, TypeScript, and Tailwind CSS + shadcn/ui.
* **Justification:** Single-Page Application (SPA) model is optimal for data-dense admin workflows. Vite ensures sub-second Hot Module Replacement (HMR). TypeScript guarantees type-safety across financial metrics and product definitions.

### ADR-003: Storefront Isolation (Pure Headless Strategy)
* **Decision:** Storefronts are 100% decoupled from the backend and from each other.
* **Justification:** Merchants have complete creative freedom (3D Canvas, WebGL, custom video feeds). High traffic on one store (e.g. Black Friday) has zero blast radius on other merchants.
* **Update 2026-11-25 (owner):** CoCo Orders is both the system and the store. There are no ready-made or automatic themes: each merchant's store style is made by hand by the CoCo Orders team on request, on top of the central API. Store orders carry the ad source automatically from the store's tracking. This replaces the starter-store note below.
* **Update 2026-11-26 (owner):** CoCo Orders' main store is the owner's store in `apps/storefront`. Ready-made themes return: the 144 themes in `themes-bundle/` were bought with permission and become CoCo Orders store themes, each one a design on top of the same storefront API (a merchant picks a theme; hand-made designs stay available on request).
* **Now (2026-11-27):** every merchant's store is the one platform store at `<slug>.cocoorders.com` (2026-12-09; was `cocoorders.com/store/<slug>`) (replaces the 2026-11-24 "starter store" note). Merchants will shape it through themes they can fully edit (Liquid), and any own site connects with store keys.

### ADR-006: WhatsApp service (CoCo Done)
* **Status:** confirmed by the owner (2026-11-25).
* **Decision:** a separate Go service `coco-done` built on whatsmeow (WhatsApp Web multi-device protocol, no browser). It holds every store's session, sends with anti-ban pacing and publishes replies to a Redis stream; the API decides what to send and what a reply means.
* **Justification:** same language as the backend, a few MB per session so thousands fit on one server, sessions stored in PostgreSQL. Unofficial access can still get a number banned, so it is built so a store can later move to the official WhatsApp Cloud API without changing the API.

### ADR-004: Financial Ledger & Accounting System
* **Decision:** Immutable Double-Entry Bookkeeping in PostgreSQL.
* **Justification:** Financial balances are calculated from immutable debit/credit entries, avoiding floating-point bugs and race conditions (`UPDATE balance = balance + x`).
* **Today:** each order has an append-only money ledger in integer piasters (`order_money_ledger`); payment status and amounts are computed from it. A store-wide double-entry ledger and financial reports are not built yet.

### ADR-005: Concurrency & Overselling Prevention
* **Decision:** In-Memory Atomic Inventory Decrementing using Redis and Lua Scripting.
* **Justification:** Redis executes Lua scripts atomically on a single thread in sub-millisecond time, preventing overselling without locking relational database rows.
* **Today:** stock is held and released inside the order's PostgreSQL transaction with row locks (`catalog/stock_tx.go`), which is correct at current volumes. The Redis reservation stays the plan for flash-sale load, once load tests show it is needed.

## Database timeouts (C3, 2026-12-10)

Every connection of the API and the worker (`db.OpenPool`) has `statement_timeout` 60 s,
`idle_in_transaction_session_timeout` 60 s and `lock_timeout` 15 s unless the address sets them: a stuck
query or a transaction left open never holds a connection and its locks. Migrations lift them on their
own connection while they run, but each waits for a busy table only 3 s at a time (6 tries, `db.applyUp`):
a waiting change would hold every request to that table behind it.

## No downtime (2026-12-21)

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
