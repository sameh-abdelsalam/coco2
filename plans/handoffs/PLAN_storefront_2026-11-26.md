# Plan: the central API for stores (any store, any language, fully connected)

> **Status (2026-11-30):** Paused; continue only when the owner asks. S1, S1b, S2, S3, S4 (abandoned carts), S5 (ads and tracking), S6 (koko.js, OpenAPI, developer guide, webhooks; customer accounts postponed), S7 (custom domains with 301 moves) and S3c (the MCP server; draft and version history left) are live, and the themes core of S3b. The bought themes were dropped by the owner (2026-11-28): koko's own fixed Liquid template, made from the current store home, replaces them. Next: that template, S3c, S6 to S8; S0 (backups, alerts, limits) at the end.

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

### S0. Safety before real customers (moved to the end by the owner, 2026-11-26)
- Owner's order: done last, after the other phases, but still before a real store takes real
  orders (remind the owner before going live, `CLAUDE.md`).
- Off-server database backups every night to Cloudflare R2 (owner's choice, 2026-11-26; the owner
  creates the account, the bucket and an API token, saved only in `.access/r2.env`), with a
  tested restore (written steps, one real restore).
- Basic monitoring with alerts: API down, slow answers, disk, memory, failed worker jobs.
- Rate limits per store key and per address on public routes (nginx already limits per address).

### S1. Store keys and how a store is recognized
- Table `store_keys`: public key (`pk_live_...`, safe in a browser: read the catalog, make carts
  and orders) and secret key (`sk_live_...`, for a store's own server only: also read order
  details and receive webhooks). Keys are stored hashed; the secret is shown once; keys can be
  rotated and revoked. New record letters for the numbering system if a number is shown (agree with
  the owner first, `CLAUDE.md` Numbering).
- Recognition by the `X-Store-Key` header; a middleware puts the tenant on the request, like the
  admin auth does. (Done 2026-11-26. Recognition by the request host moved to S7, when domains
  point to koko; until then koko's own store sends its public key too.)
- Allowed origins per store (CORS): the store's domains only, so a key copied to another site is
  refused by browsers.
- Dashboard: Settings > ربط المتجر: show and copy the public key, create or rotate the secret key,
  allowed domains, and a "test connection" button.

### S1b. Product and category images in object storage (found 2026-11-26; done 2026-11-26)
- As built: the browser makes the sizes (1600 px and 480 px, WebP, JPEG fallback) and the API
  only checks and stores them (no image processing on the servers); the store logo uses it too.
  Still to do: a custom image domain (for example images.kokoorders.online) instead of the
  r2.dev address before stores go live, and deleting files of removed products (later).
- Today the dashboard keeps a picked image as a temporary browser link (`URL.createObjectURL`,
  a `blob:` address), so the saved image is lost on reload and never reaches another device or a
  store. Stores cannot show products without this.
- Upload route (`POST /admin/uploads`, JPG, PNG or WebP within `src/lib/images.ts` limits): the
  API checks the file, makes web sizes (WebP), and stores them in Cloudflare R2 (owner's account,
  a public bucket separate from `koko-backups`), under `<tenant>/<id>-<size>.webp`.
- Images are served from a koko image address on a CDN (R2 public bucket or a Cloudflare custom
  domain), cached for a year; the database keeps only the address.
- Dashboard: `ImagePicker`, `ProductImagesStep` and the category image upload first and save the
  returned address (upload progress with `DotsSpinner`, errors under the field).

### S2. Core storefront routes (the "door") (done 2026-11-26, `internal/storefront`)
- As built: as below, with the customer's ad source left for S5 (orders say "بدون إعلان" for now)
  and customer accounts postponed (owner decision 5).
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
- Status (2026-11-27): the store reads and orders only through the S2 routes (`src/koko/`,
  `src/services/`, `src/components/cart|product|order/`); PocketBase and Gemini removed. One build
  serves every merchant (owner decision 7 below): it reads the store's link name from
  `kokoorders.online/store/<slug>/`, gets the store's public key from `GET /api/v1/stores/{slug}`
  and keeps cart and last order per store in the browser. Still open: HTML titles for search
  engines, the store style settings, and turning the fixed BigBoyz home sections into data (S3b).
- The store is `apps/storefront` (owner, 2026-11-26): the owner's existing store, copied from
  `D:/EGY-ORDER/website` (React 19, Vite, Tailwind 4; the BigBoyz RC store). It is the platform's
  default store for every merchant (owner, 2026-11-27), served at `kokoorders.online/store/<slug>`
  and later on custom domains (S7).
- `kokoorders.online/` is koko's own intro page (owner, 2026-11-27): for now a very simple static
  page (`apps/landing/index.html`: what koko offers, "plans announced soon", sign-up link to
  `dashboard.kokoorders.online/?signup=1`). A full marketing page with plans is a later piece,
  built only when the owner asks.
- As copied it talks to PocketBase on another server (`src/services/pocketbase.ts`, a fixed
  address) and carries an unused Gemini dependency. S3 replaces every file in `src/services/`
  with calls to the S2 public routes, removes PocketBase and Gemini, and turns the BigBoyz RC
  texts and images into the store's own data from `GET /storefront/config` and the catalog.
  22 type errors from the original remain (`npx tsc --noEmit`) and go away with that rewrite.
- It is a single-page app: for search engines, the server answers each product and category link
  with its title, description and image in the HTML (or the app moves to server rendering later).
- Pages: home, category, product, cart, checkout, order done (with transfer steps when needed),
  track my order, policies. Arabic, right to left, fast on weak networks.
- Uses only the public routes of S2 through the S6 SDK (or a thin client until S6 exists).
- Its Vodafone font files are kept out of git (licensed); the owner confirmed the licence on
  2026-11-27, and the deploy copies them from the local checkout.
- The dashboard's store settings (name, logo, announcement, policies, store on/off, style font,
  corners and buttons) change the store live.
- Deploy: `bash deploy/deploy-storefront.sh` builds the store once (base `/store/`) and uploads it
  with the intro page to `/var/www/koko/web` (nginx: `/` intro, `/store/` the store, `/api/` and
  `/pay/` unchanged). Store links are `kokoorders.online/store/<slug>` (sign-up and migration
  `0025`); sign-up refuses reserved names (assets, images, fonts, api, pay, admin, dashboard, ...).
  The API accepts browser calls from `STORE_HOST` (default kokoorders.online) for every store.

### S3b. Themes (owner, 2026-11-26)
- The 144 themes in `themes-bundle/` (bought with permission) become koko store themes. Each
  theme is a design over the same storefront API: the theme reads the store, products and cart
  from S2, so every theme gets orders, abandoned carts and ads with no extra work.
- The store app gets a theme layer: colors, fonts, header and home sections come from the chosen
  theme's settings (`themeSettings`, `homeSections` in each theme folder), saved per store.
- Dashboard: Settings > ستايل المتجر lists the themes with their preview image; picking one
  applies it to the store at once.
- Start with a handful of themes to prove the layer, then add the rest in batches.
- Decisions (owner, 2026-11-27):
  - Themes render on the server: the Go API renders the Liquid home sections with the store's data
    and returns ready HTML, so stores open fast and search engines read the products. The same
    parser checks templates for S3c.
  - Only the home page comes from the theme. Product, category, cart and checkout pages are the
    platform's own pages, dressed in the theme's colors and fonts; checkout stays fixed and safe.
  - First batch: 5 themes picked by Claude Code from different categories, to prove the layer;
    the rest follow in batches.
  - The themes' images are hosted on another platform's servers (files.easy-orders.net): every
    image is copied to koko's Cloudflare R2 and every trace of the other platform is removed
    before a theme is offered.

### The three ways a merchant shapes their store (owner, 2026-11-27)
1. **A ready theme (S3b):** pick one of the themes, then change only its settings, texts, images
   and logo (and the store details already in Settings > store). No moving or adding sections,
   no manual design editor (owner's decision).
2. **Their own AI tool through the koko MCP server (S3c):** any change to the look at all, up to a
   completely different theme (full freedom; data and money stay with the platform).
3. **A custom style made by the koko team on request:** the existing "store style" offer
   (Settings > ستايل المتجر, `StoreDesignOffer.tsx`, with a paid plan). The team builds it as a
   design document on the same store, so it keeps orders, carts and ads like any theme.

### S3c. Merchants edit their store with their own AI tool (owner, 2026-11-27)
- Why: on other Egyptian platforms a merchant needs a programmer to change the store's look. On
  koko the merchant changes it by talking to the AI tool they already use (ChatGPT, Claude,
  Gemini...). Owner's choice: rely on the merchant's own tool connected to their store; no AI
  assistant inside the dashboard for now (no AI cost on koko).
- Full freedom over the look (owner, 2026-11-27): the AI tool may change the whole theme and
  anything the merchant asks for in how the store looks: layout, pages, sections, cards, header,
  footer, colors, fonts, animations, texts, images. The only fixed parts are the data and the
  money: products, prices, stock, cart totals, checkout, orders and customers always come from the
  API and the platform's cart and checkout.
- How the freedom stays safe: the store's look is a design document per store made of pages,
  each page a list of sections, and each section a template plus its CSS and settings. Templates
  use one fixed template language with data bindings (Liquid, the format the bought themes in
  `themes-bundle/` already use): `{{ product.name }}`, `{{ product.price | money }}`, loops over a
  category's products, `{% add_to_cart product %}`. The AI can write any template and any CSS, so
  any design is possible, but a template can only show data through bindings (never change it),
  and buy buttons and checkout are platform blocks the template places, not code it writes.
- Scripts: no free JavaScript in templates at first (a prompt-injected or careless script could
  read the store's customers' checkout data). Interactivity comes from platform blocks (carousel,
  tabs, accordion, countdown, video, gallery) the template can place and style. Free scripts may
  come later inside a sandbox if real needs appear.
- Every saved template is parsed and checked (allowed tags, no scripts, size limits, every binding
  known) before it is saved; a failing one returns a clear message the AI tool can fix itself.
- The shared store build draws any store from its document, and the S3b themes are converted into
  the same format, so a merchant can start from a theme and let the AI change everything.
- A koko MCP server (the standard way AI tools connect to services): the merchant links it once
  from the dashboard (a sign-in that gives the tool access to that store only), then asks the tool
  in plain Arabic ("خلي المتجر أسود في دهبي وحط بانر العيد فوق"). Its tools read the design
  document, write and replace pages, sections, templates and CSS, upload images (S1b), list the
  store's products and categories (read only) for sections that show them, and return a preview
  link of the draft.
- Safety: the tools touch only the design document. Prices, stock, orders, customers and money
  have no tool. Every change lands in a draft with a preview link; the merchant publishes it, and
  every published version is kept so any earlier one can be restored in one click. A document is
  checked against its schema before it is saved, so a tool cannot break the store.
- Dashboard: Settings > ستايل المتجر shows the published design, the draft with its preview and
  publish buttons, the version history with "restore", and the "connect your AI tool" card. No
  manual section editor (owner, 2026-11-27): merchants without an AI tool use a ready theme's
  settings (way 1) or ask the koko team (way 3).
- The API stays one fixed, versioned contract (`/api/v1`, JSON over HTTPS) for every store; what a
  store is written in is free. Inside koko's hosted stores the template language is fixed (one
  format the AI tools learn once and the server can check); stores outside koko (S6) use any
  language against the same API.
- Needs S3 (shared store build at `kokoorders.online/store/<slug>`) and the S3b theme layer.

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
  reaches that status (from the order engine), as agreed with the owner.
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
- Customer accounts for stores that want them (postponed, owner decision 5): past orders and
  saved addresses; how the customer signs in is decided when this starts.

### S7. Custom domains
- The merchant adds a domain in Settings (the CNAME card already exists); the server checks it,
  issues a certificate automatically and routes it to the store. Works for koko's store and for
  allowed origins of an external store.
- With the shared store build, a custom domain is served by the same build: the server recognizes
  the store from the request host (a host-to-store lookup next to `GET /api/v1/stores/{slug}`),
  and the domain is added to that store's allowed addresses. DNS for kokoorders.online is on
  Cloudflare, which also suits subdomains (`<slug>.kokoorders.online`) if wanted later.

### S8. Ready plugins (after S6 is stable)
- WooCommerce plugin, then a Shopify app: send their orders and carts into koko so they go through
  confirmation, transfers, shipping and returns, and keep stock in step.

## Order and dependencies

S1 first, then S1b (images) before S2. S0 is done last (owner, 2026-11-26) but must be finished before any real store goes
live. S2 needs S1. S3 needs S2. S3b needs S3; S3c needs S3b.
S4 and S5 need S2 and can run side by side. S6 needs S2 to S5 to be stable. S7 can start after S3.
S8 is last.

## Owner decisions (2026-11-26)

1. The store: the owner's existing store in `apps/storefront` (see S3), not a new Next.js app.
2. Open: whether external stores pay or have limits (number of orders, requests) per plan.
3. Abandoned carts: the merchant sets the wait time and the recovery messages in the dashboard
   (S4 settings), nothing fixed by koko.
4. Ads: every platform Egyptian merchants use, all in S5: Meta (Facebook and Instagram), TikTok,
   Google (Ads and Analytics) and Snapchat.
5. Sign-in (changed by the owner the same day): sign-in by mobile number is postponed. Sign-in
   stays by email as it is today, and customer accounts on the stores stay in S6 (later).
6. Store design (2026-11-27): three ways only: a ready theme with its settings, texts and logo;
   the merchant's own AI tool (ChatGPT, Claude, Gemini...) through a koko MCP server (S3c); or a
   custom style made by the koko team on request. No AI assistant inside the dashboard and no
   manual section editor.
7. Store links (2026-11-27): the store in `apps/storefront` is the platform's default store for
   every merchant, one build for all, at `kokoorders.online/store/<slug>` (the link name chosen at
   sign-up). `kokoorders.online/` is koko's intro page (very simple for now; a full page with
   plans and sign-up later, when the owner asks).

## Not in this plan

- Building each hand-made store design (way 3) is the koko team's service work, not a phase here;
  this plan only makes sure such a design is a design document on the same store.
- Payment gateways for cards (the current payment methods are cash on delivery and wallet
  transfers).
- Themes without permission; only the bought `themes-bundle/` themes and the owner's own store.
- 2026-11-29: S3c MCP server, S6 (koko.js, OpenAPI, guide, webhooks) and S7 301 moves live (#47, #48, #41). Left: themes and S8 plugins (postponed by the owner), MCP draft and history, S0.
