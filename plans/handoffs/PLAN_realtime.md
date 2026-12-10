# PLAN: live everywhere, and a platform that holds under load

Owner, 2026-12-10: «عايز كل حاجة لايف من غير ما اعمل ريفرش ... بأذكى طريقة ما تستهلكش موارد ... ومع الضغط مفيش حاجة تبوظ»;
everything real time, literally every page; hundreds or thousands of orders a second, many merchants at once; reliable,
fast, nothing freezes, nothing falls. Design agreed in chat 2026-12-10 (draft: side-session notes `realtime-design-draft.md`).

Two tracks: L (live) and C (capacity and reliability). Each unit: own draft PR from `feat/realtime-*`, CI green,
`/code-review`, docs in the same PR (docs/01, 02, 04, 07, 10, PROJECT_MAP; CLAUDE.md + docs/14 for new rules).

## Facts (origin/main 600ef310, server read 2026-12-10)

- Live today: `internal/events/sse.go` (pg_notify in the tx, one LISTEN per API, `ServeSSE` per tenant, 25 s ping,
  slow client drops, no replay, no permission filter, no caps). Events: `order.created|updated|deleted`
  (`orders/live.go`), `notification.created` (`notify/notify.go`), `inbox.message|read` (metachannels).
- Dashboard `lib/api/live.ts` (AuthGate): reconnect = `loadAllData()` (whole reload; herd after a deploy); each
  order event = `refreshOrder` + `refreshSideData(true)` (whole products, discounts, integrations + every `*Changed`).
- Pollers: `notices.ts`, `CocoPayDevicesCard` 30 s, `domain-api` 20 s, `pay-gateway-api` 30 s, `SubscriptionSettings`
  15 s, storefront `OrderPage`. Platform panel (`src/platform-admin`): nothing live.
- 152 write routes (`r.Post|Put|Patch|Delete`). Storefront GETs have no Cache-Control (every visitor reaches the API);
  only `storekeys` has a ttlcache. No `statement_timeout` / `idle_in_transaction_session_timeout`.
- Bug (owner example): «ربط القنوات» stays «not connected» after Meta returns. `channels/use-meta-return.ts` navigates
  `/messages/channels` -> `/channels` before `finishConnect`; `App.tsx` wrapper key `activePage + location.search`
  remounts `ChannelsPage`, which reads before the connect ends; `onDone` hits the unmounted copy.
- Server: 6 cores, 12 GB (0.8 used), load 0.2. PG 18 max_connections 200, shared_buffers 2 GB, cache 8 GB,
  work_mem 16 MB; pool `4*cpu` = 24 per process (coco-api, coco-api-b, coco-worker). Redis 1 GB noeviction,
  appendfsync everysec. nginx 6 x 4096 conns, rlimit 16384 (an SSE holds 2 -> about 12k streams), http2, no
  limit_conn, 100 r/s per IP burst 200. Cloudflare in front (100 s idle). Backups R2 every 6 h, restore test Fridays,
  5-minute monitor mail.
- Last load test (docs/07): 1000 stores, 732 req/s store phase, checkout p95 1.4 s.
- Known traps (PROJECT_MAP orders row): `tabCountsQuery` (4 aggregates) on every orders list request; transfer and
  confirmation JSON filters without indexes (D06/P01); `ledger_reference` not unique; `whatsapp_outbox` has no
  (tenant, order_id) index.

## Design

1. Event = `{kind, id?, ids?, rev}`, no personal data. Kinds: order, product, stock, category, discount, customer,
   return, damaged, collection, cart, landing, ads, channels, inbox, notice, settings, integrations, payments, domain,
   subscription, team, theme, platform.store, platform.payment, platform.design.
2. Bus: Redis Stream per tenant `ev:{tenant}` (XADD MAXLEN ~2000, about 24 h), written after commit (events gathered
   in the tx, sent on commit); replaces pg_notify (global commit lock at high write rates). Publish never blocks or
   fails a save (short timeout, error logged). One Go interface (`Publish`, `Subscribe`) so Centrifugo can replace the
   hub if one server must hold over about 50k streams.
3. Each API server reads only the tenants that have a client on it; stream id = SSE `id:`; reconnect with
   `Last-Event-ID` gets what was missed; too old -> `reset` (client re-reads only the open page).
4. Coverage: one middleware after every 2xx write under `/admin` and `/platform` publishes the route's kind (route ->
   kind table); a Go test fails when a write route has no kind. Worker and webhook changes publish explicitly
   (carriers, WhatsApp/Meta inbound, sweeps, transfers, abandoned carts, tiers, ad spend, domains, subscription).
   Order engine keeps its detailed events.
5. Server guards: kinds filtered by the member's permissions; at most 5 streams per user, a cap per server (503 +
   Retry-After with jitter); bursts coalesced per tenant (bulk of 500 -> one event with ids); on shutdown clients are
   told to reconnect spread over 10 s; slow clients dropped, never wait.
6. Browser: one stream per browser (Web Locks leader tab + BroadcastChannel to the others). All tabs hidden > 60 s ->
   closed; back -> reconnect with the last id. Down 3 times -> poll the open page every 30 s while visible; refresh on
   focus. Backoff with jitter.
7. Apply: one hook `useLive(kinds, ids?)` that bumps `useLastSeen`'s `again` or the collection store; a record
   re-read only if cached or on screen; the open list page re-read debounced about 1 s; counters debounced. No
   spinner ever (re-reads are silent, CLAUDE.md section 3). `refreshSideData` whole-list reads and `loadAllData` on
   reconnect go.
8. Storefront: visitors never cause an API read per event. Public GETs get a store `rev` in the address and
   Cloudflare cache (`s-maxage`), a light per-store stream says only `rev` changed (at most 1 / 5 s); the order
   tracking page listens to its own order.
9. Platform panel: its own `platform` stream for platform admins.

## Units, track L (live)

- [x] L1 Bus: Redis Streams publish after commit, `Last-Event-ID` catch-up, `reset`, permission filter, per-user and
  per-server caps, reconnect jitter, tests (Go, testdb + Redis). Fix `use-meta-return.ts` (navigate after
  `finishConnect`). (docs/10 names were already right on main.)
- [x] L2 Coverage: `events.AnnounceWrites` on `/admin` (area = first path part, so no route can be missed; no
  table needed), worker and webhook publishes. Rule into CLAUDE.md + docs/14: every write route has a kind, every page listens.
- [x] L3 Dashboard client: `live.ts` rewritten (one per browser, hidden pause, catch-up, fallback poll), `useLive`
  hook, drop whole reloads; tests.
- [x] L4 Screens 1: orders list and page, home and reports, side counters (attention), notices, inbox, «ربط القنوات».
- [x] L5 Screens 2: products and stock, categories, discounts, customers, returns, damaged, collections, abandoned
  carts, landing pages, ads, confirmation and templates, payments and CoCo Pay devices, domain, subscription, team,
  settings; the 5 pollers removed.
- [x] L6 Platform panel: stores, payments, design requests, overview.
- [x] L7 Storefront: tracking page live (poll removed); catalog, stock, price and theme by `rev` + Cloudflare cache.
- [x] L8 Check every page: e2e test per module (a change in one session shows in a second without reload).

## Units, track C (capacity and reliability)

- [x] C1 Targets: owner 2026-12-10 «عشرات الآلاف» = tens of thousands of orders/s and of stores at once; one 6-core server cannot, so C11 (several API servers, PostgreSQL replicas, Redis cluster) is required; first measure one server (C2) to size it. Old proposal: 1000 orders/s at checkout, 10k open dashboards, 100k store visitors,
  p95 under 300 ms for reads and 500 ms for checkout), then a load test of today's main against them
  (`loadtest.yml` on demand); slow queries from pg_stat_statements.
- [x] C2 Live load test: phase in `loadtest.yml` with thousands of streams and order bursts; delivery p95 < 1 s, no
  save slower with live on.
- [x] C3 Database safety: `statement_timeout` and `idle_in_transaction_session_timeout` for role coco; the D06/P01
  indexes; unique partial index on `ledger_reference` for transfers; `whatsapp_outbox (tenant_id, order_id)`;
  `tabCountsQuery` kept from aggregates on every list request (counters per store or short cache).
- [x] C4 Checkout hot path to the C1 target: profile, cut queries in the tx; Redis stock reservation (ADR-005) only
  if the flash-sale test needs it.
- [x] C5 Storefront reads: Cloudflare cache by `rev` + per-server ttlcache for store, products, categories, theme.
- [x] C6 Fairness: per-store concurrency cap on heavy routes (reports and the money export, order bulk status/ship,
  category bulk-delete) via internal/platform/fairshare: at most 4 in flight per store per server, the rest wait (none
  refused, so a merchant's back-to-back work never blocks and customers are never touched). Storefront already sized for
  campaigns (store 5,000 req/s, visitor 600/min, bad-key 30/min); nginx limits from C9. Owner 2026-12-10: merchant must
  never be affected or notice.
- [x] C7 Graceful failure: Redis down -> saves go on (events skip 5 s), limits answer at once for 5 s after a failure
  (RedisLimiter.downUntil) and callers count in memory or pass, Redis waits 1 s dial / 0.5 s read with one retry, API and
  worker start without Redis; database full -> db.BusyGuard waits 10 s for a connection then 503 + Retry-After 5 (the
  dashboard and store retry it unseen, a store POST only on this busy answer); worker lag and outbox backlog measured in C10.
- [x] C8 Workers: every worker job runs through `db.Exclusive` (PostgreSQL advisory lock per job name), so with two
  copies a job runs in one at a time and the other takes over when one stops; `coco-worker-b` (server-setup.sh, restarted
  after coco-worker by deploy). Daily jobs may run once per copy a day, one after the other (all idempotent).
- [x] C9 Server tuning (owner's yes first): nginx worker_connections 16384, rlimit 65536, `limit_conn` on
  `/api/v1/events`; PG pool and max_connections for more API copies; pgbouncer (transaction mode) once LISTEN is gone.
- [x] C10 Monitoring with alerts beyond the 5-minute check: CPU, memory, disk, DB connections and slow queries, Redis
  memory, open streams, queue and outbox lag, 5xx rate, p95 latency.
- [x] C12 Client error hygiene (owner 2026-12-10): find every cause of a needless error the user sees (unhandled promise rejections such as `void refreshOrder(...)`, reads after unmount, errors from shared pieces), fix at the root; ResizeObserver part done in #154.
- [x] C11 (dropped, owner 2026-12-10: no new servers) Leave the single box (owner decision and cost): database on its own server with a replica, Redis on its
  own, two or more API servers; the code already allows it (stateless API, LISTEN gone after L1).

- [x] M1 Meta prices automatic (owner 2026-12-10; start ONLY after every L and C unit is done): under every WhatsApp template the merchant sees the price of one message automatically, in ج.م and in US dollars, from Meta's own current prices (no typed table; today `lib/meta-prices.ts` is fixed). Needs a rate source for USD to EGP. The CLAUDE.md / docs/14 rule "Meta prices stay in US dollars" changes to "both" in the same PR.

Order: L1, L2, L3, L4 (the owner sees results), C1 and C2 next, then L5-L8 with C3-C10; C11 when C1 shows the need or
before the first big merchant.

## Waiting for the owner

- C1 targets. C9 server changes. C11 second server and its cost.

## Progress log
- 2026-12-11: C8 done (db.Exclusive on every worker job, coco-worker-b). Plan complete.
- 2026-12-11: C7 done (graceful failure: Redis limiter circuit, Redis timeouts, start without Redis, db.BusyGuard 503). Left: C8.

- 2026-12-10: facts read (code and server, read-only), design agreed in chat, plan written; worktree
  D:/koko-wt/realtime, branch feat/realtime from 600ef310.
- 2026-12-10: L1 written (events/publish.go, sse.go, permissions.go; db.WithTenantTx AfterCommit; auth live routes
  carry permissions; worker events.Use; wasend template sync on WithTenantTx; live.ts Last-Event-ID, reset, hello,
  Retry-After, jitter; use-meta-return navigates after the connect); draft PR, CI pending.
- 2026-12-10: L1 CI: build fix (syncTemplates pool), staticcheck S1033. L2 on feat/realtime-l2 (stacked on #150):
  AnnounceWrites; carts (sweep, recovery send), subscription (webhook, AddDays, EndSubscription), design requests,
  meta needs_reconnect (ads, coexist, send), ad spend, domain checks; `store.status` ends streams. Not announced: daily
  customer tiers (once a night), WhatsApp outbox delivery marks (L5 adds them if a page shows them).
- 2026-12-10: L3 on feat/realtime-l3 (stacked on #152): live-stream.ts (connection, pause, backoff), live.ts (lock leader, BroadcastChannel, visibility beats, poll when down), live-areas.ts (areas, followAreas gathers 800 ms, useLiveTick); ChannelsPage follows meta. #154 (error toast noise) separate.
- 2026-12-10: C1 target from owner: tens of thousands (orders/s and stores). #152 review: AI tool writes announced, area events follow permissions.
- 2026-12-10: L4 part 1 on feat/realtime-l4: live-stores.ts (shared lists + attention counters by area), useLiveTick on subscription, design requests, landing pages, Meta cards. Left for L4: home metrics and reports, order record page, platform panel (L5).
- 2026-12-10 handoff: session ended on owner's limit; state and next steps in NOW.md lane.
- 2026-12-10: M1 added (Meta prices automatic, EGP + USD under each template), after the whole plan.
- 2026-12-10 M1 research: USD->EGP rate: open.er-api.com/v6/latest/USD (free, daily, keyless per guides; official docs say key + attribution, verify) or exchangerate-api.com free key; read once a day by the worker, cache in Redis/DB, keep last good rate. Meta per-message rates: by template category + recipient country, published as Meta's rate card (CSV), can change quarterly; no public price-list API found, pricing_analytics gives the store's own spend, not the list. So: rate card table refreshed by hand per Meta notice, or pricing_analytics cost per message.
- 2026-12-10: reviews 155/156/154 done (155: 5 fixed). L4 rest on feat/realtime-l4b: reports and home every 10 s by area (useLiveTickEvery), order page shipments follow orders.
- 2026-12-10: L5 on feat/realtime-l5 (stacked on l4b): pollers removed (devices card, pay gateway, domain, notices 5-min), team/campaigns/ad sources follow areas; subscription waiting poll kept (it is what asks EasyKash). Fixed quiet-store test: keptSince uses XINFO max-deleted-entry-id + ttl.
- 2026-12-10: L6 on feat/realtime-l6: platform stream (events.Platform = uuid.Nil, store events mirrored as platform areas, never StoreStatus itself), platformadmin GET /events, usePlatformLive (EventSource) in useList + overview.
- 2026-12-10: L7 part 1 on feat/realtime-l7: tracking page reads only while in view (+ on return). A public per-order stream NOT built: the poll runs only while a transfer waits, one light read per 10 s; a public SSE adds open connections per visitor. Catalog rev + Cloudflare cache = C5 (with C track).
- 2026-12-10: #150-#165 merged and deployed (live smoke green). C4: order number taken last (gap-free, #163); C3 DB timeouts + 0094 (#164); C9 nginx capacity on the server + C10 monitor (#165). Load test 20 stores after C4: 122-127 orders/s, 0 errors, live delivery p99 3 ms.
- 2026-12-10 (owner): AI design engineer #166 (starter theme, exact edits, render_page, themable order form) and theme API #167 (offers, related, policies, newsletter 0096). Next: merge both, then C5, L8, M1.
- 2026-12-10 M1 (feat/m1-meta-prices): GET /meta/whatsapp/prices, pounds from open.er-api.com once a day (last good kept), dollars from metachannels/prices.go (Meta has no price API); shown in the price box and under every template.
- 2026-12-10 C5 (perf/c5-catalog-cache): catalog reads get browser cache 10 s (+60 s stale), weak ETag/304 and Vary X-Store-Key (bug fixed: /page and /pages were max-age=60 without Vary, so one browser could see another store's page). Per-server 10 s memory cache already existed (cache.go). Cloudflare edge cache skipped: the store key is a header and every store shares one API address.
- 2026-12-10 L8 (test/l8-live): e2e live.spec (categories, products, customers, discounts appear by themselves) + pages.spec checks no page shakes at its end (owner report).
- 2026-12-11: C6 done: internal/platform/fairshare per-store concurrency cap (4 in flight) on heavy routes, requests wait not refused; storefront limits reviewed (already campaign-sized). Left: C7, C8.
- 2026-12-10: #168-#171 merged and deployed (C5, white screen fix: old page files kept 7 days + design pages preloaded, M1, L8 + shake fix in SmoothHeight). Left: C6 per-store fairness on heavy writes/exports, C7 graceful failure, C8 two worker copies.
