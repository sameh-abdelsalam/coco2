# 03. Database tables

> The PostgreSQL 18 tables and Redis keys that exist (migrations `0001` to `0144` in `services/api/migrations`). The migrations are the final word; change this file with every new migration. Compared column by column with a real database on 2026-12-30.

---

## 1. Core Conventions

1. **Multi-Tenancy:** Tenant tables carry `tenant_id` and forced PostgreSQL Row-Level Security (`app.current_tenant_id`, set by `db.WithTenantTx`); the exceptions are listed in section 3.10 (platform tables, lookups made before the store is known, and worker lists with ids only). Policies use `USING` only, which PostgreSQL also applies as `WITH CHECK`.
2. **Money Precision:** Monetary amounts are **integer piasters (`BIGINT`)** (`1 EGP = 100 piasters`); API responses convert piasters to EGP numbers. Two documented exceptions: the platform plan prices in `platform_settings` (`subscription_price`, `price_3m`, `price_6m`) are whole EGP in `INT`, and `meta_ad_links.fx_rate` is a `NUMERIC(12,4)` rate, not an amount.
3. **Immutable Ledger:** `order_money_ledger` rows are append-only (`INSERT` only; never `UPDATE` or `DELETE`).
4. **JSONB for Complex Nested Configs:** Deeply nested per-merchant settings (`store_settings`, `integration.settings` rates/policies/billing) use `JSONB` with Go-level validation so schema evolution remains clean.
5. **Extensions:** created by migrations: `pgcrypto` and `citext` (`0001`), `pg_trgm` (`0033`). No migration creates `pg_stat_statements`.
6. **Migrations:** `schema_migrations` (`version` primary key, `applied_at`) is created by the migrator (`internal/db/migrate.go`), not by a migration; it stores no checksum. Applied migrations are never edited; a schema change is a new numbered migration with up and down. A constraint added `NOT VALID` (to keep the table open) is validated by a later migration (`0139` did all of them; `TestMigrationsUpDownUp` fails on one left).
7. **Dates:** timestamps are `TIMESTAMPTZ`. Calendar dates are `DATE` only in `discounts.starts_at`/`ends_at` and `ad_spend_daily.day`; `orders.order_date`, `return_cases.case_date`, `damaged_items.item_date`, `collections.collected_at`/`remitted_at` and `ad_spend.month` are `TEXT` (`YYYY-MM-DD`, empty where unset), held by the writers, not by a format check.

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
- **`tenants`** (no row security; the store itself): `id UUID PK`, `slug CITEXT NOT NULL UNIQUE`, `name TEXT NOT NULL`, `plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'paid'))` (dead: nothing reads or writes it; subscription state is `paid_until` + `period_kind`), `status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'maintenance', 'suspended', 'blocked'))`, `paid_until TIMESTAMPTZ` (`0070`), `blocked_at TIMESTAMPTZ` (`0100`), `period_kind TEXT NOT NULL DEFAULT 'trial'` (`trial` | `paid` | `manual`, `0109`, repaired by `0110`), `created_at TIMESTAMPTZ NOT NULL`.
- **`users`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `number TEXT NOT NULL DEFAULT ''` (`0021`, unique per store since `0118`), `name TEXT NOT NULL`, `phone TEXT UNIQUE` (sign-in mobile, `0077`), `email CITEXT UNIQUE` (nullable since `0077`), `password_hash TEXT NOT NULL`, `role TEXT NOT NULL CHECK (role IN ('owner', 'employee'))`, `permissions JSONB` (`0022`), `active BOOLEAN NOT NULL DEFAULT true`, `removed_at TIMESTAMPTZ` (`0038`), `password_changed_at TIMESTAMPTZ` (`0053`), `signed_in_at TIMESTAMPTZ` (`0100`), `created_at TIMESTAMPTZ NOT NULL`. Extra `SELECT` policies: `login_lookup_users` (`0008`) and `platform_read_users` (`0071`), gated on settings only login/platform code sets.
- **`idempotency_keys`**: `tenant_id UUID NOT NULL`, `key TEXT NOT NULL`, `method TEXT NOT NULL`, `path TEXT NOT NULL`, `status_code INT`, `response_body JSONB`, `created_at TIMESTAMPTZ`, `PRIMARY KEY (tenant_id, key)`.

### 3.2 Settings & Integrations
- **`store_settings`**: `tenant_id UUID PK`, `store`, `tracking`, `confirmation`, `order_flow`, `cart_recovery` (`0026`) and `wa_messages` (`0080`; `setup` of `0130` is unused since 2027-01-02, kept), all `JSONB NOT NULL DEFAULT '{}'`, `updated_at TIMESTAMPTZ NOT NULL`. (`owner_pin_hash` was dropped by `0111`; `0073` had named `tenants`, which never had it.)
- **`integrations`**: `id TEXT NOT NULL`, `tenant_id UUID NOT NULL`, `number TEXT NOT NULL DEFAULT ''` (`0021`), `kind TEXT NOT NULL CHECK (kind IN ('payment', 'shipping'))`, `name TEXT NOT NULL`, `installed BOOLEAN NOT NULL DEFAULT false`, `enabled BOOLEAN NOT NULL DEFAULT false`, `settings JSONB NOT NULL DEFAULT '{}'::jsonb`, `updated_at TIMESTAMPTZ NOT NULL`, `PRIMARY KEY (tenant_id, id)`.

### 3.3 Catalog & Discounts
- **`categories`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `number TEXT NOT NULL DEFAULT ''` (`0021`), `name TEXT NOT NULL`, `slug TEXT NOT NULL`, `description TEXT NOT NULL DEFAULT ''`, `image TEXT NOT NULL DEFAULT ''`, `status TEXT NOT NULL CHECK (status IN ('published', 'hidden'))`, `created_at TIMESTAMPTZ`, `UNIQUE (tenant_id, name)`, `UNIQUE (tenant_id, slug)`.
- **`products`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `number TEXT NOT NULL DEFAULT ''` (`0021`), `name TEXT NOT NULL`, `code TEXT NOT NULL`, `category_name TEXT NOT NULL DEFAULT 'بدون تصنيف'`, `image TEXT NOT NULL DEFAULT ''`, `images JSONB NOT NULL DEFAULT '[]'::jsonb`, `description TEXT NOT NULL DEFAULT ''`, `status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft'))`, `has_variants BOOLEAN NOT NULL DEFAULT false`, `store_page JSONB`, `shipping_dims JSONB`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`, `UNIQUE (tenant_id, code)`.
- **`product_variants`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE`, `name TEXT NOT NULL`, `sku TEXT NOT NULL`, `price_piasters BIGINT NOT NULL`, `compare_at_price_piasters BIGINT`, `cost_price_piasters BIGINT`, `stock INT NOT NULL DEFAULT 0`, `image TEXT NOT NULL DEFAULT ''`, `position INT NOT NULL DEFAULT 0` (`0007`), `UNIQUE (tenant_id, sku)`.
- **`discounts`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `number TEXT NOT NULL DEFAULT ''` (`0021`), `code TEXT NOT NULL`, `type TEXT NOT NULL CHECK (type IN ('percent', 'fixed'))`, `value BIGINT NOT NULL` (hundredths for both kinds: percent 12.5% is `1250`, at most `10000`; fixed is piasters; rules checked by `0117`), `min_subtotal_piasters BIGINT`, `max_uses INT`, `used INT NOT NULL DEFAULT 0`, `active BOOLEAN NOT NULL DEFAULT true`, `show_in_store BOOLEAN NOT NULL DEFAULT false` (`0095`), `starts_at DATE`, `ends_at DATE`, `created_at TIMESTAMPTZ NOT NULL`, `UNIQUE (tenant_id, code)`.

### 3.4 Customers
- **`stock_movements`** (migration 0035): every change of a variant's stock with `change`, `stock_after`, `reason` (order, release, return, edit, initial), `reference` (order number) and `created_by`. **`notifications`**: the bell (`kind`, `title`, `body`, `link`); who read which is in `notification_reads` (0108).
- **`customers`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `name TEXT NOT NULL`, `phone TEXT NOT NULL`, `alt_phone TEXT NOT NULL DEFAULT ''`, `has_whatsapp BOOLEAN NOT NULL DEFAULT true`, `governorate TEXT NOT NULL`, `address TEXT NOT NULL DEFAULT ''`, `delivered_orders INT NOT NULL DEFAULT 0`, `refused_orders INT NOT NULL DEFAULT 0`, `returned_orders INT NOT NULL DEFAULT 0`, `open_orders INT NOT NULL DEFAULT 0`, `notes TEXT NOT NULL DEFAULT ''`, `number TEXT NOT NULL DEFAULT ''` (`0021`), `tier TEXT` (checked by `0119`), generated `phone_digits`/`alt_phone_digits` (`0054`), `blocked BOOLEAN NOT NULL DEFAULT false` and `blocked_reason TEXT NOT NULL DEFAULT ''` (migration 0030: the store refuses orders from a blocked number), `created_at TIMESTAMPTZ`, `UNIQUE (tenant_id, phone)`. The delivery rating is never stored: `customer_rating(tenant, phone digits, blocked)` (migration 0034) computes it from the orders; `orders.customer_tier` keeps the tier decided when the order's confirmation started.

### 3.5 Orders, Ledger, Transfers & History
- **`orders`**:
  - `id UUID PK`, `tenant_id UUID NOT NULL`, `order_number TEXT NOT NULL` (`UNIQUE (tenant_id, order_number)`), `order_date TEXT NOT NULL` (`YYYY-MM-DD`), `created_at TIMESTAMPTZ`
  - `channel TEXT NOT NULL DEFAULT 'store' CHECK (channel IN ('store', 'manual'))`
  - `source TEXT NOT NULL DEFAULT 'direct'`, `source_label TEXT NOT NULL`, `source_color TEXT NOT NULL`
  - `customer_id UUID REFERENCES customers(id)`, `customer_name TEXT NOT NULL`, `customer_phone TEXT NOT NULL`, `customer_alt_phone TEXT NOT NULL DEFAULT ''`, `customer_city TEXT NOT NULL`, `customer_governorate TEXT NOT NULL DEFAULT ''`, `customer_area TEXT NOT NULL DEFAULT ''`, `customer_address TEXT NOT NULL DEFAULT ''`, `customer_has_whatsapp BOOLEAN NOT NULL DEFAULT true`
  - `delivery_success_rate INT NOT NULL DEFAULT 100`
  - `items_count INT NOT NULL DEFAULT 0`, `items_summary TEXT NOT NULL DEFAULT ''`
  - `total_piasters BIGINT NOT NULL`, `shipping_fee_piasters BIGINT NOT NULL DEFAULT 0`, `previous_due_piasters BIGINT NOT NULL DEFAULT 0`, `discount_code TEXT NOT NULL DEFAULT ''`, `code_discount_piasters BIGINT NOT NULL DEFAULT 0`, `currency TEXT NOT NULL DEFAULT 'ج.م'`
  - `payment_method TEXT NOT NULL CHECK (payment_method IN ('online', 'cod'))`, `payment_plan TEXT NOT NULL DEFAULT 'cod' CHECK (payment_plan IN ('cod', 'wallet', 'deposit'))`, `payment_channel TEXT NOT NULL DEFAULT ''`, `deposit_amount_piasters BIGINT NOT NULL DEFAULT 0`
  - `delivery_status TEXT NOT NULL DEFAULT 'new'`, `confirmed_by TEXT CHECK (confirmed_by IN ('manual', 'auto'))`, `cancelled_by TEXT CHECK (cancelled_by IN ('manual', 'auto'))`
  - `stock_held BOOLEAN NOT NULL DEFAULT false`
  - `carrier TEXT NOT NULL DEFAULT ''`, `carrier_label TEXT NOT NULL DEFAULT ''`, `tracking_number TEXT NOT NULL DEFAULT ''`
  - `transfer JSONB` (`TransferCheck`: `state`, `amount` in piasters or EGP mapped on boundary, `channel`, `deadline`, `reference`, `failReason`, `remindedAt`)
  - `confirmation JSONB` (`ConfirmationCheck`: `state`, `channel`, `sentAt`, `customerNote`)
  - `lost JSONB` (`LostRecord`)
  - `attribution JSONB` (`OrderAttribution`)
  - `pricing JSONB` (`OrderPricing`, migration 0049, 2026-12-02): every amount the total was made from (products, code discount, transfer discount, shipping and free shipping, cash on delivery fee, payment method fee, carried amount, total); NULL on older orders
  - `review JSONB` (`Review`, `0125`): why a suspect order is held and what was decided (`state`, `kind`, `reasons`, `duplicateOf`, `duplicateOfNumber`, `releaseAt`); generated `uncounted` (held, fake or a cancelled duplicate)
  - `notes TEXT NOT NULL DEFAULT ''`, `updated_at TIMESTAMPTZ NOT NULL` (`0044`)
  - Derived and snapshot columns: `status_view`, `payment_status` (both checked by `0114`, like `delivery_status`), `paid_amount_piasters`, `needs_action_reason`, `waits_for_transfer`, the `customer_*_orders` snapshot, `customer_tier`, `customer_platform_tier` (checked by `0119`), `refusal_disputed`, `shipping_cost_piasters`, `shipping_billing` (`0057`), `ctwa_clid`/`ctwa_at` (`0067`), and the stored generated `customer_phone_digits`, `customer_alt_phone_digits`, `sweep_due`, `search_text` (`0054`, `0055`)
- **`order_items`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE`, `variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL` (`0045`), `name TEXT NOT NULL`, `variant TEXT NOT NULL DEFAULT ''`, `quantity INT NOT NULL`, `unit_price_piasters BIGINT NOT NULL`, `unit_cost_piasters BIGINT NOT NULL DEFAULT 0` (`0057`), `image TEXT NOT NULL DEFAULT ''`, `position INT NOT NULL DEFAULT 0` (`0009`). There is no `product_id` column.
- **`order_money_ledger`** (append-only): `id UUID PK`, `tenant_id UUID NOT NULL`, `order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE`, `at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `kind TEXT NOT NULL CHECK (kind IN ('transfer', 'credit', 'cod_collected', 'refund', 'remittance', 'compensation', 'charge'))`, `amount_piasters BIGINT NOT NULL`, `fee_piasters BIGINT NOT NULL DEFAULT 0`, `channel TEXT NOT NULL DEFAULT ''`, `reference TEXT NOT NULL DEFAULT ''`, `actor_by TEXT NOT NULL DEFAULT ''`, `note TEXT NOT NULL DEFAULT ''`.
- **`order_history`** (append-only): `id UUID PK`, `tenant_id UUID NOT NULL`, `order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE`, `at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `kind TEXT NOT NULL`, `text TEXT NOT NULL`.

### 3.6 Returns, Damaged Goods & Collections
- **`return_cases`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `type TEXT NOT NULL CHECK (type IN ('refusal', 'return', 'exchange'))`, `order_id UUID REFERENCES orders(id)`, `order_number TEXT NOT NULL`, `customer_name TEXT NOT NULL`, `customer_phone TEXT NOT NULL`, `governorate TEXT NOT NULL`, `fault_by TEXT NOT NULL CHECK (fault_by IN ('customer', 'store'))`, `reason TEXT NOT NULL DEFAULT ''`, `number TEXT NOT NULL DEFAULT ''` (`0021`), generated `customer_phone_digits` (`0054`), `shipping_cost_piasters BIGINT NOT NULL DEFAULT 0`, `customer_share_piasters BIGINT NOT NULL DEFAULT 0`, `paid_by_customer_piasters BIGINT NOT NULL DEFAULT 0`, `surcharge_piasters BIGINT NOT NULL DEFAULT 0`, `status TEXT NOT NULL`, `money_status TEXT NOT NULL` (both checked by `0115`), `case_date TEXT NOT NULL`, `notes TEXT NOT NULL DEFAULT ''`, `return_tracking TEXT NOT NULL DEFAULT ''`, `carried_to_order TEXT NOT NULL DEFAULT ''`, `received BOOLEAN NOT NULL DEFAULT false`, `exchange_order_id UUID REFERENCES orders(id)`, `exchange_order_number TEXT NOT NULL DEFAULT ''`, `charged_carrier TEXT NOT NULL DEFAULT ''`, `charged_piasters BIGINT NOT NULL DEFAULT 0` (`0136`), `created_at TIMESTAMPTZ`.
- **`return_items`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `return_case_id UUID NOT NULL REFERENCES return_cases(id) ON DELETE CASCADE`, `name TEXT NOT NULL`, `variant TEXT NOT NULL DEFAULT ''`, `position INT NOT NULL DEFAULT 0` (`0010`), `quantity INT NOT NULL`, `unit_price_piasters BIGINT NOT NULL`, `condition TEXT NOT NULL CHECK (condition IN ('good', 'damaged', 'customer_damaged'))`.
- **`damaged_items`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `number TEXT NOT NULL DEFAULT ''` (`0021`), `product_name TEXT NOT NULL`, `variant TEXT NOT NULL DEFAULT ''`, `quantity INT NOT NULL`, `unit_cost_piasters BIGINT NOT NULL`, `source TEXT NOT NULL CHECK (source IN ('return', 'warehouse', 'shipping'))`, `order_number TEXT NOT NULL DEFAULT ''`, `return_id UUID REFERENCES return_cases(id)`, `reason TEXT NOT NULL DEFAULT ''`, `item_date TEXT NOT NULL`, `status TEXT NOT NULL CHECK (status IN ('pending', 'written_off', 'repaired', 'to_supplier', 'claimed'))`, `created_at TIMESTAMPTZ`.
- **`collections`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `order_id UUID REFERENCES orders(id)`, `order_number TEXT NOT NULL`, `customer_name TEXT NOT NULL`, `holder TEXT NOT NULL`, `holder_type TEXT NOT NULL CHECK (holder_type IN ('company', 'courier'))`, `amount_piasters BIGINT NOT NULL`, `fees_piasters BIGINT NOT NULL DEFAULT 0`, `status TEXT NOT NULL CHECK (status IN ('out_for_delivery', 'held', 'remitted', 'short'))`, `collected_at TEXT NOT NULL DEFAULT ''`, `remitted_at TEXT NOT NULL DEFAULT ''`, `remittance_ref TEXT NOT NULL DEFAULT ''`, `remittance_number TEXT NOT NULL DEFAULT ''` (`0020`, shared by a batch, so no unique index), `short_amount_piasters BIGINT NOT NULL DEFAULT 0`, `created_at TIMESTAMPTZ`.

### 3.7 Abandoned Carts & Ad Tracking
- **`abandoned_carts`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `number TEXT NOT NULL DEFAULT ''` (`0021`), `cart_id UUID`, `customer_name TEXT NOT NULL`, `phone TEXT NOT NULL`, `items JSONB NOT NULL`, `source TEXT NOT NULL DEFAULT ''`, `last_activity TIMESTAMPTZ NOT NULL`, `status TEXT NOT NULL CHECK (status IN ('abandoned', 'recovered_self', 'recovered_whatsapp'))`, `order_number TEXT NOT NULL DEFAULT ''`, `coupon_code TEXT NOT NULL DEFAULT ''`, `value`, `step`, `attribution`, `governorate`, `score`, `messages_sent`, `recovered_total`, `recovered_at`, `created_at` (`0026`, `0027`), `first_sent_at`, `second_sent_at`, `third_sent_at TIMESTAMPTZ`.
- **`tracking_events`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `platform TEXT NOT NULL CHECK (platform IN ('meta', 'tiktok', 'google', 'snapchat'))`, `event TEXT NOT NULL`, `order_number TEXT NOT NULL DEFAULT ''`, `at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `ok BOOLEAN NOT NULL`, `error TEXT NOT NULL DEFAULT ''`.

### 3.8 Store connection (migration `0023_store_keys`)
- **`store_keys`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `kind TEXT CHECK (kind IN ('public', 'secret'))`, `name TEXT`, `display TEXT NOT NULL` (the whole public key; the start of a secret key), `secret_hash BYTEA NOT NULL` (SHA-256 of the whole key), `created_at`, `last_used_at` (written at most once a minute), `revoked_at`. One live public key per store (partial unique index). Keys are `pk_live_` / `sk_live_` + tenant id without dashes + `_` + 32 random bytes.
- **`storefront_carts`** (migration `0024`): `id UUID PK` (the store keeps only this), `tenant_id`, `items JSONB` (`[{productId, variantId, quantity}]`, never prices), `governorate`, `area`, `payment_method`, `plan`, `coupon`, `customer_name`, `customer_phone`, `order_id`, `order_number` (set once the cart becomes an order), `created_at`, `updated_at`. Forced row-level security.
- **`store_domains`** (migration 0032, platform table without row security, like `tenants`): `tenant_id UUID PK`, `domain CITEXT UNIQUE`, `status` (`pending`, `issuing`, `ready`, `active`, `failed`; `ready` (0107): certificate made by TXT while the previous website still has the domain), `dns_order JSONB` (0107, the open certificate order with its TXT records), `away` (0107, an active domain whose record left the platform), `message`, `with_www`, `attempts`, `next_check_at` (indexed), `checked_at`, `cert_pem`, `key_sealed BYTEA` (AES-GCM with a key from APP_SECRET), `cert_expires_at`, `created_at`, `updated_at`. **`acme_challenges`**: `token PK`, `key_auth`, `expires_at`. **`acme_account`**: one row, `key_sealed`.
- **`store_old_links`** (migration 0107, row security): addresses of a store's previous website. `tenant_id`, `id UUID`, `path TEXT` (as `oldlinks.Key` writes it: no host, decoded, lower case; at most 1000 bytes, unique in the store), `target TEXT` (a page of the store, one slash first), `created_at`; PK `(tenant_id, id)`.
- **`store_origins`**: `tenant_id`, `host CITEXT` (`mystore.com` or `localhost:3000`, stored without `www.`), `created_at`; primary key `(tenant_id, host)`. Both tables force row-level security.

---
### 3.9 Added by later migrations

- **`whatsapp_links`** (`0011`): `tenant_id PK`, `state` (connected, disconnected, logged_out, banned), `detail`, `connected_since` (a new number warms up over a week), `updated_at`.
- **`whatsapp_outbox`** (`0011`, `poll JSONB` from `0014`): `id`, `tenant_id`, `order_id`, `kind`, `phone` (international digits), `text`, `poll`, `status` (queued, handed, sent, failed), `attempts`, `error`, `created_at`, `handed_at`, `data` (`0080`), `wamid` (`0122`: Meta's message id, so a later "failed" webhook finds the row and its order). Written in the order's transaction, sent by `coco-worker`: a message stays handed until Meta answers, a handed one is taken again after 2, 4 ... 60 minutes (a restart or Meta busy), and fails with a reason after 6 tries.
- **`manager_totp`** (`0012`): `(tenant_id, user_id) PK`, `secret_enc` (AES-256-GCM), `status` (pending, active), `last_step` (one use per code), `failed_attempts`, `locked_until`, `created_at`, `activated_at`. Batch approvals from `0013`.
- **`manager_auth_audit`** (`0012`): one line per code attempt and per link or unlink (`actor`, `action`, `entity`, `result`, `reason`, `manager`, `created_at`). Never the secret or the code.
- **`pay_links`** (`0017`): `(tenant_id, order_id) PK`, `token` unique per store. **`pay_codes`** (`0019`): `code PK` (8 characters), `tenant_id` — finds the store from the short code before row-level security applies.
- **`op_counters`** (`0020`): `(tenant_id, kind) PK`, `last`: running numbers for CL and TR. Every other record number comes from the trigger `assign_number` (`0018`, `0021`).
- **`team_activity`** (`0022`): `id`, `tenant_id`, `user_id`, `action`, `order_id`, `at`: feeds the team performance report. `0022` also adds member permissions.
- `0025_store_links` rewrites existing store links to `<domain>/store/<slug>`; `0046_store_links_new_domain` moves them from `kokoorders.online` to `cocoorders.com` (2026-11-30).
- `0027_carts_complete` (2026-11-28): `storefront_carts.attribution`, `step`, `recovery_token` (unique, the recovery link), `visits`; `abandoned_carts.value`, `step`, `attribution`, `governorate`, `score`, `third_sent_at`, `messages_sent`, `recovered_total`, `recovered_at`, `created_at`. Recovery settings in `store_settings.cart_recovery` (`0026`).
- `0028_ads` (2026-11-28): `ad_events` (one row per platform and event, unique `(tenant_id, platform, event_id)`, `payload`, `status pending | sent | failed`, `attempts`, `next_at`, `error`, `test`), `ad_signals` (`(tenant_id, order_id, signal)`), `ad_link_codes` (code to store, no row security, like `pay_codes`), `ad_links` (`code`, `name`, `url`, `platform`, `clicks`), `ad_spend` (`month`, `platform`, `campaign`, `amount`); `storefront_carts.client_ip`, `user_agent`. Forced row-level security on all but `ad_link_codes`. Answered `ad_events` are deleted hourly after 90 days (`ads.Cleanup`).
- `0029_store_theme` (2026-11-28): `store_themes` (`tenant_id PK`, `slug`, `sections JSONB`, `theme_data JSONB`, `style`, `trusted`, `updated_at`), forced row-level security.
- `0031_carrier_accounts`: **`carrier_account_entries`**: the running account with each shipping company: `integration_id`, `kind` (charge, paid, topup, payment, adjust), `amount` and `amount_after` in piasters, `channel`, `reference`, `note`, `created_by`, `created_at`.
- `0036_webhooks`: **`webhook_endpoints`** (`url`, `secret_sealed` encrypted and `secret_end` since `0076`, `events TEXT[]`, `active`) and **`webhook_deliveries`** (one row per event sent to an endpoint: `event`, `payload`, `status` pending, sent, failed, `attempts`, `next_at`, `response_code`, `error`, `sent_at`), sent by `coco-worker`; answered ones are deleted hourly after 30 days (`webhooks.Cleanup`).
- `0037_ai_tools`: **`ai_tool_tokens`**: keys for the merchant's own AI tool connected through CoCo Orders' MCP server, opening only the store design tools (`name`, `token_hash` unique, `token_end` the last characters shown, `last_used_at`); only the SHA-256 is kept, looked up before the store is known so no row security.
- `0039_carriers`: **`merchant_carrier_credentials`** (`(tenant_id, carrier, environment) PK`, environment test or prod, `encrypted_blob` the encrypted company keys, `key_version`, `status` ok or reconnect_required, `last_health_check_at`); **`carrier_shipments`** (`order_id`, `carrier`, `tracking_number` unique per store and company, `status`, `raw`, `cod_piasters`, `cost_piasters`, `label` and `label_format`, `attempts`, `exception_reason`, `events JSONB`); **`cod_receivables`** (one per shipment: `expected_cod_piasters`, `collected_piasters` and `collected_at`, `remitted_piasters`, `remittance_ref`, `fees_piasters`, `status` starting at expected).
- `0040_import_templates`: **`import_templates`** (`(tenant_id, target, fingerprint) PK`): the column mapping a merchant chose for a file shape, reused the next time the same columns come (`name`, `mapping JSONB`).
- `0044_orders_updated_at`: **`ad_signal_marks`** (`tenant_id PK`, `checked_at`): the last time each store's ad signals were read, so a run reads only orders changed since (`orders.updated_at`, same migration).
- `0054_phone_digits`: stored generated columns `orders.customer_phone_digits`, `customer_alt_phone_digits`, `sweep_due` , `customers.phone_digits`, `alt_phone_digits` and `return_cases.customer_phone_digits`, each with an index; every phone comparison and the worker's sweep use them, because row-level security keeps PostgreSQL from using an index on `regexp_replace()` or `->>` (load test 2026-12-03). `customer_rating()` and `coco_refresh_customer_tier()` read them.
- `0055_order_counts_search`: table `order_tab_counts` (row security): the trigger `orders_tab_counts` appends +1 / -1 on every order write (never updates a shared row, so writes never wait or deadlock), the list reads the sum and folds a store's rows when they pass 200; stored column `orders.search_text` (lower-case number, name, phone, city, tracking) for the orders search, the four trigram search indexes dropped (row security never lets LIKE use them); indexes `idx_items_tenant_order`, `idx_collections_summary`, `idx_collections_holder` (load test 2026-12-03).
- `0056_report_indexes`: covering indexes `idx_orders_report` (tenant, created_at, with delivery status, total, carrier; replaces `idx_orders_tenant_created`) and `idx_return_cases_summary` (returns page counters and sums), so reports and the returns page read the index, not the table (load test 2026-12-03).
- `0057_order_item_cost`: `order_items.unit_cost_piasters` (cost at sale time), `orders.shipping_cost_piasters`, `orders.shipping_billing` (for profit reports).
- `0058_transfer_suspect`: `incoming_transfers.suspect` (a receipt that never confirms by itself).
- **Meta channels** (`0059`, docs/15): `meta_channel_routes` (`external_id` -> `tenant_id`, no RLS: the webhook maps a store before any tenant is known), `meta_inbound` (raw signed webhook bodies, `processed_at`, `error`; no RLS), and tenant tables with forced RLS: `meta_channels` (`kind` whatsapp/messenger/instagram, `external_id` unique, `sealed_token` AES-GCM bound to store + channel, `status`), `conversations` (unique `channel_id` + `contact_external_id`, `last_message_at`, `last_customer_message_at`, `unread`), `messages` (unique `channel_id` + `external_id`, `direction` in/out, `kind`, `text`, `status`).
- **Meta outbox** (`0060`): `meta_outbox` (`message_id` -> queued reply in `messages`, `tenant_id`, `attempts`, `next_try_at`; ids only, no RLS, so one sender reads every store's due replies with SKIP LOCKED); `messages.error` (why a reply failed, shown in the chat).
- `0061`: `conversations.last_text` (the list reads it, no per-chat message lookup); index on `meta_inbound.processed_at` for the daily cleanup.
- `0062_meta_ad_links`: **`meta_ad_links`** (`tenant_id PK`, `sealed_token`, `ad_account_id`, `ad_account_name`, `pixel_id`, `status` connected or needs_reconnect, `connected_at`); `0066` adds `catalog_id`, `catalog_name`, `feed_id`; `0067` adds `waba_id`, `dataset_id`.
- `0063_ad_spend_daily`: **`ad_spend_daily`** (`(tenant_id, day, campaign_id) PK`, `campaign_name`, `spend_minor`, `currency`, `impressions`, `clicks`), **`ads_linked_tenants`** (stores with Meta ads linked; `0068` adds `audiences_due_at`), plus `currency`, `fx_rate`, `spend_synced_at` on the link.
- `0064_meta_comment_reply`: **`meta_comment_reply`** (the general rule: `enabled`, `words`, `public_text`, `private_text`), **`meta_comment_post_rules`** (a rule per post), **`meta_comment_answers`** (`(channel_id, comment_id) PK`, `answered_at`, `error`: each comment answered once).
- `0065_meta_audiences`: **`meta_audiences`** (`(tenant_id, kind) PK`, kind buyers, refusers or carts, `enabled`, `audience_id`, `lookalike_id`, `people`, `synced_at`, `error`).
- `0067_meta_wa_events`: `orders.ctwa_clid`, `ctwa_at` (chat opened from a click-to-WhatsApp ad); **`meta_wa_order_events`** (`(tenant_id, order_id) PK`, `sent_at`, `error`: Purchase sent once).
- `0068_meta_worker_due`: trigger `trg_meta_audiences_due` (function `coco_audiences_due`) keeps `ads_linked_tenants.audiences_due_at`; **`wa_click_tenants`** (`tenant_id PK`, `until`: stores with live ad chats); list `fingerprint` so an unchanged list is not sent again.
- `0069_wa_official_confirm`: `meta_channels.confirmations`, `inbox` (dropped in `0093`: one WhatsApp connect, every number reaches the inbox); its `template_status`, `template_reason` are dropped in `0080`.
- `0070_subscriptions`: `tenants.paid_until`; **`subscription_payments`** (`id`, `tenant_id`, `amount NUMERIC(12,2)` in pounds, `status` pending or paid, `easykash_ref`, `method`, `created_at`, `paid_at`; row security). `0071` adds `mobile`, `0072` `checked_at`. `0074` turns `amount` into `amount_piasters BIGINT` like every amount.
- `0071_platform_admin`: **`platform_admins`** (`email` CITEXT PK, `password_hash`, `password_changed_at`; platform level, no tenant), **`platform_settings`** (one row: `subscription_price`, the 9-month plan; `0097` adds `price_3m`, `price_6m` and `subscription_payments.plan`, `months`).
- `0072_design_requests`: **`design_requests`** (`id`, `tenant_id`, `link`, `images TEXT[]`, `notes`, `status` new, in_progress, done or rejected, `reply`, `created_at`, `updated_at`; row security).
- `0073_drop_owner_pin`: named `tenants.owner_pin_hash`, which never existed, so it dropped nothing; the real column on `store_settings` was dropped by `0111`.
- `0075_uploaded_images`: **`uploaded_images`** (`tenant_id`, `key`, `thumb_key`, `created_at`, `used_at`; row security): every uploaded image; the worker deletes once a day an upload no record used after 48 hours, and marks a used one so it is kept for ever (`internal/uploads/sweep.go`).
- `0077_users_phone`: `users.phone` (unique, the sign-in mobile 01xxxxxxxxx), `users.email` nullable.
- `0078_subscription_notices`: **`subscription_notices`** (`tenant_id`, `kind` pay, ending7, ending1, ended, `period_end` (`paid_until`, or epoch for pay), `sent_at`; PK of the three; no row security, worker only): each platform WhatsApp subscription message sent once.
- `0079_message_links`: **`message_links`** (`token` PK, `tenant_id`, `kind` pay, track, store or cart, `ref`; unique `(tenant_id, kind, ref)`; no row security: `/m/<token>` is read before any store is known). The button of every WhatsApp message opens `cocoorders.com/m/<token>`; the address (store domain or slug, pay page) is worked out on tap (`internal/msglinks`).
- `0080_wa_templates`: `whatsapp_outbox.data` (the template key and values, `metachannels.OutboxData`), `store_settings.wa_messages` (messages off, free text, confirm reminder, prepaid payment code, not paid, quiet hours), **`wa_templates`** (`(tenant_id, waba_id, name)` PK, `status`, `reason`, `checked_at`; row security): Meta's review of each `coco_<key>[_<lines>]` template on the store's account.
- `0081_wa_outbox_due`: **`wa_outbox_due`** (`tenant_id`, `since`; no row security; no unique key since `0132`): stores with messages waiting. A trigger on `whatsapp_outbox` insert adds the store; the worker reads only this list and removes a store once nothing is queued or handed.
- `0082_orders_sweep_due`: **`orders_sweep_due`** (`tenant_id`, `since`; no row security; no unique key since `0132`): stores with an order whose `sweep_due` is true, added by a lock-free trigger on `orders`; the sweep reads these plus the next 2000 stores after a cursor each pass. `wa_outbox_mark_due` becomes lock-free too (the WhatsApp worker re-checks the next 2000 stores each pass).
- `0083_orders_open_transfer`: partial index `idx_orders_open_transfer` on `orders (tenant_id, created_at)` where the transfer is awaiting, checking or failed: matching a transfer message reads only those orders.
- `0084_notifications_ref`: `notifications.ref` names the event (`order:<id>:<status>`, `msg:<id>`, `plan:<kind>:<date>`); unique per store when set, so a repeated event adds no second notification.
- `0085_wa_own_templates`: **`wa_own_templates`** (`(tenant_id, key)` PK, `body` with `{slot}` values and `{items}`, `version`; row security): the custom template («القالب المخصص») of a message, created on Meta as `coco_m_<key>_v<version>` (same buttons and category); sent instead of the base template («القالب الأساسي») as soon as Meta approves it (owner 2026-12-10, no separate choice); deleting it goes back to the base.
- `0086_theme_drafts`: **`store_theme_versions`** (`(tenant_id, kind)` PK, kind `draft` | `previous`, the design columns of `store_themes`, `preview_token`, `preview_until`, `saved_at`; row security): an AI tool saves a draft opened only by its preview link (24 hours); publishing moves it live and keeps the replaced design as `previous` (rollback swaps them). With no live design an empty `previous` is kept, so rollback returns to the built-in home.
- `0087_store_pages`: **`store_pages`** (`(tenant_id, id)` PK, unique `(tenant_id, slug)`, slug `^[a-z0-9][a-z0-9-]{0,62}$`, title, description, product_id, live `body`/`style`, `published`, `draft_body`/`draft_style`, `prev_body`/`prev_style`, `preview_token`, `preview_until`; row security): landing pages at `<store>/p/<slug>`, 200 per store.
- `0088_theme_history`: **`store_theme_history`** (`(tenant_id, id)` PK, `label` original | publish | rollback | reset | restore | save, the design columns, `preview_token`, `created_at`; row security): every design the store showed, newest first, 30 a store; the design before the first change is kept as `original`; each entry opens by its own preview link and can be restored.
- `0089_platform_rating` (owner, 2026-12-09): the platform rating of a phone number across stores. `coco_phone_key(phone)` (the last 10 digits, so 010, +2010 and 002010 are one number). **`phone_outcomes`** (`order_id` PK, `tenant_id`, `phone` key, `outcome` delivered | refused | cancelled, `at`, `disputed`; index `(phone, at DESC)`) and **`phone_blocks`** (`(phone, tenant_id)` PK, `at`) are platform ledgers with no row security, kept by triggers on `orders` (status, phone, `refusal_disputed`, delete) and `customers` (`blocked`, phone, delete), backfilled once. Read only through `platform_rating(phone)`: delivered, refused, rate, stores, cancelled30d and a tier (new, trusted, good, watch, risky), never a store or an order. New columns `orders.refusal_disputed BOOLEAN NOT NULL DEFAULT false` (the courier's mistake: out of the platform rating) and `orders.customer_platform_tier TEXT NOT NULL DEFAULT ''`. `customer_rating` defaults: `trustedRate` 85, new `orderFlow.goodRate` 70.
- `0090_wa_coexistence`: `meta_channel_routes.waba_id` (the store of an account_update, which names only the WABA) and **`wa_contacts`** (`(channel_id, phone)` PK, `tenant_id`, `name`; row security): names saved on the merchant's WhatsApp Business app, used for the chat's name (docs/15).
- `0094_outbox_order`: index `whatsapp_outbox (tenant_id, order_id)` (reply matching).
- `0095_discount_show`: `discounts.show_in_store` (the code is listed as an offer in the store theme).
- `0096_newsletter`: `newsletter_subscribers` (tenant, email citext unique per store, phone, source, created_at; RLS).
- `0098_store_purge`: `subscription_notices.kind` adds `closing` (a day before a stopped store closes) and `deleting` (a week before a closed store is deleted, 30 days after closing or 90 if it ever paid; `billing/purge.go` deletes the tenant, every table cascades, plus its `phone_outcomes`, `phone_blocks` and images).
- `0099_trial_notices`: `subscription_notices.kind` adds `trial_started` and `trial3` (free-week WhatsApp messages).
- `0100_store_block`: `tenants.status` adds `blocked`, `tenants.blocked_at`; **`tenant_devices`** (`tenant_id`, `device_id`, `seen_at`: the dashboard browser ids that signed in); **`platform_bans`** (`kind` phone, email, device; `value`; `tenant_id` without a link, so it outlives the deleted store); `users.signed_in_at` (the account's latest dashboard sign-in: an older one ends).
- `0101_platform_actions`: **`platform_actions`** (`tenant_id` without a link, `action` paid, activated, stopped, blocked, unblocked, status_*, deleted; `detail`; `by_who` the platform email, EasyKash or system): the platform log of each store.
- `0102_refunds_services`: `subscription_payments.refunded_piasters`, `refunded_at` (a refund made in EasyKash, recorded by the platform; a full one takes the plan's months off); **`store_services_off`** (`tenant_id`, `service` whatsapp, payments, ai, shipping): services the platform turned off for a store, no row = on.
- `0103` to `0106` (full review): backfill repairs store by store under row security, composite `(tenant_id, parent)` foreign keys (`NOT VALID`), tenant-leading indexes, and subscription money checks (`NOT VALID`).
- `0108_notification_reads`: **`notification_reads`** (`notification_id`, `user_id`, `tenant_id`, `read_at`, row security): each member reads the notifications for themself (owner, 2026-12-14); `notifications.read_at` dropped; index `(tenant_id, id DESC)` on `notifications` for the list. Old ones are deleted hourly by the worker (`notify.Cleanup`: read by someone after 90 days, any after 180).
- `0109_drop_services_off`: **`store_services_off`** dropped (owner, 2026-12-14: no per-store service switches); `tenants.period_kind` (`trial` | `paid` | `manual`: what the current period is, set by sign-up, a platform trial, an EasyKash payment and a hand plan; `db.OnTrial`; filled from the last paid payment).
- `0110_period_kind_repair`: repeats the `0109` `period_kind` fill store by store under row security (the `0109` backfill read a forced-RLS table with no tenant set and filled nothing), only where the running period matches the last paid payment and no later platform trial was logged.
- `0111_drop_store_owner_pin`: drops `store_settings.owner_pin_hash` (see `0073` above).
- `0112_notification_reads_tenant_refs`: composite `(tenant_id, notification_id)` and `(tenant_id, user_id)` references on `notification_reads` (`NOT VALID`), like `0104`.
- `0113_fk_support_indexes`: indexes for the 8 foreign keys that had none (`orders.customer_id`, `order_items.variant_id`, `incoming_transfers.order_id`, `return_cases.exchange_order_id`, `damaged_items.return_id`, `pay_devices.user_id`, `webhook_deliveries.endpoint_id`, `notification_reads.user_id`).
- `0114_orders_status_checks`: `NOT VALID` CHECKs on `orders.delivery_status`, `status_view` and `payment_status` with the engine's canonical values.
- `0115_return_cases_status_checks`: `NOT VALID` CHECKs on `return_cases.status` and `money_status`.
- `0116_carrier_shipments_status_check`: `NOT VALID` CHECK on `carrier_shipments.status` (the 12 canonical statuses).
- `0117_discounts_value_checks`: `NOT VALID` CHECKs mirroring `discounts.Validate` (value range, percent at most 10000, dates in order).
- `0118_record_number_unique`: partial unique `(tenant_id, number) WHERE number <> ''` on the 11 numbered tables (customers, products, categories, discounts, damaged_items, abandoned_carts, users, pay_devices, integrations, return_cases, incoming_transfers).
- `0119_tier_checks`: `NOT VALID` CHECKs on `customers.tier`, `orders.customer_tier` and `orders.customer_platform_tier`.
- `0120_decisions`: `subscription_payments.period_from`, `period_to` (the time each payment bought, so a full refund takes back only its own unused part; NULL before it); `ai_tool_tokens.can_publish` (false: drafts only).
- `0121_carrier_ship_attempts`: **`carrier_ship_attempts`** (`(tenant_id, order_id) PK`, `carrier`, `started_at`; row security): a shipment being created at a company; the row stays when the answer was lost, so it is never created twice unseen.
- `0122_action_needed`: `orders.status_view` CHECK swaps `confirmation_failed` and `payment_failed` for `action_needed` («يحتاج إجراء», every order with a problem), existing rows moved store by store, the old manual-confirm reason «بانتظار تأكيدك» cleared; `whatsapp_outbox.wamid` with a partial index.
- `0123_settings_cleanup`: drops `store_settings.style` (never read by the store); removes from `tracking` `googleOffline`, `spend` and `google.adsConversionId|gtmId`, from every `integrations.settings` `isDefault`, `deliveryDays`, `collectsCash`, `pickupAddress`, `accountNumber` (saved, nothing acted on them); the confirm reminder's `wa_messages.quiet` becomes the store's one quiet hours `{enabled, from, to}` shared with the cart messages, `cart_recovery.quietHours` removed. Store by store (row security).
- `0124_job_due_lists`: **`webhooks_due`** and **`ads_due`** (`tenant_id`, `since`; no row security; no unique key since `0132`): stores with a webhook delivery or an ad event waiting. Lock-free triggers add a store on `webhook_deliveries` and `ad_events` inserts, on an endpoint switched on, on a store-channel order change and on a tracking settings change; the worker reads only these lists (`db.DueList`) instead of opening every store each pass.
- `0125_order_review`: `orders.review`, generated `orders.uncounted` (left out of reports, ads events and the platform rating), `under_review` in the `status_view` CHECK, `sweep_due` also true for a held order with a release time, partial index `idx_orders_review`; `coco_track_outcome()` skips uncounted orders.
- `0126_refused_checkouts`: **`refused_checkouts`** (`id` PK, `day`, `phone`, `customer_name`, `products`, `value_piasters`, `reason` blocked | busy, `tries`, `last_at`; `UNIQUE (tenant_id, day, phone)`; row security): checkouts the store refused, at most 500 rows a store a day, deleted after 30 days (worker).
- `0128_cart_timed`: `storefront_carts.timed`: the time from the cart to the order counts as the buyer's (false for a merchant's own site or server).
- `0127_review_signals`: indexes for the suspect order check: `idx_storefront_carts_visitor` (address, last hour, ordered carts), `idx_orders_same_address` (hash of the written address, store orders).
- `0129_first_refusal`: `customer_rating`: one refusal alone is risky, not critical; every stored tier counted again.
- `0130_store_setup` (2026-12-25): `store_settings.setup`, the guided setup's steps gone through and whether it opens by itself.
- `0131_chat_media` (2026-12-26): `messages.media_key` (the file in object storage), `media_type`, `media_source` (where Meta holds an incoming file until it is copied, then empty); **`chat_media_due`** (`message_id PK`, `tenant_id`, `attempts`, `next_try_at`; ids only, no row security): incoming files the worker still has to copy. Chat files are listed in `uploaded_images` as used; removing a channel clears that mark, so the daily sweep deletes them.
- `0132_wa_outbox_due_no_wait`, `0133_orders_sweep_due_no_wait`, `0134_webhooks_due_no_wait`, `0135_ads_due_no_wait` (2026-12-26): `wa_outbox_due`, `orders_sweep_due`, `webhooks_due` and `ads_due` lose their primary key for a plain index (`idx_<table>_tenant`): two orders of one store adding it to two lists in opposite orders deadlocked. A store may be listed twice for a moment; `db.DueList` reads it once and removes every row.
- `0136_return_case_charge` (2026-12-30): `return_cases.charged_carrier` and `charged_piasters`, what a case's trip really took from a company's account; deleting or correcting the case gives back exactly that.
- `0137_page_draft_details` (2026-12-30): `store_pages.draft_details` and `prev_details` (`slug`, `title`, `description`, `productId`): the details of a live page wait in the draft like its template, and go back with a rollback.
- `0138_cart_dropped` (2026-12-30): `storefront_carts.dropped_at`, when the merchant deleted its abandoned cart; it is listed again only when the customer comes back to it later.
- `0139_validate_constraints` (2026-12-30): the 50 checks and references added `NOT VALID` until `0119` now cover the old rows too.
- `0140_cod_always_on` (2027-01-01): every store has `integrations` row `cod` installed and on; sign-up adds it to new stores.
- `0141_drop_old_coco_pay` (2027-01-01, owner): `incoming_transfers` and `pay_devices` dropped, both empty; CoCo Pay has its own database.
- `0142_one_transfer_app` (2027-01-02, owner): every store's `vodafone_cash` and `instapay` rows in `integrations` become one `coco_pay` (accounts joined, the prepay rules as three choices with rewards), the orders' and carts' channel follows.
- `0143_big_store_indexes` (2027-01-02, measured on the real server): `idx_orders_tab_page` (tab, newest first) replaces `idx_orders_tenant_view`; `idx_orders_period` covers what the reports read of a period's orders, `uncounted` too (replaces `idx_orders_report`); `idx_ledger_period` covers the money of a period (replaces `idx_ledger_tenant_at`); `idx_ledger_auto` the transfers CoCo Pay confirmed by itself.
- `0144_report_speed` (2027-01-02, measured on the real server): stored columns `orders.buyer_phone` (the phone as one buyer, `coco_buyer_phone`) and `orders.campaign`, both in `idx_orders_period`; table `store_buyers` (row security): each buyer's first counted order, kept by the triggers `orders_buyer_*`, so new and returning buyers no longer read every order the store ever had. Trigger `store_settings_customer_tiers` rates the store's customers again only when a setting `customer_rating` reads changes.

### 3.10 Table inventory (96 live tables at `0144`, plus `schema_migrations`)

`0121` added `carrier_ship_attempts`. 70 tables have forced row security:
`abandoned_carts`, `ad_events`, `ad_links`, `ad_signal_marks`, `ad_signals`, `ad_spend`, `ad_spend_daily`, `carrier_account_entries`, `carrier_ship_attempts`, `carrier_shipments`, `categories`, `cod_receivables`, `collections`, `conversations`, `customers`, `damaged_items`, `design_requests`, `discounts`, `idempotency_keys`, `import_templates`, `integrations`, `manager_auth_audit`, `manager_totp`, `merchant_carrier_credentials`, `messages`, `meta_ad_links`, `meta_audiences`, `meta_channels`, `meta_comment_answers`, `meta_comment_post_rules`, `meta_comment_reply`, `meta_wa_order_events`, `newsletter_subscribers`, `notification_reads`, `notifications`, `op_counters`, `order_history`, `order_items`, `order_money_ledger`, `order_tab_counts`, `orders`, `pay_links`, `product_variants`, `products`, `return_cases`, `refused_checkouts`, `return_items`, `stock_movements`, `store_buyers`, `store_keys`, `store_old_links`, `store_origins`, `store_pages`, `store_settings`, `store_theme_history`, `store_theme_versions`, `store_themes`, `storefront_carts`, `subscription_payments`, `team_activity`, `tracking_events`, `uploaded_images`, `users`, `wa_contacts`, `wa_own_templates`, `wa_templates`, `webhook_deliveries`, `webhook_endpoints`, `whatsapp_links`, `whatsapp_outbox`.

26 tables have no row security, each by design: platform tables with no tenant (`tenants`,
`platform_admins`, `platform_settings`, `acme_account`, `acme_challenges`, `meta_inbound`);
lookups made before the store is known (`pay_codes`, `ad_link_codes`, `message_links`,
`ai_tool_tokens`, `meta_channel_routes`, `store_domains`); worker/platform lists with ids only
(`meta_outbox`, `chat_media_due`, `ads_linked_tenants`, `wa_click_tenants`, `wa_outbox_due`, `orders_sweep_due`, `webhooks_due`, `ads_due`,
`subscription_notices`, `tenant_devices`, `platform_bans`, `platform_actions`); and the shared
platform ledgers `phone_outcomes` and `phone_blocks`, read only through `platform_rating`.
Every `tenant_id` table has a tenant-leading index or primary key. Idempotency uniques include
`idempotency_keys (tenant_id, key)`, the
ledger transfer reference (partial, `0051`), `notifications.ref` (partial, `0084`),
`message_links (tenant_id, kind, ref)` and one live public store key.

---

### 3.11 Columns not spelled out above

Every table also has its key and `created_at` where rows are kept in order.

| Table | Columns |
| --- | --- |
| `abandoned_carts` | `first_sent_at`, `second_sent_at`: when the recovery messages went |
| `ad_events`, `ad_links` | `order_number`, `sent_at`; `last_click_at` |
| `cod_receivables` | `shipment_id` |
| `conversations` | `contact_name`, `contact_phone`, `ctwa_clid`, `ctwa_at` (the ad click behind the chat) |
| `manager_auth_audit` | `actor_user_id`, `actor_name`, `manager_user_id`, `manager_name`, `entity_type`, `entity_id` |
| `manager_totp` | `last_action`, `last_actor_id`: the one action a code approved |
| `messages` | `conversation_id` |
| `meta_channels` | `name`, `waba_id`, `dataset_id`, `connected_at` |
| `meta_comment_post_rules`, `meta_inbound` | `post_id`; `body`, `received_at` |
| `order_tab_counts` | `tenant_id`, `status_view`, `needs_action`, `waits_for_transfer`, `n`: the orders tabs' counters |
| `orders` | `customer_delivered_orders`, `customer_refused_orders`, `customer_open_orders`: the customer's record when the order was made |
| `store_buyers` | `phone`, `first_at`: each buyer's first counted order |
| `stock_movements` | `product_id`, `product_name`, `variant_id`, `variant_name` |
| `store_pages`, `store_themes`, `wa_own_templates` | `updated_at`; `broken_at`; `updated_at` |
| `store_theme_versions`, `store_theme_history` | `sections`, `theme_data`; the history also `slug`, `style` |
| `whatsapp_outbox` | `done_at` |

## 4. Redis 8 keys (what the code uses)

| Key / stream | Type | Purpose |
| :--- | :--- | :--- |
| `ev:{<tenant>}` | Stream + publish channel | Live dashboard events: about 2000 entries, expires after a quiet day (`events/publish.go`); replayed by `Last-Event-ID` |
| `sfv:{<tenant>}` | String counter | The store's change version, grown by every event, 7-day TTL (`events.StoreVersion`): reports are kept while it is unchanged |
| `sfc:{<tenant>}` | String counter | The same without the changes orders make (`events.CatalogVersion`), 7-day TTL: the storefront keeps its public copy while it is unchanged; a product that runs out, comes back or reaches its last pieces grows it |
| `signup:<phone>` | String (JSON) | Pending sign-up with the hashed 6-digit code, 10 minutes, 5 tries |
| `signup:reset|<phone>` | String (JSON) | Pending password reset, same store and limits |
| `platform-code:<email>` | String (JSON) | Platform admin password code, hashed, 10 minutes, 5 tries |
| `coco:rate:<scope>` | String counter | Every rate limit (`platform/ratelimit`, one Lua count-and-window; counted in memory while Redis is down). Scopes in the code: `login:`, `login-wrong:<account>|<address>` (10 wrong in 15 minutes), `signup-ip:`, `signup-phone:`, `signup-verify-ip:`, `reset-ip:`, `reset-phone:`, `reset-verify-ip:`, `account-change:`, `platform:`, `login-ip:`, `store-lookup:`, `store-visitor:`, `store:`, `store-key-bad:`, `sf:<route>:<tenant>:<address>`, `sf:cartphone:`, `mcp:<tenant>`, `wa:own:<tenant>`, `nl:<tenant>:<address>`, and the payment page's per-address-and-link key |
| `captcha:<id>` | Hash | One picture of the order check: its cart, the right place, tries; 2 minutes, deleted once used (`internal/captcha`) |
| `captcha:count:<tenant>:<cart>`, `captcha:pass:<tenant>:<cart>` | String | Pictures made for a cart (an hour), and that its buyer passed (10 minutes) |
| `coco:whatsapp:events` | Stream | Published by CoCo Done; read by `coco-worker` in consumer group `coco-worker` (only with `COCO_DONE=on`) |

Background timers run in `coco-worker` from PostgreSQL rows, not a Redis job queue. Stock is held
with PostgreSQL row locks, not Redis counters. WhatsApp daily limits are counted from
`whatsapp_outbox`. Sign-up and reset codes are not in PostgreSQL.
