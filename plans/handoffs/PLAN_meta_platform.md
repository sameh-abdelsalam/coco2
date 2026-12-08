# PLAN_meta_platform: WhatsApp, Messenger, Instagram, ads, catalog (owner OK 2026-12-05)

Goal (owner 2026-12-05): the best Meta integration in Egypt; every feature useful to the merchant.
Rule (owner 2026-12-08, replaces the two-ways rule of 2026-12-05): official Meta only. Koko Done parked
(`KOKO_DONE`), pixel and channels connect automatically only. All App Review permissions stay.
Reviewer notes and app state: `docs/16_META_APP_REVIEW.md`.

## What the merchant gets (owner approved 2026-12-05)
- Ads: Meta learns on confirmed/delivered buyers; server events (iPhone, blockers); one-click connect; true number per ad (spend, delivered, profit after returns); loss alerts, refusers excluded, lookalike of receivers; advice; campaign links and order sources. CoCo never creates or edits ads.
- WhatsApp: confirmation by button, cart recovery, «الربط السريع» or «الربط المعتمد من Meta», order status messages.
- Messages and comments: one inbox with delivered/read, customer beside the chat, comment auto answer to private, order from a chat.
- Catalog kept in sync on Facebook and Instagram.
- Meta app 2026-12-05: use case «إدارة كل شيء على صفحتك» added; pages_manage_engagement, pages_read_user_content, instagram_manage_comments ready for testing (App Review list).

## Current state, read from code 2026-12-05
- `internal/metachannels` (1377 lines): connect (pages+IG, WhatsApp Embedded Signup, coexistence),
  webhook -> `meta_inbound` -> worker, inbox API, `meta_outbox` sender (retry 30s..4m, 5 tries).
  Text only: `parse.go` drops media (kind kept, no file), no status webhooks (sent/delivered/read),
  no templates, no link from a chat to `customers` / `orders`, reply blocked after 24h (no Human Agent tag).
  Graph token sent in the URL query (`send.go` deliver, `graph.go`): move to Authorization header.
- `internal/whatsapp` + `services/koko-done` (unofficial): confirmation request + poll (1/2/3),
  confirmed/change/cancelled answers (`orders/messages.go`), cart recovery; limits 20->200/day, 30/hour.
  Separate from the inbox: replies to confirmations never show in «الرسائل».
- `internal/ads` (1620 lines): server events to Meta CAPI, TikTok, Snap (`send.go`): Purchase,
  ConfirmedOrder, DeliveredOrder, PaidOnline, hashed phone/name/city, fbp/fbc, event_id dedup with
  the browser pixel, order_id. Token typed by merchant (`config.go`). No net_revenue, no Marketing API
  read. Settings > tracking (`components/settings/tracking/`, ours, no Meta connect) already has:
  platforms, conversion signals (confirmed/delivered/paid), purchase moment, iPhone readiness,
  health, recent events, order sources, campaign links, campaign performance + spend typed by hand,
  delivered ROAS (AdReturnsCard), audiences as CSV download, product feed link, weekly report.
  So the A/K units below are the official upgrade of these cards (spend read from Meta, audiences
  pushed, catalog pushed, campaigns managed), not new pages; the typed/CSV way stays for stores
  without connect.

- Copy (owner 2026-12-05): never «غير رسمي». Names (owner approved 2026-12-05): «الربط السريع» (QR, Koko Done) and
  «الربط المعتمد من Meta» (Cloud API). Each connect is separate: WhatsApp official alone (Embedded
  Signup), Facebook/Instagram pages alone, ads alone; the merchant is never told to connect everything.

## Units
### W: WhatsApp, one number, two engines
- [x] W1 Owner 2026-12-05: both engines stay, none removed; merchant picks. One WhatsApp setting: store chooses its number; if connected officially, confirmations,
  answers and cart recovery go through Cloud API; else Koko Done. Same `whatsapp_outbox`, a field
  says the engine. Official failure (template refused, no balance) falls back to Koko Done if linked.
- [x] W2 Templates (utility): confirmation request with 3 quick-reply buttons (replaces the poll),
  confirmed/cancelled/shipped/out for delivery; created on the merchant's WABA at connect, status shown.
  Marketing template for cart recovery (opt-in rules). Cost per message shown before turning on.
- [x] W3 Status webhooks: sent/delivered/read/failed on every message (official); same marks for Koko Done results.
- [ ] W4 Every message, official or Koko Done, in «الرسائل»: confirmation replies, recovery replies, inbox chats in one thread per customer.
- [ ] W5 Media in and out: images, voice, documents, location (to object storage), product cards.
- [ ] W6 Number health: quality rating, messaging tier, display name status, alerts on drop.
### C: chat to customer to order
- [ ] C1 Each chat linked to the customer by phone (`isEgyptMobile`), side panel: tier, orders, open order status.
- [ ] C2 «إنشاء طلب» from a chat (AI draft, merchant saves, order engine). Owner 2026-12-05: works once an AI API key is set on the server; hidden while none.
- [ ] C3 Send product / cart / pay link from the chat; Messenger/IG Human Agent tag (7 days).
- [ ] C4 Quick replies, assign chat to a team member, notes, labels (permission inbox.reply).
- [ ] C5 Click-to-WhatsApp / Messenger ad referral kept on the chat and on the order (ad -> chat -> order -> delivered).
### M: comments (owner 2026-12-05)
- [x] M1 Owner 2026-12-05: no manual comment replies from CoCo. Comments (page `feed`, Instagram `comments` webhooks) are answered only automatically: merchant rules (words in the comment -> public reply + one private message with price and product link; Meta private replies, once per comment, 7 days). Owner 2026-12-05: settings only (on/off, words, public reply text, private message text); no comment list or display anywhere. Covers pages_read_user_content, pages_manage_engagement, instagram_manage_comments.
- [ ] M2 AI answer for comments: same flow, text written by AI from the product data; works once an AI API key is set on the server, hidden while none.
- [ ] M3 Comment counted on the order when the chat becomes an order (source: comment, post).

### A: ads
- [x] A1 (catalog choice moves to K1) Connect ad account + pixel + catalog (one Facebook login); the pixel fills the tracking card; typed token stays for stores that do not connect.
- [ ] A2 Tracking health: Dataset Quality API (EMQ, dedup, delay), clear fix lines.
- [x] A3a Spend from Meta per campaign and day (`ad_spend_daily`, migration 0063, worker every 6 h, first read 90 days then 7), shown in the campaign report with impressions and clicks; non-EGP accounts need the fx rate (PUT `/meta/ads/rate`).
- [ ] A3b Truth report rest: per ad set/ad, product, governorate; profit after shipping and returns; 7-day click only.
- [ ] A4 Profit value: `net_revenue` on Purchase from product cost; advise optimizing on ConfirmedOrder for COD.
- [ ] A5 Campaign check: optimizing on Purchase with COD, Audience Network, auto enhancements, small ad sets (<50/week), learning reset warning before edits.
- [x] A6 Audiences (2026-12-05, migration 0065, worker daily push, buyers lookalike 1% EG): exclude refusers (`customer_rating`), seed lookalikes from delivered customers, recover cart leavers.
- [ ] A7 Loss guard: merchant-set limit, alert only. Owner 2026-12-05: no campaign on/off or budget changes from CoCo.
- A8 dropped (owner 2026-12-05): CoCo never creates or changes ads; it helps through reports, connect and advice only.
- [ ] A9 Recommendations from delivered profit (advice only, no changes to campaigns).
### K: catalog
- [x] K1 (built: scheduled hourly feed into a chosen catalog; per-product status and on-change push left) Catalog sync (price, stock, images, `estimated_margin`), auto on product change, per-product status.
- [ ] K2 Advantage+ catalog ads; product cards in WhatsApp/Messenger from the catalog.
### R: release
- [x] R1 Security: tokens in header (done 2026-12-05; expiry watch moved to W6), token expiry watch, reconnect alerts.
- [ ] R2 App Review: one screencast per permission, reviewer notes, test user; submit; then Live.

## Order (owner 2026-12-05): App Review first, everything else after
Phase 1, submit: only what each requested permission needs a working, filmable screen for. Copy the exact
permission list from Meta (App Review > Permissions) into the table below first, then fill the gaps.

| Requested in App Review (20, copied from Meta 2026-12-05) | Screen that shows it | State |
|---|---|---|
| whatsapp_business_management, whatsapp_business_messaging | «الرسائل» > القنوات connect, chat, send, وصلت/قُرئت | built (#59-#68) |
| whatsapp_business_manage_events | send order events (Purchase) for chats that came from WhatsApp ads | built (P4b, #76) |
| pages_show_list, pages_manage_metadata, pages_messaging, pages_read_engagement, public_profile | Messenger connect, chats, reply | built (#59, #61) |
| Business Asset User Profile Access | customer name and picture in chats | built (#61) |
| Human Agent | reply up to 7 days after the customer's last message (C3 tag) | built (#72) |
| instagram_basic, instagram_manage_messages | Instagram connect, chats, reply | built (#59, #61) |
| pages_read_user_content, pages_manage_engagement, instagram_manage_comments | comment auto-answer settings (M1) | built (#71), Meta config and webhooks set |
| ads_read, business_management | ads connect, spend in campaign report | built (#69, #70) |
| ads_management | audiences pushed to Meta (A6) | built (branch feat/meta-audiences) |
| Marketing API Access Tier | standard access: needs real ads API calls from A3a/A6 over time | follows P3 |
| catalog_management | catalog sync (K1) | to build (P4) |

Phase 1 steps: P1 table filled, P2 M1 comments (#71), P2b Human Agent (#72) done 2026-12-05; P3 A6 audiences; P4 K1 catalog; P4b WhatsApp order events;
P5 test user + test store with real data; P6 one screencast per permission, reviewer notes (English, steps);
P7 Data Use Checkup, privacy/deletion URLs checked; P8 submit; P9 answer Meta, then Live.

Phase 2, after submit (in this order): A2 pixel health, C1 chat to customer, C3 7-day reply and
product/pay link, A3b truth report rest, W1/W2 templates and engine choice, W4 one thread per customer,
A4 profit value, A5 campaign check, A7 loss alert, A9 advice, W5 media, W6 number health, M2/M3,
C4/C5, K2, C2 AI order (needs AI key on server).

## Progress log
- 2026-12-05: plan drafted from code (metachannels, whatsapp, ads, orders/messages); waits owner OK.
- 2026-12-05: R1 + W3 in worktree D:/koko-wt/meta, branch feat/meta-r1-w3: Graph/CAPI tokens in Authorization header, transport errors without URL (ads/send.go, metachannels/graph.go); status webhooks + page fields message_deliveries,message_reads; dashboard shows وصلت/قُرئت.
- 2026-12-05: #68 (R1, W3) merged. A1 in worktree D:/koko-wt/meta-ads, branch feat/meta-ads-connect: migration 0062 meta_ad_links, metachannels/ads.go, MetaAdsConnectCard; Meta config "CoCo Ads and Catalog" 2236307540635846 created. Server needs META_CONFIG_ADS (owner OK).
- 2026-12-05: A3a built (branch feat/meta-ads-report): spend read from Meta into the campaign report, fx rate field. A3b left.
- 2026-12-05: owner: App Review first. Order rewritten into Phase 1 (submit: P1-P9) and Phase 2.
- 2026-12-05: owner: comments get no manual reply; automatic rules (M1) and AI (M2) only; settings only, no comment display.
- 2026-12-05: M1 built (feat/meta-comments): rule card in القنوات, feed/comments webhooks, answers once per comment. Left in Meta: pages config scopes, webhook fields.
- 2026-12-05: P2b Human Agent built (7-day person reply on Messenger/Instagram). Next: P3 A6 audiences.
- 2026-12-05: state review: PLAN_inbox_meta.md folded in and deleted (its leftovers are W1-W6, C1, C2, R2 here). Next: P3 A6 audiences.
- 2026-12-05: P3 A6 audiences built (feat/meta-audiences). Next: P4 K1 catalog.
- 2026-12-05: K1 catalog built (feat/meta-catalog). Next: P4b WhatsApp order events.
- 2026-12-05: P4b WhatsApp order events built (feat/meta-wa-events). Next: P5 test store.
- 2026-12-06: W1/W2 official WhatsApp confirmation built (worktree D:/koko-wt/waconfirm, branch feat/wa-official-confirm, not committed). Next: commit, PR after feat/ads-section merges.
- 2026-12-06: choose-a-way pages, fixed messages, per-feature connect (inbox flag), Meta USD prices. Next: commit, PR.
- 2026-12-06: #78-#81 merged and deployed (ads section, official confirmation, way pages, Meta automatic only, per-row saves). Docs refreshed from code. Next: P5 test store.
- 2026-12-08: official only (branch feat/official-only): Koko Done parked, server koko-done stopped; Meta pixel only from connect; page webhooks + message_deliveries, message_reads; app domain set; business verified; docs/16 reviewer notes. Next: recovery template (owner design), P5 test store, real WhatsApp connect test.
