# 17. Meta channels: unified inbox

Built: migrations 0059-0060, `internal/metachannels` (webhook, worker `Process`, connect flow, inbox API, sender `SendDue`), dashboard page «الرسائل» (`components/messages/`). Not built: images and other media, delivered/read status from status webhooks, «إنشاء طلب» (AI).

Owner agreed the feature 2026-12-05 (`plans/handoffs/PLAN_inbox_meta.md`, progress there). Live on the server;
server env META_APP_SECRET + META_VERIFY_TOKEN set with `tools/set-meta-secret.ps1`. Meta app: CoCo Orders, id 1806502307135730, Tech Provider, business portfolio
994923433300288.

## What the merchant gets
- Page «الرسائل», tab «القنوات» (owner only, owner 2026-12-05: a module's settings live in its own page): «ربط واتساب» (Embedded Signup) and «ربط فيسبوك وإنستجرام» (one Facebook login brings each chosen page and its Instagram account). Any number of channels per store.
- Page «الرسائل», tab «المحادثات» (permission inbox.reply): every chat of every channel, newest first, channel mark, unread count; open and reply with text; outside the 24-hour window the reply box is replaced by a note.
- In a chat, «إنشاء طلب»: AI reads the chat and fills the order create form; the merchant reviews and
  saves; saving goes through the order engine like any order.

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
    token, retries with backoff, records delivered / read from status webhooks.
  - `extract.go`: «إنشاء طلب» sends the last messages to the AI model, gets JSON (name, phone,
    governorate, address, product names + quantities); phone through `isEgyptMobile`, products matched
    to the store catalog; returns a draft only, never saves.
- Dashboard: `src/components/messages/` (`MessagesPage` with tabs, `ConversationsView`, `ChannelsView`), data through `src/lib/api/inbox-api.ts`; live event `inbox.message` reloads the chat screens.

## Connect flow (built)
1. `GET /admin/meta/connect-url?kind=pages|whatsapp` (owner) answers the Facebook dialog address with `config_id` and a state signed with APP_SECRET (store + kind + time, 15 minutes).
2. Facebook returns to the dashboard `/messages/channels?code&state`; the signed-in dashboard sends them to `POST /admin/meta/connect` (owner). The state must name the signed-in store, so a link started by another store cannot take this merchant's pages. Pages: the code becomes a long-lived user token (failure stops the connect); WhatsApp: the business token as it comes.
3. pages: `/me/accounts` -> each page (Messenger) and its `instagram_business_account`; each page subscribed to `messages,message_echoes`. whatsapp: `/debug_token` granular scopes -> WABA ids -> `/phone_numbers`, WABA subscribed, each number registered.
4. Channels saved with sealed tokens; a channel owned by another store is refused. The answer (or its Arabic error) shows in the tab.
5. `DELETE /admin/meta/channels/{id}` removes the channel, its chats and its route.

## Sending (built)
Reply -> `messages` row `queued` + `meta_outbox`; worker `SendDue` every 2 s: WhatsApp `POST /{phone_id}/messages`, Messenger/Instagram `POST /me/messages` with the page token; claimed in one short transaction (5-minute lease, no lock held while Meta answers), each send recorded on its own; retries 30 s, 1, 2, 4 min, then `failed` with a reason; Meta code 190 marks the channel `needs_reconnect`.

## Tables (tenant_id + RLS on all, migration 0059+)
- `meta_channels`: id, tenant_id, kind (whatsapp | messenger | instagram), external_id (page id /
  phone number id / IG id, unique), name, sealed_token, status, connected_at.
- `meta_inbound`: id, received_at, body jsonb, processed_at, error. Not tenant data until mapped;
  kept 7 days.
- `conversations`: id, tenant_id, channel_id, contact_external_id, contact_name, contact_phone,
  last_message_at, last_customer_message_at (24-hour window), unread, customer_id (nullable).
- `messages`: id, tenant_id, conversation_id, external_id (unique per channel), direction, kind,
  text, media_key (object storage), status, created_at. Index (tenant_id, conversation_id, created_at).
- `meta_outbox`: id, tenant_id, conversation_id, payload, attempts, next_try_at, sent_at, error.

## Scale and safety
- Server load (2026-12-05): the list reads `conversations.last_text`; filed webhook bodies are deleted after 7 days by the worker once a day (`Cleanup`); every change (new, sent, failed, read) is one live event with its `conversationId`, and a dashboard reads again only the list and the open chat it concerns. shortcut: the open chat reads its newest 200 messages again on its own events; fetch only newer ones when chats grow long.
- Webhook does no work besides the signature check and one insert; the worker scales by more
  workers (`SKIP LOCKED`).
- Media downloaded by the worker to object storage (R2), never served from Meta links.
- Per-tenant isolation by RLS like every table; the webhook maps tenants only from `meta_channels`.
- A token Meta revokes marks the channel `status = needs_reconnect` and the settings tab asks to
  reconnect.

## Order of work (PLAN M06, M07)
1. Migration + `metachannels` connect / seal / webhook / worker, with tests (signature, duplicate
   webhook, tenant mapping, outbox retry).
2. Settings «القنوات» and page «الرسائل» (text first, then images).
3. «إنشاء طلب» extraction.
4. Screencasts per permission for App Review (M08).

## Needs from the owner before going live
- Server env: `META_APP_SECRET`, `META_VERIFY_TOKEN` (set 2026-12-05); `META_APP_ID`, `META_CONFIG_PAGES`, `META_CONFIG_WHATSAPP` (still to set, never in git).
- Meta app: two Facebook Login for Business configurations (pages + Instagram permissions; WhatsApp Embedded Signup), and the redirect `<PUBLIC_URL>/messages/channels` (`https://dashboard.<BASE_DOMAIN>/messages/channels`) in Valid OAuth Redirect URIs.
- Webhook URL in the Meta app: `https://<BASE_DOMAIN>/api/v1/webhooks/meta`.
- AI provider and its key for «إنشاء طلب».
