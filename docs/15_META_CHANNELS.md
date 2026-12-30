# 15. Meta channels: inbox, WhatsApp, ads

Live. Package `internal/metachannels`, platform number `internal/platformwa`; dashboard «ربط القنوات» (`components/channels/`), «الرسائل» (`components/messages/`), «تأكيد الطلبات التلقائي», «الإعلانات». Not built: sending documents, filling the order from the chat text (AI). Tables: `docs/03`; routes: `docs/04` section 6.

Owner agreed the feature 2026-12-05; what is left is in `docs/07` "Open work". Meta app: CoCo Orders, id 1806502307135730, Tech Provider, business portfolio
(id in `.access/IDS.md`), business verified 2026-12-05, app unpublished (only people with a role on the app reach the inbox until App Review).

## What the merchant gets
- Page «ربط القنوات» (`/channels`, side menu under الإعدادات, owner only; owner 2026-12-10: every connection in one place, each with only its own permissions): a summary of what is connected (WhatsApp, confirmations, Facebook and Instagram, each ad platform), the WhatsApp card (Embedded Signup; every number reaches the inbox, and one can send the confirmations: «استخدامه للتأكيد» / «إيقاف»), the Facebook and Instagram card (one Facebook login brings each chosen page and its Instagram account), and the ad platforms, one card each (`PlatformsCard`, owner 2026-12-10: Meta by its connect, TikTok, Google, Snapchat, Google offline conversions). Any number of channels per store. Pages that need a connection show `ConnectFirst` (`components/common/NeedsConnection.tsx`): a notice in the middle with a button to «ربط القنوات».
- Page «الرسائل»: tab «المحادثات» (permission inbox.reply), tab «الرد التلقائي» (owner), and with no channel connected a `ConnectFirst` notice. «المحادثات»: every chat of every channel, newest first, channel mark, unread count; open and reply with text, a picture, a video or a voice; outside the 24-hour window the reply box is replaced by a note. «إنشاء طلب» (owner 2026-12-09) opens /orders/new with the chat's number, name and source (WhatsApp) filled through the route state; a known number fills the rest; the merchant picks the products and saves.

## Pieces (Go, inside `services/api`, modular monolith, ADR 007)
- Package `internal/metachannels`:
  - `connect.go`: OAuth code exchange -> long-lived user token -> page / WABA / IG account tokens;
    subscribe the app to each page / WABA webhook.
  - `seal.go`: tokens sealed AES-256-GCM, key from `APP_SECRET` via HKDF label
    `koko/metachannels/token/v1`, bound to tenant + channel id (same pattern as
    `carriers/credentials.go`). Tokens never leave the server, never logged.
  - `webhook.go`: public `GET/POST /webhooks/meta`. GET answers the verify challenge
    (`META_VERIFY_TOKEN`). POST checks `X-Hub-Signature-256` with `META_APP_SECRET` before anything,
    writes the raw body to `meta_inbound` and answers 200 at once (Meta retries on slow answers).
  - Worker loop (`cmd/worker`): reads `meta_inbound` in batches (`FOR UPDATE SKIP LOCKED`), maps the
    page / phone / IG id to a tenant, upserts the contact and conversation, inserts the message
    (unique on channel message id, so a retried webhook never doubles), publishes a live event.
  - `send.go`: replies go to `meta_outbox`; the worker sends through Graph API with the channel
    token, retries with backoff. Graph token in the Authorization header, never the URL. Status webhooks (`parseStatuses`, `saveStatus`): WhatsApp per message (sent, delivered, read, failed with an Arabic reason), Messenger by watermark, Instagram up to the read message; a status never moves back.
  - Not built (AI fill): the last messages to an AI model, back a draft (name, phone, address, products matched to the catalog), never saved by itself.
- Dashboard: `src/components/messages/` (`MessagesPage` with tabs, `ConversationsView`; the channels in `components/channels/`: `ChannelsPage`, `MetaChannelsCards`, `use-meta-return`), data through `src/lib/api/inbox-api.ts`; live event `inbox.message` reloads the chat screens.

## Connect flow (built)
1. `GET /admin/meta/connect-url?kind=pages|whatsapp|ads` (owner) answers the Facebook dialog address with `config_id` and a state signed with APP_SECRET (store + kind + time, 15 minutes).
2. Facebook returns to the dashboard `/messages/channels?code&state`; the signed-in dashboard sends them to `POST /admin/meta/connect` (owner). The state must name the signed-in store, so a link started by another store cannot take this merchant's pages. Pages: the code becomes a long-lived user token (failure stops the connect); WhatsApp: the business token as it comes.
3. pages: `/me/accounts` -> each page (Messenger) and its `instagram_business_account`; each page subscribed to `messages,message_echoes,message_deliveries,message_reads,messaging_postbacks,feed` (menu and button taps come as postbacks; Instagram reads need the `messaging_seen` webhook field ticked in the Meta app). whatsapp: `/debug_token` granular scopes -> WABA ids -> `/phone_numbers`, CoCo's system user added to the WABA (`assigned_users`, MANAGE), WABA subscribed and each number registered with CoCo's permanent system token (`META_SYSTEM_TOKEN`, `META_SYSTEM_USER_ID`; set by `tools/set-meta-system-token.ps1`); without them WhatsApp connect answers `not_ready`. WhatsApp connect allows coexistence (owner 2026-12-05; extras featureType whatsapp_business_app_onboarding): a number already on the WhatsApp Business app stays there (is_on_biz_app, not registered again), and what the merchant sends from the app comes as smb_message_echoes and is stored as sent. Right after saving such a number CoCo asks Meta once for the phone's saved contacts and the last 6 months of chats (`POST /{phone}/smb_app_data`, sync_type smb_app_state_sync then history; Meta allows each once, within 24 hours; a failure is logged). History messages (webhook history) are filed in time with no unread, no bell, no order reply and no 24-hour reply window (Meta opens it only for messages received through the Cloud API). Saved names (smb_app_state_sync) go to `wa_contacts` and name the chat, now or when it starts. account_update PARTNER_REMOVED or ACCOUNT_OFFBOARDED (merchant disconnected in the app, or the phone off about 14 days) puts every number of that WABA in needs_reconnect with one bell; the route keeps the WABA (`meta_channel_routes.waba_id`) because that webhook names only it. Meta app webhook fields smb_message_echoes, history, smb_app_state_sync and account_update are subscribed (2026-12-09). Customers with a WhatsApp username may show no number: the chat keys on the business-scoped user id (BSUID, `from_user_id` / `user_id`, e.g. EG.1234), its name is the profile name or @username, and replies go to `recipient` instead of `to` (`waRecipientKey`); no number means no order reply. Platform number username: requested CoCo.Orders 2026-12-09, refused 147002 (account not eligible; needs a higher messaging limit). Limits Meta sets for the merchant: groups not synced, broadcast lists closed, linked devices re-linked, 20 messages a second. A new Messenger/Instagram chat gets the contact name from Graph (`/{id}?fields=name`) once.
4. Channels saved with sealed tokens; a channel owned by another store is refused. The answer (or its Arabic error) shows in «ربط القنوات».
5. `DELETE /admin/meta/channels/{id}` removes the channel, its chats and its route.

## Sending (built)
Reply -> `messages` row `queued` + `meta_outbox`; worker `SendDue` at once (`events.Wake`; every 15 s as a safety net): WhatsApp `POST /{phone_id}/messages`, Messenger/Instagram `POST /me/messages` with the page token (WhatsApp with the system token; its failure never asks the merchant to reconnect); claimed in one short transaction (5-minute lease, no lock held while Meta answers), each send recorded on its own; retries 30 s, 1, 2, 4 min, then `failed` with a reason; Meta code 190 marks the channel `needs_reconnect`.

## Pictures, videos and voices (built, owner 2026-12-26; `media.go`)
- In: the webhook gives a media id (WhatsApp) or a link (Messenger, Instagram); the message is saved at once and its file queued in `chat_media_due`. The worker (`chat-media`, woken at once) copies it to R2 under a random name `<store>/chat/<year>/<month>/`, up to 25 MB, its kind read from the content (pictures, videos, sound, PDF; anything else is never stored). CoCo's token goes to Meta's file hosts only; links are read from public addresses only. 10 tries over about 4 hours, then the chat says the file cannot be shown.
- Out: `POST /conversations/{id}/media`, stored in R2, sent by link through `meta_outbox`. The browser makes pictures JPEG (the one kind all three take); a voice is Opus on WhatsApp (`voice: true`, WebM repacked as Ogg by `oggopus.go`, no conversion) and WAV on Messenger and Instagram.
- A file opens for whoever has its random address, like product pictures. Files go when the channel is removed (daily sweep) or the store is deleted.
- Not built: sending documents, media of old chats synced from the WhatsApp Business app.

## Tables (columns in `docs/03`)
`meta_channel_routes` (id to store, no RLS: the webhook reads it before a store is known; `waba_id`), `meta_inbound` (raw webhook bodies, no RLS, 7 days), and with tenant_id + RLS: `meta_channels`, `conversations`, `messages`, `meta_outbox`, `wa_contacts`, `wa_templates`, `wa_own_templates`, `meta_comment_*`, `meta_ad_links`, `ad_spend_daily`, `meta_audiences`, `meta_wa_order_events`.

## Scale and safety
- Server load (2026-12-05): the list reads `conversations.last_text`; filed webhook bodies are deleted after 7 days by the worker once a day (`Cleanup`); every change (new, sent, failed, read) is one live event with its `conversationId`, and a dashboard reads again only the list and the open chat it concerns. shortcut: the open chat reads its newest 200 messages again on its own events; fetch only newer ones when chats grow long.
- Meta loops (spend, audiences, WhatsApp order events; `tenants.go` `forTenants`): 8 stores at a time; audiences open only stores whose `ads_linked_tenants.audiences_due_at` is past (kept by trigger `trg_meta_audiences_due`, migration 0068); order events only stores in `wa_click_tenants` (ad chat in the last 8 days); a list with the same `fingerprint` as its last push is not sent. shortcut: a store's list is read whole into memory (1M customers about 100 MB); stream it if stores grow that big.
- Webhook does no work besides the signature check and one insert; the worker scales by more
  workers (`SKIP LOCKED`).
- Per-tenant isolation by RLS like every table; the webhook maps tenants only from `meta_channel_routes`.
- A token Meta revokes marks the channel `status = needs_reconnect` and «ربط القنوات» asks to
  reconnect.

## Reply window (plan C3, built)

- WhatsApp: 24 hours after the customer's last message. Messenger and Instagram: a person's reply in «الرسائل» up to 7 days; past 24 hours it goes out with `messaging_type: MESSAGE_TAG`, `tag: HUMAN_AGENT` (send.go `needsHumanAgent`). Automatic messages (comment answers) never use the tag. The chat shows a note while the tag is in use, and the closed note after the window.

## Comment auto-answer (plan M1, built)

- Owner 2026-12-05: comments are never shown in CoCo and never answered by hand. «الرسائل» > «الرد التلقائي», card «الرد التلقائي على التعليقات»: on/off, words (empty = every comment), public reply text, private message text.
- Per post (owner 2026-12-05): card «الرد حسب المنشور» lists the 25 latest posts of each page / Instagram account live from Meta (`GET /admin/meta/channels/{id}/posts`); a post can have its own rule (`meta_comment_post_rules`, PUT/DELETE `.../posts/{post}/reply`), used in place of the general rule.
- `meta_comment_reply` (one per store) and `meta_comment_answers` (one row per answered comment, so a retried webhook never answers twice), migration 0064.
- Webhooks: page field `feed` (subscribed on page connect; pages connected before need reconnect) and Instagram field `comments` (app webhook settings). Only new top-level comments by others are answered. Public reply: `/{comment}/comments` (Facebook), `/{comment}/replies` (Instagram); private: `/me/messages` with `recipient.comment_id`, page token. One try, failure kept in `error`.
- Meta set 2026-12-05: pages config 1465776461776223 has 10 permissions (adds pages_read_user_content, pages_manage_engagement, instagram_manage_comments); webhooks Page `feed` and Instagram `comments` subscribed (v27.0). Pages connected before must reconnect.

## Ads connect (plan A1, built)
- «ربط القنوات» > card «إعلانات ميتا»: only the button «ربط حساب الإعلانات» (`MetaAutoConnect`, owner 2026-12-06: no typed Meta pixel): `GET/PUT/DELETE /admin/meta/ads` (owner), connect through `connect-url?kind=ads`; Facebook returns to `/messages/channels`, which finishes it and opens `/channels?platform=meta` (scrolls to the card). Once connected, the card shows the connected account and its pixel.
- `meta_ad_links` (migration 0062, one per store): sealed token (seal id `ads`), ad account, pixel, status. One account with one pixel is chosen at once; otherwise the merchant picks from Meta lists (checked on the server).
- The chosen pixel and token are written into `store_settings.tracking.meta` with `source: "meta"`, so the existing server events use them; removing the link takes back only a `source: "meta"` pixel, a typed one stays.
- Spend (plan A3a): the worker reads `/{act}/insights` per campaign and day every 6 h into `ad_spend_daily` (migration 0063; first read 90 days, then the last 7 again); `ads_linked_tenants` lists stores to read. The campaign report uses it in place of typed Meta spend, marked «من Meta». A non-EGP account needs `fx_rate` (PUT `/admin/meta/ads/rate`), else the row shows «يلزم سعر التحويل».

## Audiences (plan A6, built)

- الإعلانات > الجماهير والكتالوج, card «جماهير Meta» (shown once ads are connected): three switches, `GET /admin/meta/audiences`, `PUT /admin/meta/audiences/{kind}` (owner).
- Lists: `buyers` (customer tier trusted/good, plus a 1% Egypt lookalike once 100+ people), `refusers` (tier risky/critical/blocked, to exclude), `carts` (abandoned carts of the last 30 days). Tiers come from `customer_rating` through `customers.tier`.
- Worker every 5 min (`SyncAudiences`): each switched-on list is pushed once a day; the audience is created once in the ad account (`/act_X/customaudiences`, `USER_PROVIDED_ONLY`), its people replaced (`/usersreplace`, 10,000 per call, schema PHONE). Phones leave only as SHA-256 of `20…` digits.
- `meta_audiences` (migration 0065). Another ad account starts the audiences again; disconnect deletes the rows (the audiences stay in the merchant's account). Meta errors are kept on the row in the merchant's words (Custom Audience terms not accepted: link to accept them).
- Covers ads_management in App Review. CoCo creates no ads.

## Catalog (plan K1, built)

- Card «كتالوج المنتجات في Meta» in الإعلانات > الجماهير والكتالوج, shown once ads are connected. The merchant picks a catalog of the business that owns the ad account, or CoCo makes one named after the store.
- CoCo adds a scheduled feed «CoCo Orders» to it (HOURLY, url `<PUBLIC_URL>/api/v1/feeds/<slug>.xml`) and asks one read at once; choosing another catalog deletes the old feed. «إيقاف التحديث» deletes the feed; the catalog stays in Meta.
- Routes GET/PUT/DELETE `/admin/meta/catalog` (`catalog.go`); columns catalog_id, catalog_name, feed_id on meta_ad_links (migration 0066). Needs catalog_management (in META_CONFIG_ADS).
- Not built: per-product status, update on each product change (hourly only), estimated_margin.

## WhatsApp order events (plan P4b, built)

- A WhatsApp message from a click-to-WhatsApp ad carries `referral.ctwa_clid`; it is kept on the conversation (`ctwa_clid`, `ctwa_at`, migration 0067).
- Worker every 5 min (`SyncWhatsAppOrders`, `waevents.go`): an order whose phone (last 10 digits) matches that chat within 7 days of the click goes to Meta once as Purchase (`action_source` business_messaging, value in EGP) on the WhatsApp account dataset (`/{waba}/dataset`, kept in `meta_channels.dataset_id`), with CoCo's system token; `meta_wa_order_events` keeps each order sent. Numbers connected before this need reconnecting to store `waba_id`.
- Permission: whatsapp_business_manage_events (App Review). Not built: retry of a failed send, events after Purchase.

## Order confirmation by the official number (plan W1/W2, built, owner 2026-12-06)
- Page «تأكيد الطلبات التلقائي» (`/confirmation`): offers only the official Meta number, in three top tabs (owner 2026-12-10): «الربط» `/confirmation`, «الإعدادات» `/confirmation/settings`, «القوالب» `/confirmation/templates` (template notices open it). CoCo Done (quick link) parked 2026-12-08 (owner: official only): not offered, `/confirmation/quick` opens the official page, back on only with `COCO_DONE=on`. Once one is connected the other is locked until «فصل وتغيير الطريقة»; the server refuses either way while the other is on (PUT confirmations 409 while QR linked, `whatsapp.Link` 409 while official is on).
- One WhatsApp connect (owner 2026-12-10, migration 0093 drops `meta_channels.inbox`): a number is connected once in «ربط القنوات», reaches the inbox, and is chosen for confirmations there or in the «الربط» tab (which only chooses; with no number it shows `ConnectFirst`). `connect-url` kinds are pages, whatsapp and ads; Meta returns to `/messages/channels` (the registered address), which opens «ربط القنوات».
- `metachannels/confirm.go`: GET/PUT/DELETE `/admin/meta/whatsapp/confirmations`; choosing a number creates every fixed template on its account (`templates.go`, `ensureTemplates`) and its review is kept in `wa_templates` (migration 0080). The worker sends the store's queued messages as templates (`wasend.go`, 50 a pass); a quick reply's payload goes to `orders.CustomerReply`.
- Message system (owner 2026-12-08): fixed templates for every store in light Egyptian copy (the waving hand only in greetings), one `coco_<key>` template per message (owner 2026-12-10: Meta refused copies with many values for their length, subcode 2388293), products on one line in `{items}` (first 3, then «و N منتجات أخرى»): order_confirm, order_confirm_pay (prepaid: one message, paying confirms), confirm_reminder (`_code`, `_short`), payment_reminder (`_code`), order_confirmed, payment_received, order_cancelled, order_shipped, order_delivered, cart_reminder_1..3. Codes show their value and a copy button. Link buttons open `https://<BASE_DOMAIN>/m/<token>` (`internal/msglinks`, migration 0079), resolved on tap to the store's current domain or slug, so links never break. Settings on the «تأكيد الطلبات التلقائي» page (templates tab `WATemplatesCards.tsx`, owner 2026-12-10: one card per part (تأكيد الطلب, الدفع المقدم, حالة الطلب, السلات المتروكة), each message a same-size tile drawn as a WhatsApp bubble without the bold stars, its review note on top and its buttons outside the bubble; `WAMessagesCards.tsx` on «الإعدادات»: confirm reminder, quiet hours); cart messages, quiet hours and free text on «السلات المتروكة»; the prepaid payment code and late transfer on CoCo Pay settings («تأخر التحويل»).
- Free text: a marketing message (cart, code) inside the customer's 24 hours goes as plain text with a link button at no marketing cost when `wa_messages.freeText` is on (default on).
- Queue (2026-12-08): the worker reads only stores in `wa_outbox_due` (trigger on insert, migration 0081). A message stays `handed` until Meta's answer is saved, so a restart loses nothing; a handed message is taken again after 2, 4 ... 60 minutes (also Meta's passing errors: busy, throttled, network), and fails after 6 tries; each passing reason is kept on the row (shown in the message log) and the final failure names the last one, such as a template still in review (2026-12-20). Final errors carry the merchant's reason and its fix (`send_errors.go` `metaFails`, one table for refused sends and "failed" webhooks); a failed confirmation or prepaid payment message puts the order in «يحتاج إجراء». Meta's message id is kept on the row (`wamid`, 0122): a "failed" status that arrives after "sent" fails the row and its order the same way (`saveStatus` -> `Sender.OnWhatsAppFailed` -> `orders.MarkSendFailed`). Delivery is at least once: a crash between Meta's accept and the save can send one message twice.
- Messages are fixed (owner): shown as previews with Meta's review; merchants turn the optional ones off (order_confirmed, payment_received, order_cancelled, order_shipped, order_delivered) and pick codes. Own wording per merchant (migration 0085, `wa_own_templates`): PUT/DELETE `/meta/whatsapp/templates/{key}`, sent to Meta as a new version (`coco_m_<key>_v<n>`) and sent in place of the base one once Meta approves it (no separate choice; `wa_messages.own` removed 2026-12-10). Parked (owner 2026-12-17, #216): the dashboard no longer offers it, the server code and table stay for a later update.
- Meta prices in US dollars, one place `metachannels/prices.go` with its date (the dashboard reads them, `lib/meta-prices.ts`) (service 0.0036, marketing 0.0644, replies first 1000 a month free; Egypt, from third-party copies of Meta's rate card; check Meta's CSV on update).
- Limit: text messages (replies) fail outside Meta's 24h window (code 131047, shown with the reason). A payment problem on the account (131042) is shown as such. A failure on CoCo's own platform number (no store owns it) is logged with Meta's reason (`platform whatsapp message failed`); Meta's raw answers stay in `meta_inbound`.

## Platform WhatsApp number (owner 2026-12-08, built)
CoCo's own number sends to store owners only (never to customers). Messaging account "CoCo Orders" WABA (id in `.access/IDS.md`) in business (id in `.access/IDS.md`), number +20 1554640730, phone id (id in `.access/IDS.md`) (`PLATFORM_WA_PHONE_ID`), Cloud API, sent with `META_SYSTEM_TOKEN` (`internal/platformwa`). Support stays on 01035036657 in the WhatsApp Business app, outside the API. A second account, display name only (no visible number, 2026-12-09): WABA (id in `.access/IDS.md`), phone id (id in `.access/IDS.md`), registered (PIN in `/etc/coco/wa-display-name.pin`), the three plan templates copied and in review; not used until the owner switches `PLATFORM_WA_PHONE_ID`.

| Template | Category | Values | Sent |
|---|---|---|---|
| `cocoorders_signup_code` | AUTHENTICATION, copy-code | code | sign-up, password reset (to create after Meta's account review; until it is approved codes go by email, then set `PLATFORM_WA_CODES=on`) |
| `cocoorders_plan_paid` | UTILITY | owner name, store, amount, until | after each paid payment (`cmd/api` OnPaid) |
| `cocoorders_plan_ending` | UTILITY | owner name, store, date | 7 days and 1 day before the end |
| `cocoorders_plan_expired` | UTILITY | owner name, store, date | at the end (within a week); a plain notice |
| `cocoorders_trial_started` | UTILITY | owner name, store, free week end | the day of sign-up (notice `trial_started`; created 2026-12-11, in review) |

Meta made `cocoorders_trial_ending` and `cocoorders_trial_ended` MARKETING (2026-12-11); they are not used: the free week's 3-day, 1-day and end messages use `cocoorders_plan_ending` and `cocoorders_plan_expired`. Delete both in WhatsApp Manager.

Meta moved `cocoorders_plan_reminder` and `cocoorders_plan_ended` to MARKETING ("renew" or "pay now" wording); the owner deleted both (2026-12-08). Marketing goes by email: the pay reminder (a day after sign-up, never paid) is an email (`billing/pay_email.go`). Keep WhatsApp texts as plain notices of the merchant's own subscription.

All UTILITY ones: header «كوكو أوردرز», footer «فريق كوكو أوردرز», Egyptian wording approved by the owner, one URL button to `/settings/subscription`; dates as «يوم الخميس 2027/12/09» (`platformwa.Day`). Names deleted on 2026-12-08 (`coco_sub_*`, `cocoorders_sub_*`, `cocoorders_subscription_*`, `cocoorders_pay_reminder`, `cocoorders_plan_reminder`, `cocoorders_plan_ended`) are blocked by Meta for 30 days. The system token cannot delete templates (WhatsApp Manager can).

## Keys and settings (where each lives, how to get it again)
Server file `/etc/coco/coco.env` (never in git; before each change a copy `coco.env.bak-before-*` is kept next to it). The owner keeps no copy; none is needed:

| Name | Secret | Where it comes from | Lost? |
|---|---|---|---|
| `META_APP_ID` 1806502307135730 | no | Meta app | in this file |
| `META_CONFIG_PAGES` 1465776461776223 | no | Facebook Login for Business config "CoCo Facebook and Instagram" (user token, 10 permissions) | in this file |
| `META_CONFIG_WHATSAPP` 1171542735241468 | no | WhatsApp Embedded Signup config | in this file |
| `META_CONFIG_ADS` 2236307540635846 | no | Facebook Login for Business config "CoCo Ads and Catalog" (system-user token, never expires; ad accounts required, catalogs, pixels; ads_management, ads_read, business_management, catalog_management) | in this file |
| `META_SYSTEM_USER_ID` 122108145621562012 (fixed 2026-12-09; the old 61596860386570 was wrong and broke WhatsApp connect) | no | Business settings > System users > `cocoplatform` (Admin, app CoCo Orders full control) | in this file |
| `META_APP_SECRET` | yes | Meta app > Settings > Basic > App secret | shown again there any time (Facebook password); put it back with `tools/set-meta-secret.ps1` |
| `META_VERIFY_TOKEN` | yes | made by `tools/set-meta-secret.ps1` | `set-meta-secret.ps1 -ShowToken` reads it from the server; or make a new one and paste it again in the 3 webhook settings of the Meta app |
| `META_SYSTEM_TOKEN` | yes | System user `cocoplatform` > إنشاء رمز (never expires; whatsapp_business_messaging, whatsapp_business_management, business_management) | Meta never shows it again: make a new one the same way and run `tools/set-meta-system-token.ps1` (set 2026-12-05, checked: Graph `/me` = cocoplatform, 3 permissions granted) |
| `PLATFORM_WA_PHONE_ID` (id in `.access/IDS.md`) | no | CoCo's own number (section Platform WhatsApp number) | in this file |
| `PLATFORM_WA_CODES` | no | `on` sends sign-up codes on WhatsApp once the auth template is approved; unset = email | in this file |
| `PLATFORM_WA_GRAPH_URL` | no | tests only (fake Graph address); unset in production | - |
| `APP_SECRET` (CoCo Orders' own) | yes | server only | seals every channel token: if it changes, every store must connect its channels again |

Secrets are typed only by the owner into the scripts (input hidden), never in chat or a web field by Claude. The scripts work on Windows PowerShell 5.1 (#63). A copy of `/etc/coco/coco.env` goes with every off-server backup, encrypted (`docs/10`).

## Left before going live
- A real WhatsApp connect test from «ربط القنوات» after the `META_SYSTEM_USER_ID` fix (2026-12-09): register, subscribed_apps and the 16 templates on the client WABA.
- A real comment answered on a reconnected page (pages connected before 2026-12-05 must reconnect for the new permissions).
- A real picture, video and voice both ways on each channel from a real customer phone.
- Each merchant: number on the WhatsApp Business Platform, and a payment method in Meta for messages the store starts.
- «إنشاء طلب»: AI provider and its key (owner picks).
- App Review: WhatsApp first (4 permissions, `docs/16`), the other 16 later; app unpublished, not submitted (2026-12-09).
- 2,000 tier: then the sign-up code template and the CoCo.Orders username.
