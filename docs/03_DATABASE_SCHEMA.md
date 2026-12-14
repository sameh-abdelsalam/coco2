# 03. Database Schema & Data Integrity Architecture

> The PostgreSQL 18 tables and Redis keys that exist (migrations `0001` to `0109` in `services/api/migrations`). The migrations are the final word; change this file with every new migration.

---

## 1. Core Conventions

1. **Multi-Tenancy:** Every tenant-scoped table has `tenant_id UUID NOT NULL REFERENCES tenants(id)` with PostgreSQL Row-Level Security (`app.current_tenant_id`) and mandatory `tenant_id` predicates in queries.
2. **Money Precision:** All monetary amounts in PostgreSQL are stored as **integer piasters (`BIGINT`)** (`1 EGP = 100 piasters`). API responses convert piasters to EGP numbers to preserve the frontend JSON contract.
3. **Immutable Ledger:** `order_money_ledger` rows are append-only (`INSERT` only; never `UPDATE` or `DELETE`).
4. **JSONB for Complex Nested Configs:** Deeply nested per-merchant settings (`store_settings`, `integration.settings` rates/policies/billing) use `JSONB` with Go-level validation so schema evolution remains clean.
5. **Extensions:** `pgcrypto`, `citext`, `pg_stat_statements` (already enabled on the server).

---

## 2. Entity Relationship Overview

```mermaid
erDiagram
    TENANTS ||--o{ USERS : has
    TENANTS ||--o{ STORE_SETTINGS : configures
    TENANTS ||--o{ CATEGORIES : owns
    TENANTS ||--o{ PRODUCTS : catalogs
    PRODUCTS ||--o{ PRODUCT_VARIANTS : has
    TENANTS ||--o{ CUSTOMERS : tracks
    TENANTS ||--o{ DISCOUNTS : offers
    TENANTS ||--o{ INTEGRATIONS : installs
    TENANTS ||--o{ ORDERS : receives
    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDERS ||--o{ ORDER_MONEY_LEDGER : records
    ORDERS ||--o{ ORDER_HISTORY : logs
    TENANTS ||--o{ INCOMING_TRANSFERS : receives
    TENANTS ||--o{ RETURN_CASES : manages
    RETURN_CASES ||--o{ RETURN_ITEMS : includes
    TENANTS ||--o{ DAMAGED_ITEMS : tracks
    TENANTS ||--o{ COLLECTIONS : tracks
    TENANTS ||--o{ ABANDONED_CARTS : tracks
    TENANTS ||--o{ TRACKING_EVENTS : logs
```

---

## 3. PostgreSQL Table Specifications

### 3.1 Auth, Tenants & Idempotency
- **`tenants`**: `id UUID PK`, `slug CITEXT UNIQUE`, `name TEXT`, `plan TEXT DEFAULT 'free'`, `status TEXT DEFAULT 'active'`, `created_at TIMESTAMPTZ`.
- **`users`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `name TEXT NOT NULL`, `phone TEXT UNIQUE` (sign-in mobile, `0077`), `email CITEXT UNIQUE` (nullable since `0077`), `password_hash TEXT NOT NULL`, `role TEXT NOT NULL CHECK (role IN ('owner', 'employee'))`, `active BOOLEAN DEFAULT true`, `created_at TIMESTAMPTZ`.
- **`idempotency_keys`**: `tenant_id UUID NOT NULL`, `key TEXT NOT NULL`, `method TEXT NOT NULL`, `path TEXT NOT NULL`, `status_code INT`, `response_body JSONB`, `created_at TIMESTAMPTZ`, `PRIMARY KEY (tenant_id, key)`.

### 3.2 Settings & Integrations
- **`store_settings`**: `tenant_id UUID PK`, `store JSONB NOT NULL`, `style JSONB NOT NULL`, `tracking JSONB NOT NULL`, `confirmation JSONB NOT NULL`, `order_flow JSONB NOT NULL`, `owner_pin_hash TEXT`, `updated_at TIMESTAMPTZ`.
- **`integrations`**: `id TEXT NOT NULL`, `tenant_id UUID NOT NULL`, `kind TEXT NOT NULL CHECK (kind IN ('payment', 'shipping'))`, `name TEXT NOT NULL`, `summary TEXT`, `how_it_works TEXT`, `mark TEXT`, `tile TEXT`, `logo TEXT`, `installed BOOLEAN DEFAULT false`, `enabled BOOLEAN DEFAULT false`, `settings JSONB NOT NULL DEFAULT '{}'::jsonb`, `updated_at TIMESTAMPTZ`, `PRIMARY KEY (tenant_id, id)`.

### 3.3 Catalog & Discounts
- **`categories`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `name TEXT NOT NULL`, `slug TEXT NOT NULL`, `description TEXT`, `image TEXT`, `status TEXT NOT NULL CHECK (status IN ('published', 'hidden'))`, `created_at TIMESTAMPTZ`, `UNIQUE (tenant_id, name)`, `UNIQUE (tenant_id, slug)`.
- **`products`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `name TEXT NOT NULL`, `code TEXT NOT NULL`, `category_name TEXT NOT NULL DEFAULT 'بدون تصنيف'`, `image TEXT`, `images JSONB DEFAULT '[]'::jsonb`, `description TEXT`, `status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft'))`, `has_variants BOOLEAN NOT NULL DEFAULT false`, `store_page JSONB`, `shipping_dims JSONB`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`, `UNIQUE (tenant_id, code)`.
- **`product_variants`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE`, `name TEXT NOT NULL`, `sku TEXT NOT NULL`, `price_piasters BIGINT NOT NULL`, `compare_at_price_piasters BIGINT`, `cost_price_piasters BIGINT`, `stock INT NOT NULL DEFAULT 0`, `image TEXT`, `UNIQUE (tenant_id, sku)`.
- **`discounts`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `code TEXT NOT NULL`, `type TEXT NOT NULL CHECK (type IN ('percent', 'fixed'))`, `value BIGINT NOT NULL` (percent 1..100 or piasters), `min_subtotal_piasters BIGINT`, `max_uses INT`, `used INT NOT NULL DEFAULT 0`, `active BOOLEAN NOT NULL DEFAULT true`, `starts_at DATE`, `ends_at DATE`, `created_at TIMESTAMPTZ`, `UNIQUE (tenant_id, code)`.

### 3.4 Customers
- **`stock_movements`** (migration 0035): every change of a variant's stock with `change`, `stock_after`, `reason` (order, release, return, edit, initial), `reference` (order number) and `created_by`. **`notifications`**: the bell (`kind`, `title`, `body`, `link`); who read which is in `notification_reads` (0108).
- **`customers`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `name TEXT NOT NULL`, `phone TEXT NOT NULL`, `alt_phone TEXT`, `has_whatsapp BOOLEAN NOT NULL DEFAULT true`, `governorate TEXT NOT NULL`, `address TEXT NOT NULL DEFAULT ''`, `delivered_orders INT NOT NULL DEFAULT 0`, `refused_orders INT NOT NULL DEFAULT 0`, `returned_orders INT NOT NULL DEFAULT 0`, `open_orders INT NOT NULL DEFAULT 0`, `notes TEXT`, `blocked BOOLEAN NOT NULL DEFAULT false` and `blocked_reason TEXT NOT NULL DEFAULT ''` (migration 0030: the store refuses orders from a blocked number), `created_at TIMESTAMPTZ`, `UNIQUE (tenant_id, phone)`. The delivery rating is never stored: `customer_rating(tenant, phone digits, blocked)` (migration 0034) computes it from the orders; `orders.customer_tier` keeps the tier decided when the order's confirmation started.

### 3.5 Orders, Ledger, Transfers & History
- **`orders`**:
  - `id UUID PK`, `tenant_id UUID NOT NULL`, `order_number TEXT NOT NULL` (`UNIQUE (tenant_id, order_number)`), `order_date DATE NOT NULL`, `created_at TIMESTAMPTZ`
  - `channel TEXT NOT NULL DEFAULT 'store' CHECK (channel IN ('store', 'manual'))`
  - `source TEXT NOT NULL DEFAULT 'direct'`, `source_label TEXT NOT NULL`, `source_color TEXT NOT NULL`
  - `customer_id UUID REFERENCES customers(id)`, `customer_name TEXT NOT NULL`, `customer_phone TEXT NOT NULL`, `customer_alt_phone TEXT`, `customer_city TEXT NOT NULL`, `customer_governorate TEXT`, `customer_area TEXT`, `customer_address TEXT`, `customer_has_whatsapp BOOLEAN DEFAULT true`
  - `delivery_success_rate INT NOT NULL DEFAULT 100`
  - `items_count INT NOT NULL DEFAULT 0`, `items_summary TEXT NOT NULL DEFAULT ''`
  - `total_piasters BIGINT NOT NULL`, `shipping_fee_piasters BIGINT NOT NULL DEFAULT 0`, `previous_due_piasters BIGINT NOT NULL DEFAULT 0`, `discount_code TEXT`, `code_discount_piasters BIGINT NOT NULL DEFAULT 0`, `currency TEXT NOT NULL DEFAULT 'ج.م'`
  - `payment_method TEXT NOT NULL CHECK (payment_method IN ('online', 'cod'))`, `payment_plan TEXT NOT NULL DEFAULT 'cod' CHECK (payment_plan IN ('cod', 'wallet', 'deposit'))`, `payment_channel TEXT`, `deposit_amount_piasters BIGINT NOT NULL DEFAULT 0`
  - `delivery_status TEXT NOT NULL DEFAULT 'new'`, `confirmed_by TEXT CHECK (confirmed_by IN ('manual', 'auto'))`, `cancelled_by TEXT CHECK (cancelled_by IN ('manual', 'auto'))`
  - `stock_held BOOLEAN NOT NULL DEFAULT false`
  - `carrier TEXT NOT NULL DEFAULT ''`, `carrier_label TEXT NOT NULL DEFAULT ''`, `tracking_number TEXT NOT NULL DEFAULT ''`
  - `transfer JSONB` (`TransferCheck`: `state`, `amount` in piasters or EGP mapped on boundary, `channel`, `deadline`, `reference`, `failReason`, `remindedAt`)
  - `confirmation JSONB` (`ConfirmationCheck`: `state`, `channel`, `sentAt`, `customerNote`)
  - `lost JSONB` (`LostRecord`)
  - `attribution JSONB` (`OrderAttribution`)
  - `pricing JSONB` (`OrderPricing`, migration 0049, 2026-12-02): every amount the total was made from (products, code discount, transfer discount, shipping and free shipping, cash on delivery fee, payment method fee, carried amount, total); NULL on older orders
  - `notes TEXT`
- **`order_items`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE`, `product_id UUID`, `variant_id UUID`, `name TEXT NOT NULL`, `variant TEXT`, `quantity INT NOT NULL`, `unit_price_piasters BIGINT NOT NULL`, `image TEXT`.
- **`order_money_ledger`** (append-only): `id UUID PK`, `tenant_id UUID NOT NULL`, `order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE`, `at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `kind TEXT NOT NULL CHECK (kind IN ('transfer', 'credit', 'cod_collected', 'refund', 'remittance', 'compensation', 'charge'))`, `amount_piasters BIGINT NOT NULL`, `fee_piasters BIGINT NOT NULL DEFAULT 0`, `channel TEXT`, `reference TEXT`, `actor_by TEXT`, `note TEXT`.
- **`order_history`** (append-only): `id UUID PK`, `tenant_id UUID NOT NULL`, `order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE`, `at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `kind TEXT NOT NULL`, `text TEXT NOT NULL`.
- **`incoming_transfers`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `channel TEXT NOT NULL`, `amount_piasters BIGINT NOT NULL`, `reference TEXT NOT NULL`, `sender TEXT NOT NULL`, `received_at TIMESTAMPTZ NOT NULL`, `order_id UUID REFERENCES orders(id)`, `UNIQUE (tenant_id, channel, reference)`.

### 3.6 Returns, Damaged Goods & Collections
- **`return_cases`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `type TEXT NOT NULL CHECK (type IN ('refusal', 'return', 'exchange'))`, `order_id UUID REFERENCES orders(id)`, `order_number TEXT NOT NULL`, `customer_name TEXT NOT NULL`, `customer_phone TEXT NOT NULL`, `governorate TEXT NOT NULL`, `fault_by TEXT NOT NULL CHECK (fault_by IN ('customer', 'store'))`, `reason TEXT`, `shipping_cost_piasters BIGINT NOT NULL DEFAULT 0`, `customer_share_piasters BIGINT NOT NULL DEFAULT 0`, `paid_by_customer_piasters BIGINT NOT NULL DEFAULT 0`, `surcharge_piasters BIGINT NOT NULL DEFAULT 0`, `status TEXT NOT NULL`, `money_status TEXT NOT NULL`, `case_date DATE NOT NULL`, `notes TEXT`, `return_tracking TEXT`, `carried_to_order TEXT`, `received BOOLEAN NOT NULL DEFAULT false`, `exchange_order_id UUID REFERENCES orders(id)`, `exchange_order_number TEXT`, `created_at TIMESTAMPTZ`.
- **`return_items`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `return_case_id UUID NOT NULL REFERENCES return_cases(id) ON DELETE CASCADE`, `name TEXT NOT NULL`, `variant TEXT`, `quantity INT NOT NULL`, `unit_price_piasters BIGINT NOT NULL`, `condition TEXT NOT NULL CHECK (condition IN ('good', 'damaged', 'customer_damaged'))`.
- **`damaged_items`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `product_name TEXT NOT NULL`, `variant TEXT`, `quantity INT NOT NULL`, `unit_cost_piasters BIGINT NOT NULL`, `source TEXT NOT NULL CHECK (source IN ('return', 'warehouse', 'shipping'))`, `order_number TEXT`, `return_id UUID REFERENCES return_cases(id)`, `reason TEXT`, `item_date DATE NOT NULL`, `status TEXT NOT NULL CHECK (status IN ('pending', 'written_off', 'repaired', 'to_supplier', 'claimed'))`, `created_at TIMESTAMPTZ`.
- **`collections`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `order_id UUID REFERENCES orders(id)`, `order_number TEXT NOT NULL`, `customer_name TEXT NOT NULL`, `holder TEXT NOT NULL`, `holder_type TEXT NOT NULL CHECK (holder_type IN ('company', 'courier'))`, `amount_piasters BIGINT NOT NULL`, `fees_piasters BIGINT NOT NULL DEFAULT 0`, `status TEXT NOT NULL CHECK (status IN ('out_for_delivery', 'held', 'remitted', 'short'))`, `collected_at DATE`, `remitted_at DATE`, `remittance_ref TEXT`, `short_amount_piasters BIGINT`, `created_at TIMESTAMPTZ`.

### 3.7 Abandoned Carts & Ad Tracking
- **`abandoned_carts`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `customer_name TEXT NOT NULL`, `phone TEXT NOT NULL`, `items JSONB NOT NULL`, `source TEXT`, `last_activity TIMESTAMPTZ NOT NULL`, `status TEXT NOT NULL CHECK (status IN ('abandoned', 'recovered_self', 'recovered_whatsapp'))`, `order_number TEXT`, `first_msg_sent_at TIMESTAMPTZ`, `second_msg_sent_at TIMESTAMPTZ`.
- **`tracking_events`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `platform TEXT NOT NULL CHECK (platform IN ('meta', 'tiktok', 'google', 'snapchat'))`, `event TEXT NOT NULL`, `order_number TEXT`, `at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `ok BOOLEAN NOT NULL`, `error TEXT`.

### 3.8 Store connection (migration `0023_store_keys`, storefront plan S1)
- **`store_keys`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `kind TEXT CHECK (kind IN ('public', 'secret'))`, `name TEXT`, `display TEXT NOT NULL` (the whole public key; the start of a secret key), `secret_hash BYTEA NOT NULL` (SHA-256 of the whole key), `created_at`, `last_used_at` (written at most once a minute), `revoked_at`. One live public key per store (partial unique index). Keys are `pk_live_` / `sk_live_` + tenant id without dashes + `_` + 32 random bytes.
- **`storefront_carts`** (migration `0024`, plan S2): `id UUID PK` (the store keeps only this), `tenant_id`, `items JSONB` (`[{productId, variantId, quantity}]`, never prices), `governorate`, `area`, `payment_method`, `plan`, `coupon`, `customer_name`, `customer_phone`, `order_id`, `order_number` (set once the cart becomes an order), `created_at`, `updated_at`. Forced row-level security.
- **`store_domains`** (migration 0032, platform table without row security, like `tenants`): `tenant_id UUID PK`, `domain CITEXT UNIQUE`, `status` (`pending`, `issuing`, `ready`, `active`, `failed`; `ready` (0107): certificate made by TXT while the previous website still has the domain), `dns_order JSONB` (0107, the open certificate order with its TXT records), `away` (0107, an active domain whose record left the platform), `message`, `with_www`, `attempts`, `next_check_at` (indexed), `checked_at`, `cert_pem`, `key_sealed BYTEA` (AES-GCM with a key from APP_SECRET), `cert_expires_at`, `created_at`, `updated_at`. **`acme_challenges`**: `token PK`, `key_auth`, `expires_at`. **`acme_account`**: one row, `key_sealed`.
- **`store_old_links`** (migration 0107, row security): addresses of a store's previous website. `tenant_id`, `id UUID`, `path TEXT` (as `oldlinks.Key` writes it: no host, decoded, lower case; at most 1000 bytes, unique in the store), `target TEXT` (a page of the store, one slash first), `created_at`; PK `(tenant_id, id)`.
- **`store_origins`**: `tenant_id`, `host CITEXT` (`mystore.com` or `localhost:3000`, stored without `www.`), `created_at`; primary key `(tenant_id, host)`. Both tables force row-level security.

---
### 3.9 Added by later migrations

- **`whatsapp_links`** (`0011`): `tenant_id PK`, `state` (connected, disconnected, logged_out, banned), `detail`, `connected_since` (a new number warms up over a week), `updated_at`.
- **Meta channels** (`0059`, docs/15): `meta_channel_routes` (`external_id` -> `tenant_id`, no RLS: the webhook maps a store before any tenant is known), `meta_inbound` (raw signed webhook bodies, `processed_at`, `error`; no RLS), and tenant tables with forced RLS: `meta_channels` (`kind` whatsapp/messenger/instagram, `external_id` unique, `sealed_token` AES-GCM bound to store + channel, `status`), `conversations` (unique `channel_id` + `contact_external_id`, `last_message_at`, `last_customer_message_at`, `unread`), `messages` (unique `channel_id` + `external_id`, `direction` in/out, `kind`, `text`, `status`).
- **Meta outbox** (`0060`): `meta_outbox` (`message_id` -> queued reply in `messages`, `tenant_id`, `attempts`, `next_try_at`; ids only, no RLS, so one sender reads every store's due replies with SKIP LOCKED); `messages.error` (why a reply failed, shown in the chat).
- `0061`: `conversations.last_text` (the list reads it, no per-chat message lookup); index on `meta_inbound.processed_at` for the daily cleanup.
- **`whatsapp_outbox`** (`0011`, `poll JSONB` from `0014`): `id`, `tenant_id`, `order_id`, `kind`, `phone` (international digits), `text`, `poll`, `status` (queued, handed, sent, failed), `attempts`, `error`, `created_at`, `handed_at`, `data` (`0080`). Written in the order's transaction, sent by `coco-worker`: a message stays handed until Meta answers, a handed one is taken again after 2, 4 ... 60 minutes (a restart or Meta busy), and fails with a reason after 6 tries.
- **`manager_totp`** (`0012`): `(tenant_id, user_id) PK`, `secret_enc` (AES-256-GCM), `status` (pending, active), `last_step` (one use per code), `failed_attempts`, `locked_until`, `created_at`, `activated_at`. Batch approvals from `0013`.
- **`manager_auth_audit`** (`0012`): one line per code attempt and per link or unlink (`actor`, `action`, `entity`, `result`, `reason`, `manager`, `created_at`). Never the secret or the code.
- **`pay_devices`** (`0015`): CoCo Pay phones: `id`, `tenant_id`, `user_id`, `name`, `secret_hash` (the device key), `created_at`, `last_seen_at`, `revoked_at`. `0016` adds the sender's phone to incoming transfers.
- **`pay_links`** (`0017`): `(tenant_id, order_id) PK`, `token` unique per store. **`pay_codes`** (`0019`): `code PK` (8 characters), `tenant_id` — finds the store from the short code before row-level security applies.
- **`op_counters`** (`0020`): `(tenant_id, kind) PK`, `last`: running numbers for CL and TR. Every other record number comes from the trigger `assign_number` (`0018`, `0021`).
- **`team_activity`** (`0022`): `id`, `tenant_id`, `user_id`, `action`, `order_id`, `at`: feeds the team performance report. `0022` also adds member permissions.
- `0025_store_links` rewrites existing store links to `<domain>/store/<slug>`; `0046_store_links_new_domain` moves them from `kokoorders.online` to `cocoorders.com` (2026-11-30).
- `0073_drop_owner_pin`: drops `tenants.owner_pin_hash`, unused since the owner PIN was removed.
- `0027_carts_complete` (2026-11-28): `storefront_carts.attribution`, `step`, `recovery_token` (unique, the recovery link), `visits`; `abandoned_carts.value`, `step`, `attribution`, `governorate`, `score`, `third_sent_at`, `messages_sent`, `recovered_total`, `recovered_at`, `created_at`. Recovery settings in `store_settings.cart_recovery` (`0026`).
- `0028_ads` (2026-11-28): `ad_events` (one row per platform and event, unique `(tenant_id, platform, event_id)`, `payload`, `status pending | sent | failed`, `attempts`, `next_at`, `error`, `test`), `ad_signals` (`(tenant_id, order_id, signal)`), `ad_link_codes` (code to store, no row security, like `pay_codes`), `ad_links` (`code`, `name`, `url`, `platform`, `clicks`), `ad_spend` (`month`, `platform`, `campaign`, `amount`); `storefront_carts.client_ip`, `user_agent`. Forced row-level security on all but `ad_link_codes`.
- `0029_store_theme` (2026-11-28): `store_themes` (`tenant_id PK`, `slug`, `sections JSONB`, `theme_data JSONB`, `style`, `trusted`, `updated_at`), forced row-level security.
- `0031_carrier_accounts`: **`carrier_account_entries`**: the running account with each shipping company: `integration_id`, `kind` (charge, paid, topup, payment, adjust), `amount` and `amount_after` in piasters, `channel`, `reference`, `note`, `created_by`, `created_at`.
- `0036_webhooks`: **`webhook_endpoints`** (`url`, `secret_sealed` encrypted and `secret_end` since `0076`, `events TEXT[]`, `active`) and **`webhook_deliveries`** (one row per event sent to an endpoint: `event`, `payload`, `status` pending, sent, failed, `attempts`, `next_at`, `response_code`, `error`, `sent_at`), sent by `coco-worker`.
- `0037_ai_tools`: **`ai_tool_tokens`**: keys for the merchant's own AI tool connected through CoCo Orders' MCP server, opening only the store design tools (`name`, `token_hash` unique, `token_end` the last characters shown, `last_used_at`); only the SHA-256 is kept, looked up before the store is known so no row security.
- `0039_carriers`: **`merchant_carrier_credentials`** (`(tenant_id, carrier, environment) PK`, environment test or prod, `encrypted_blob` the encrypted company keys, `key_version`, `status` ok or reconnect_required, `last_health_check_at`); **`carrier_shipments`** (`order_id`, `carrier`, `tracking_number` unique per store and company, `status`, `raw`, `cod_piasters`, `cost_piasters`, `label` and `label_format`, `attempts`, `exception_reason`, `events JSONB`); **`cod_receivables`** (one per shipment: `expected_cod_piasters`, `collected_piasters` and `collected_at`, `remitted_piasters`, `remittance_ref`, `fees_piasters`, `status` starting at expected).
- `0040_import_templates`: **`import_templates`** (`(tenant_id, target, fingerprint) PK`): the column mapping a merchant chose for a file shape, reused the next time the same columns come (`name`, `mapping JSONB`).
- `0044_orders_updated_at`: **`ad_signal_marks`** (`tenant_id PK`, `checked_at`): the last time each store's ad signals were read, so a run reads only orders changed since (`orders.updated_at`, same migration).
- `0054_phone_digits`: stored generated columns `orders.customer_phone_digits`, `customer_alt_phone_digits`, `sweep_due` , `customers.phone_digits`, `alt_phone_digits` and `return_cases.customer_phone_digits`, each with an index; every phone comparison and the worker's sweep use them, because row-level security keeps PostgreSQL from using an index on `regexp_replace()` or `->>` (load test 2026-12-03). `customer_rating()` and `coco_refresh_customer_tier()` read them.
- `0055_order_counts_search`: table `order_tab_counts` (row security): the trigger `orders_tab_counts` appends +1 / -1 on every order write (never updates a shared row, so writes never wait or deadlock), the list reads the sum and folds a store's rows when they pass 200; stored column `orders.search_text` (lower-case number, name, phone, city, tracking) for the orders search, the four trigram search indexes dropped (row security never lets LIKE use them); indexes `idx_items_tenant_order`, `idx_collections_summary`, `idx_collections_holder` (load test 2026-12-03).
- `0056_report_indexes`: covering indexes `idx_orders_report` (tenant, created_at, with delivery status, total, carrier; replaces `idx_orders_tenant_created`) and `idx_return_cases_summary` (returns page counters and sums), so reports and the returns page read the index, not the table (load test 2026-12-03).
- `0057_order_item_cost`: `order_items.unit_cost_piasters` (cost at sale time), `orders.shipping_cost_piasters`, `orders.shipping_billing` (for profit reports).
- `0058_transfer_suspect`: `incoming_transfers.suspect` (a receipt that never confirms by itself).
- `0062_meta_ad_links`: **`meta_ad_links`** (`tenant_id PK`, `sealed_token`, `ad_account_id`, `ad_account_name`, `pixel_id`, `status` connected or needs_reconnect, `connected_at`); `0066` adds `catalog_id`, `catalog_name`, `feed_id`; `0067` adds `waba_id`, `dataset_id`.
- `0063_ad_spend_daily`: **`ad_spend_daily`** (`(tenant_id, day, campaign_id) PK`, `campaign_name`, `spend_minor`, `currency`, `impressions`, `clicks`), **`ads_linked_tenants`** (stores with Meta ads linked; `0068` adds `audiences_due_at`), plus `currency`, `fx_rate`, `spend_synced_at` on the link.
- `0064_meta_comment_reply`: **`meta_comment_reply`** (the general rule: `enabled`, `words`, `public_text`, `private_text`), **`meta_comment_post_rules`** (a rule per post), **`meta_comment_answers`** (`(channel_id, comment_id) PK`, `answered_at`, `error`: each comment answered once).
- `0065_meta_audiences`: **`meta_audiences`** (`(tenant_id, kind) PK`, kind buyers, refusers or carts, `enabled`, `audience_id`, `lookalike_id`, `people`, `synced_at`, `error`).
- `0067_meta_wa_events`: `orders.ctwa_clid`, `ctwa_at` (chat opened from a click-to-WhatsApp ad); **`meta_wa_order_events`** (`(tenant_id, order_id) PK`, `sent_at`, `error`: Purchase sent once).
- `0068_meta_worker_due`: trigger `coco_audiences_due` keeps `ads_linked_tenants.audiences_due_at`; **`wa_click_tenants`** (`tenant_id PK`, `until`: stores with live ad chats); list `fingerprint` so an unchanged list is not sent again.
- `0069_wa_official_confirm`: `meta_channels.confirmations`, `inbox` (dropped in `0093`: one WhatsApp connect, every number reaches the inbox); its `template_status`, `template_reason` are dropped in `0080`.
- `0094_outbox_order`: index `whatsapp_outbox (tenant_id, order_id)` (reply matching).
- `0095_discount_show`: `discounts.show_in_store` (the code is listed as an offer in the store theme).
- `0096_newsletter`: `newsletter_subscribers` (tenant, email citext unique per store, phone, source, created_at; RLS).
- `0070_subscriptions`: `tenants.paid_until`; **`subscription_payments`** (`id`, `tenant_id`, `amount NUMERIC(12,2)` in pounds, `status` pending or paid, `easykash_ref`, `method`, `created_at`, `paid_at`; row security). `0071` adds `mobile`, `0072` `checked_at`. `0074` turns `amount` into `amount_piasters BIGINT` like every amount.
- `0077_users_phone`: `users.phone` (unique, the sign-in mobile 01xxxxxxxxx), `users.email` nullable.
- `0078_subscription_notices`: **`subscription_notices`** (`tenant_id`, `kind` pay, ending7, ending1, ended, `period_end` (`paid_until`, or epoch for pay), `sent_at`; PK of the three; no row security, worker only): each platform WhatsApp subscription message sent once.
- `0100_store_block`: `tenants.status` adds `blocked`, `tenants.blocked_at`; **`tenant_devices`** (`tenant_id`, `device_id`, `seen_at`: the dashboard browser ids that signed in); **`platform_bans`** (`kind` phone, email, device; `value`; `tenant_id` without a link, so it outlives the deleted store); `users.signed_in_at` (the account's latest dashboard sign-in: an older one ends).
- `0101_platform_actions`: **`platform_actions`** (`tenant_id` without a link, `action` paid, activated, stopped, blocked, unblocked, status_*, deleted; `detail`; `by_who` the platform email, EasyKash or system): the platform log of each store.
- `0102_refunds_services`: `subscription_payments.refunded_piasters`, `refunded_at` (a refund made in EasyKash, recorded by the platform; a full one takes the plan's months off); **`store_services_off`** (`tenant_id`, `service` whatsapp, payments, ai, shipping): services the platform turned off for a store, no row = on.
- `0103` to `0106` (full review): backfill repairs store by store under row security, composite `(tenant_id, parent)` foreign keys (`NOT VALID`), tenant-leading indexes, and subscription money checks (`NOT VALID`).
- `0108_notification_reads`: **`notification_reads`** (`notification_id`, `user_id`, `tenant_id`, `read_at`, row security): each member reads the notifications for themself (owner, 2026-12-14); `notifications.read_at` dropped; index `(tenant_id, id DESC)` on `notifications` for the list. Old ones are deleted hourly by the worker (`notify.Cleanup`: read by someone after 90 days, any after 180).
- `0109_drop_services_off`: **`store_services_off`** dropped (owner, 2026-12-14: no per-store service switches); `tenants.period_kind` (`trial` | `paid` | `manual`: what the current period is, set by sign-up, a platform trial, an EasyKash payment and a hand plan; `db.OnTrial`; filled from the last paid payment).
- `0099_trial_notices`: `subscription_notices.kind` adds `trial_started` and `trial3` (free-week WhatsApp messages).
- `0098_store_purge`: `subscription_notices.kind` adds `closing` (a day before a stopped store closes) and `deleting` (a week before a closed store is deleted, 30 days after closing or 90 if it ever paid; `billing/purge.go` deletes the tenant, every table cascades, plus its `phone_outcomes`, `phone_blocks` and images).
- `0075_uploaded_images`: **`uploaded_images`** (`tenant_id`, `key`, `thumb_key`, `created_at`, `used_at`; row security): every uploaded image; the worker deletes once a day an upload no record used after 48 hours, and marks a used one so it is kept for ever (`internal/uploads/sweep.go`).
- `0071_platform_admin`: **`platform_admins`** (`email` CITEXT PK, `password_hash`, `password_changed_at`; platform level, no tenant), **`platform_settings`** (one row: `subscription_price`, the 9-month plan; `0097` adds `price_3m`, `price_6m` and `subscription_payments.plan`, `months`).
- `0072_design_requests`: **`design_requests`** (`id`, `tenant_id`, `link`, `images TEXT[]`, `notes`, `status` new, in_progress, done or rejected, `reply`, `created_at`, `updated_at`; row security).
- `0079_message_links`: **`message_links`** (`token` PK, `tenant_id`, `kind` pay, track, store or cart, `ref`; unique `(tenant_id, kind, ref)`; no row security: `/m/<token>` is read before any store is known). The button of every WhatsApp message opens `cocoorders.com/m/<token>`; the address (store domain or slug, pay page) is worked out on tap (`internal/msglinks`).
- `0080_wa_templates`: `whatsapp_outbox.data` (the template key and values, `metachannels.OutboxData`), `store_settings.wa_messages` (messages off, free text, confirm reminder, prepaid payment code, not paid, quiet hours), **`wa_templates`** (`(tenant_id, waba_id, name)` PK, `status`, `reason`, `checked_at`; row security): Meta's review of each `coco_<key>[_<lines>]` template on the store's account.
- `0081_wa_outbox_due`: **`wa_outbox_due`** (`tenant_id` PK, `since`; no row security): stores with messages waiting. A trigger on `whatsapp_outbox` insert adds the store; the worker reads only this list and removes a store once nothing is queued or handed.
- `0082_orders_sweep_due`: **`orders_sweep_due`** (`tenant_id` PK, `since`; no row security): stores with an order whose `sweep_due` is true, added by a lock-free trigger on `orders`; the sweep reads these plus the next 2000 stores after a cursor each pass. `wa_outbox_mark_due` becomes lock-free too (the WhatsApp worker re-checks the next 2000 stores each pass).
- `0083_orders_open_transfer`: partial index `idx_orders_open_transfer` on `orders (tenant_id, created_at)` where the transfer is awaiting, checking or failed: matching a transfer message reads only those orders.
- `0084_notifications_ref`: `notifications.ref` names the event (`order:<id>:<status>`, `msg:<id>`, `plan:<kind>:<date>`); unique per store when set, so a repeated event adds no second notification.
- `0085_wa_own_templates`: **`wa_own_templates`** (`(tenant_id, key)` PK, `body` with `{slot}` values and `{items}`, `version`; row security): the custom template («القالب المخصص») of a message, created on Meta as `coco_m_<key>_v<version>` (same buttons and category); sent instead of the base template («القالب الأساسي») as soon as Meta approves it (owner 2026-12-10, no separate choice); deleting it goes back to the base.
- `0086_theme_drafts`: **`store_theme_versions`** (`(tenant_id, kind)` PK, kind `draft` | `previous`, the design columns of `store_themes`, `preview_token`, `preview_until`, `saved_at`; row security): an AI tool saves a draft opened only by its preview link (24 hours); publishing moves it live and keeps the replaced design as `previous` (rollback swaps them). With no live design an empty `previous` is kept, so rollback returns to the built-in home.
- `0087_store_pages`: **`store_pages`** (`(tenant_id, id)` PK, unique `(tenant_id, slug)`, slug `^[a-z0-9][a-z0-9-]{0,62}$`, title, description, product_id, live `body`/`style`, `published`, `draft_body`/`draft_style`, `prev_body`/`prev_style`, `preview_token`, `preview_until`; row security): landing pages at `<store>/p/<slug>`, 200 per store.
- `0088_theme_history`: **`store_theme_history`** (`(tenant_id, id)` PK, `label` original | publish | rollback | reset | restore | save, the design columns, `preview_token`, `created_at`; row security): every design the store showed, newest first, 30 a store; the design before the first change is kept as `original`; each entry opens by its own preview link and can be restored.
- `0089_platform_rating` (owner, 2026-12-09): the platform rating of a phone number across stores. `coco_phone_key(phone)` (the last 10 digits, so 010, +2010 and 002010 are one number). **`phone_outcomes`** (`order_id` PK, `tenant_id`, `phone` key, `outcome` delivered | refused | cancelled, `at`, `disputed`; index `(phone, at DESC)`) and **`phone_blocks`** (`(phone, tenant_id)` PK, `at`) are platform ledgers with no row security, kept by triggers on `orders` (status, phone, `refusal_disputed`, delete) and `customers` (`blocked`, phone, delete), backfilled once. Read only through `platform_rating(phone)`: delivered, refused, rate, stores, cancelled30d and a tier (new, trusted, good, watch, risky), never a store or an order. New columns `orders.refusal_disputed BOOLEAN NOT NULL DEFAULT false` (the courier's mistake: out of the platform rating) and `orders.customer_platform_tier TEXT NOT NULL DEFAULT ''`. `customer_rating` defaults: `trustedRate` 85, new `orderFlow.goodRate` 70.
- `0090_wa_coexistence`: `meta_channel_routes.waba_id` (the store of an account_update, which names only the WABA) and **`wa_contacts`** (`(channel_id, phone)` PK, `tenant_id`, `name`; row security): names saved on the merchant's WhatsApp Business app, used for the chat's name (docs/15).
- Not built: sign-up codes (kept in Redis, below).

---

## 4. Redis 8 keys (what the code uses)

| Key / stream | Type | Purpose |
| :--- | :--- | :--- |
| `coco:whatsapp:events` | Stream | Published by CoCo Done; read by `coco-worker` in consumer group `coco-worker` |
| `coco:rate:<scope>:<key>` | String | Rate limits (sign-in, sign-up, storefront, store lookup, payment page) |
| `signup:<email>` | String (JSON) | Pending sign-up with the hashed 6-digit code, 10 minutes |

Live dashboard events: `ev:{<tenant>}` is a Stream (about 2000 entries, expires after a quiet day) and the
same name is its publish channel (`04_API_CONTRACTS.md` 3.z). `sfv:{<tenant>}` counts the store's changes (grown by every event, 7 days; `events.StoreVersion`): the storefront keeps its public copy while it is unchanged. Background timers run in `coco-worker` from PostgreSQL rows, not a Redis
job queue. Stock is held with PostgreSQL row locks, not Redis counters. WhatsApp daily limits are
counted from `whatsapp_outbox`.
