# PLAN: live cache (owner, 2026-12-14)

Goal: every screen opens at once from memory, reads the server only when a live signal says its
data changed, and updates only what changed; nothing shown to the user (no "refresh" note, no
empty table, no redraw). Model: query cache + push invalidation (Linear, Slack, Shopify admin).

## Rules of the system
- One memory per read (`lib/last-seen.ts`), keyed; each key follows live areas.
- Area versions (`lib/live-areas.ts`): every signal bumps its area; a key read at versions V is
  fresh while its areas did not move. Open with fresh memory: no request. Stale and on screen:
  one quiet read, rows stay. Stale and not on screen: read on next open.
- A key with no reliable signal gets a max age (data from outside: Meta, carriers, logs).
- Signals with an id update that one record (`loadRecord`), never the whole list.
- Stream gap / reconnect: every area moves; only what is on screen reads.
- Checkout, cart and payments always read fresh (never cached).

## Inventory (2026-12-14, a919d108)
Dashboard (`apps/admin-dashboard/src`):
- useLastSeen (30): RecoveryMessagesCard, ChannelsPage, NewsletterList, LandingPagesPage (2),
  CommentReplyCard (2), ConversationsView (inbox, thread), MessagesPage, PostRepliesCard (2),
  WATemplatesCards, ConfirmationSettings, OldLinksPanel (2), StoreDesignOffer (2), StoreDesignPage,
  SubscriptionSettings (2), MetaAudiencesCard (2), MetaAutoConnect, MetaCatalogCard (2),
  use-ad-sources, reports-api (4), meta-prices.
- useServerPage (6): orders, customers, returns, collections, damaged, abandoned carts (no `cached`).
- Raw effect reads with no memory (28): App/PinGate/ManagerApprovalSettings (manager auth status),
  ExportColumnsPrompt, ImportDialog, PrintPaperPrompt, use-customer-orders, CreateLandingPage,
  NotificationsBell, AdTrackingCard, RecentEventsCard, OrderShipmentsPanel, OrdersManagementPage,
  PhoneWarnings, CarrierShipButtons, use-order-search, use-orders-matching, CocoPayDevicesCard,
  pay-gateway-api, StockMovementsStep, use-return-wizard, AiToolsCard, DesignHistoryCard,
  ProfileSettings, MessageLogCard, AuditLogCard, StoreConnectionSettings, WebhooksCard,
  AudiencesCard, CampaignPerformanceCard, ShortLinks, CarrierAccountPanel, CarrierConnectionsCard,
  TeamManagementPage, TeamMemberPage, domain-api, notices.
- Waste: live-stores reloads whole products/categories/discounts/integrations/settings per signal;
  every order signal from others runs refreshSideData (products, discounts, integrations);
  reconnect gap runs loadAllData.
- Server: order steps change stock, customers, collections, damaged, return cases with only an
  order.* signal (effects.go, exchange.go, stock_log.go).
Platform panel: one stream; any event re-reads every list on screen; no memory between pages.
Store: server memory 10 s per process (cache.go), browser max-age 10 + swr 60 + ETag; order page
polls 10 s. CoCo Pay: home and transfers poll 15 s; background reader 15 min (stays).

## Stages
1. Dashboard core: area versions, useLastSeen/useServerPage freshness, max age, carts memory.
2. Dashboard: every raw read moves to useLastSeen with its areas.
3. Targeted updates: server sends products/customers/collections/damaged/returns signals with ids
   from order steps; client updates one record; refreshSideData and loadAllData on gap removed.
4. Platform panel: memory per list, freshness by its stream.
5. Store: per-store version in Redis bumped on catalog/settings writes; ETag = version, no-cache,
   so a change shows at once and an unchanged read is a 304 with no database read; order page
   reads only when visible with ETag. CoCo Pay: reads only in view, with ETag.
6. Memory kept across reloads (per user and build), marked stale on load.
7. CDN edge cache: done 2026-12-20 (Cloudflare proxy, Smart Tiered Cache). No purge needed: pages and API are no-cache, assets are hashed, pictures never change under one key.

## Progress log
- 2026-12-14: inventory and plan.
- 2026-12-14: stages 1, 2, 4 and the client half of 3 done in perf/live-cache (areas, useLastSeen/useRead, useServerPage memory, 40 screens moved, followRecords per id, order steps mark side areas old, panel usePlatformRead). Left: TeamMemberPage, return wizard, PhoneWarnings, pay-gateway-api read on open on purpose (forms that must be current). Next: server ids from order steps (3), store (5), persist (6).
- 2026-12-14: stage 5 (store version key sfv:{tid} in the events script, versioned storefront cache, no-cache + ETag) and stage 6 (sessionStorage per member and build) done; PhoneWarnings from memory. Left: stage 3 server ids, stage 7 CDN (owner's Cloudflare).
- 2026-12-20: stage 7 done (Cloudflare proxy and `images.cocoorders.com`). Left: stage 3.
