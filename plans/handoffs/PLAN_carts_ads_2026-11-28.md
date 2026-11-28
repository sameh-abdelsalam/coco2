# Plan: abandoned carts and ad tracking, complete (2026-11-28)

> **Status:** Done 2026-11-28 (carts, ads and the themes core merged and deployed). Owner: build all of it, full
> freedom for the merchant (every feature can be turned on, off and edited), works with the central
> storefront API so every store and theme gets it with no extra work, no questions, push and merge
> when done. Replaces S4 and S5 of `PLAN_storefront_2026-11-26.md`.

## Principles

- One place does each job: the API decides, stores only call it. Any store or theme that uses the
  storefront API (koko's store, themes, an external store) gets carts and tracking automatically.
- Every feature has a switch and its own settings in the dashboard; defaults are safe (off for
  anything that sends to a customer or a platform).
- Platform keys are saved on the server and never sent back to the browser (the dashboard sees
  only "saved"). Customer data sent to platforms is hashed (SHA-256), as the platforms require.
- No event is counted twice: one event id shared by the browser pixel and the server sending.
- Quality signals are sent only when the order really reaches the status.
- Only open protocols, no paid middleman: Meta Conversions API, TikTok Events API, Snapchat
  Conversions API, Google Analytics 4 Measurement Protocol, plain HTTP from the Go worker.

## C. Abandoned carts

C1 Backend (`internal/storefront`, `internal/carts`, migration 0027)
- Carts keep the visit source (`attribution`), the furthest checkout step (`cart`, `details`,
  `shipping`, `payment`) and a private recovery token.
- Recovery settings (all editable): on/off, wait before a cart counts as abandoned (minutes), up to
  3 messages (each on/off, delay, text, optional discount code), quiet hours (no sending at night),
  skip customers with a low delivery rate (threshold), add a low-stock line, stop after an order.
- `{link}` in messages opens the same cart: `GET /storefront/carts/restore/{token}` returns the
  cart (items, name, phone, governorate) so the store fills it back.
- Each abandoned cart gets value, step, source, messages sent, and a score (value, the customer's
  delivery rate, visits) so the merchant calls the best ones first.
- `GET /admin/carts/stats?from&to`: abandoned, recovered by WhatsApp and on their own, rate,
  recovered amount, carts by step, most left products, by source and campaign, by governorate.

C2 Store and dashboard
- Store: name and phone saved to the cart as soon as the phone is valid; the step saved as the
  customer moves; `?cart=<token>` restores the cart and the checkout form.
- Dashboard: settings card with every option; table shows score, step and source; a report card
  (why customers leave, recovered amount).

## A. Ad tracking

A1 Backend (`internal/ads`, migration 0028)
- `POST /storefront/events`: PageView, ViewContent, AddToCart, InitiateCheckout, AddPaymentInfo,
  Purchase, with event id, page, source, browser ids (fbp, fbc, ttp, ScCid, gclid, client id).
- Source of a visit (utm fields and click ids) kept on the cart and saved on the order; the order
  source (meta, tiktok, google, snapchat, direct) is set from it.
- Outbox `ad_events`: one row per platform per event; the worker sends it with retries
  (backoff, at most 6 tries) and keeps the answer (sent, failed and why).
- Quality signals from the orders themselves (worker, idempotent by order and signal): order
  placed, confirmed, delivered, cancelled or refused; the purchase is reported at the moment the
  merchant picks (placed, confirmed or delivered); confirmed and online-paid as their own events.
- Settings on the server (keys hidden), per platform: on/off, pixel id, server key, test code,
  which events to send.
- Admin: recent events log, test event per platform, performance per platform and campaign
  (orders, confirmed, delivered, refused, revenue, spend, cost per delivered order, return on spend),
  ad spend per campaign and month, short campaign links with click counts
  (`/api/v1/go/{code}`), product feeds (`/api/v1/feeds/{slug}/{platform}.xml`, Google Merchant
  format, read by Meta, TikTok, Google and Snapchat).

A2 Store (`apps/storefront/src/koko/`)
- One tracking module in the API client: keeps the source (first and last visit, 30 days), sends
  the events to the API, and loads each enabled platform's pixel from `/storefront/config` with
  the same event id. Themes and external stores use the same calls.

A3 Dashboard (`components/settings/tracking/`)
- Every card reads and saves on the API: platforms and keys, events to send, purchase moment,
  recent events (real), test button, campaign performance, spend, links, feeds, health.

## T. After C and A, if there is still room (owner, 2026-11-28)

The core of the themes (S3b of `PLAN_storefront_2026-11-26.md`), complete (owner): a stable identifier
for everything a theme can show or call (sections, blocks, settings, every store object and field:
store, product, variant, category, cart, line, checkout fields, order, customer, discount, shipping,
payment, tracking events), one documented theme API (objects, filters, tags and actions exposed to
Liquid and to JSON), server-side Liquid rendering, and a theme schema the server checks.

## Done means

Go build, vet and tests (with the database tests in CI), dashboard and store typecheck and build,
docs (`04_API_CONTRACTS.md`, `07_CURRENT_STATE.md`, `03_DATABASE_SCHEMA.md`), merged and deployed.
Real platform keys are tried by the owner; until then the log shows each platform's real answer.

## Progress log (updated after every step; read this first when resuming)

- 2026-11-28: plan written, work board claimed. Next: C1 (migration 0027, recovery settings v2,
  restore link, score, stats). Local test DB: `bash tools/testdb.sh start`.
- 2026-11-28: C1 mostly written (not committed): migration 0027, `storefront/recovery_settings.go`
  (settings v2, Normalize, Validate), `recovery.go` rewritten (3 messages, quiet hours, weekly limit,
  low rate skip, low stock line, link `?cart=<token>`, score, recovered total), `attribution.go`,
  cart step/attribution/restore (`GET /storefront/carts/restore/{token}`), order source from the
  cart, `carts/stats.go` (`GET /admin/carts/stats`). Go build OK. Next: fix the string at line ~134
  of `recovery_pg_test.go` (the `strings.IndexAny(token, " \n")` literal), run the database tests,
  commit, then C2 (store + dashboard).
- 2026-11-28: C1 done and committed. Database tests pass (storefront, orders). Next: C2 store
  (`apps/storefront`: save name and phone when the phone is valid, save the step, keep the visit
  source, `?cart=<token>` restores the cart and form) and dashboard (recovery settings card with
  every option, table columns score/step/source, stats report from `GET /admin/carts/stats`).
- 2026-11-28: C2 done and committed. Store: `koko/attribution.ts` (visit source, 30 days, browser
  ids), name and phone saved when the phone is valid, steps saved, `?cart=<token>` restores the cart
  and form. Dashboard: `RecoveryMessagesCard` + `RecoveryOptions` + `RecoveryMessageBlock` (every
  option), table columns step/source/score/messages, abandoned tab sorted by score, `CartsInsights`
  (why customers leave). Next: A1 ads backend (`internal/ads`, migration 0028).
- 2026-11-28: carts pushed as PR #16 (CI running). A1 in progress (not committed): migration 0028
  (ad_events, ad_signals, ad_link_codes, ad_links, ad_spend, carts client_ip/user_agent),
  `internal/ads` config.go, events.go, send.go (Meta/TikTok/Snap/GA4), signals.go, worker.go build.
  Next: report.go, links.go, feeds.go, handler.go, POST /storefront/events, secrets masked in
  settings, worker + main wiring, tests.
- 2026-11-28: A1 done and committed. `internal/ads` (config, events, send, signals, worker, report,
  links, handler), `storefront/events.go` (POST /storefront/events, cart browser), `feed.go`
  (GET /api/v1/feeds/{slug}.xml), public pixels in /storefront/config, keys masked in settings
  (`settings/secrets.go`: `<key>Saved` flag), worker runs `ads.Worker.RunOnce` every tick.
  Database tests: TestAdTracking, carts TestStats, settings secrets. Next: A2 store
  (`koko/tracking.ts`: pixels + events with shared ids) and A3 dashboard cards on the API.
- 2026-11-28: carts PR #16 merged (deploying). A2 done and committed: `koko/tracking.ts`
  (initTracking loads Meta/TikTok/Snap/GA4 pixels from /storefront/config, track() sends pixel +
  POST /storefront/events with one id, trackPurchase uses `purchase-<order>`), wired in StoreLoader,
  App (PageView), product page, add to cart, checkout steps. Next: A3 dashboard tracking cards on
  the API (tokenSaved, test code, event switches, delivered signal, real log/health/test/retry,
  performance + spend per campaign, short links, feed URL).
- 2026-11-28: A3 done: `lib/api/ads-api.ts`, platforms card (saved keys, test code, server sending,
  test button), signals + event switches, real log/health/retry, performance + spend, short links,
  feed URL. Docs 03, 04, 07 updated. Pushing ads as PR. Next: merge and check the deploy, then
  phase T (themes core) if there is room.
- 2026-11-28: C and A DONE. PR #16 (carts) and PR #17 (ads) merged and deployed (deploy success;
  /api/v1/go and /api/v1/feeds answer on the server). Next: phase T (themes core): read S3b in
  `PLAN_storefront_2026-11-26.md` and `themes-bundle/`, write the theme identifiers and API spec,
  then server-side Liquid rendering (open-source `github.com/osteele/liquid`).
- 2026-11-28: T (themes core) done: `internal/themes` (contract at /api/v1/themes/spec, Liquid engine with `{% liquid %}` expansion and `where`/`money`, checker, designs in `store_themes` 0029, /admin/theme, /storefront/home), store `ThemedHome`. All 720 bundle templates render in tests. Left for later: importing bundle themes (images to R2), theme picker in the dashboard, MCP server (S3c).
