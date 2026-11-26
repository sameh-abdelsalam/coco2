# 03. Database Schema & Data Integrity Architecture

> Target PostgreSQL 18 + Redis 8 schema matching the frozen frontend modules (`apps/admin-dashboard/src/`). Not implemented yet.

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
- **`users`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `name TEXT NOT NULL`, `email CITEXT UNIQUE NOT NULL`, `password_hash TEXT NOT NULL`, `role TEXT NOT NULL CHECK (role IN ('owner', 'employee'))`, `active BOOLEAN DEFAULT true`, `created_at TIMESTAMPTZ`.
- **`auth_codes`**: `id UUID PK`, `email CITEXT NOT NULL`, `code_hash TEXT NOT NULL`, `purpose TEXT NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`, `used_at TIMESTAMPTZ`.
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
- **`customers`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `name TEXT NOT NULL`, `phone TEXT NOT NULL`, `alt_phone TEXT`, `has_whatsapp BOOLEAN NOT NULL DEFAULT true`, `governorate TEXT NOT NULL`, `address TEXT NOT NULL DEFAULT ''`, `delivered_orders INT NOT NULL DEFAULT 0`, `refused_orders INT NOT NULL DEFAULT 0`, `returned_orders INT NOT NULL DEFAULT 0`, `open_orders INT NOT NULL DEFAULT 0`, `notes TEXT`, `created_at TIMESTAMPTZ`, `UNIQUE (tenant_id, phone)`.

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
- **`recovery_settings`**: `tenant_id UUID PK`, `enabled BOOLEAN NOT NULL DEFAULT false`, `first_delay_minutes INT NOT NULL DEFAULT 30`, `first_text TEXT NOT NULL DEFAULT ''`, `second_delay_minutes INT NOT NULL DEFAULT 1440`, `second_text TEXT NOT NULL DEFAULT ''`, `send_coupon BOOLEAN NOT NULL DEFAULT false`, `coupon_id UUID REFERENCES discounts(id)`.
- **`tracking_events`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `platform TEXT NOT NULL CHECK (platform IN ('meta', 'tiktok', 'google', 'snapchat'))`, `event TEXT NOT NULL`, `order_number TEXT`, `at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `ok BOOLEAN NOT NULL`, `error TEXT`.

### 3.8 Store connection (migration `0023_store_keys`, storefront plan S1)
- **`store_keys`**: `id UUID PK`, `tenant_id UUID NOT NULL`, `kind TEXT CHECK (kind IN ('public', 'secret'))`, `name TEXT`, `display TEXT NOT NULL` (the whole public key; the start of a secret key), `secret_hash BYTEA NOT NULL` (SHA-256 of the whole key), `created_at`, `last_used_at` (written at most once a minute), `revoked_at`. One live public key per store (partial unique index). Keys are `pk_live_` / `sk_live_` + tenant id without dashes + `_` + 32 random bytes.
- **`storefront_carts`** (migration `0024`, plan S2): `id UUID PK` (the store keeps only this), `tenant_id`, `items JSONB` (`[{productId, variantId, quantity}]`, never prices), `governorate`, `area`, `payment_method`, `plan`, `coupon`, `customer_name`, `customer_phone`, `order_id`, `order_number` (set once the cart becomes an order), `created_at`, `updated_at`. Forced row-level security.
- **`store_origins`**: `tenant_id`, `host CITEXT` (`mystore.com` or `localhost:3000`, stored without `www.`), `created_at`; primary key `(tenant_id, host)`. Both tables force row-level security.

---

## 4. Redis 8 Key Architecture

| Key / Stream | Type | Purpose & TTL |
| :--- | :--- | :--- |
| `koko:whatsapp:events` | Stream | Published by `services/koko-done`; consumed by `koko-worker` consumer group `koko-api-workers` |
| `koko:jobs` | Stream / Asynq | Background jobs: confirmation timeouts, transfer expiry/reminders, CAPI dispatch, emails |
| `koko:sse:{tenant_id}` | Pub/Sub | Real-time events fanned out to `/api/v1/events` SSE connections |
| `koko:pin_lock:{tenant_id}:{user_id}` | Hash / String | Owner PIN failed attempts counter & 15-minute lockout (`TTL 900s`) |
| `koko:wa_daily:{tenant_id}:{YYYY-MM-DD}` | String | Daily WhatsApp outbound message counter enforced against `numberAge` limit (`TTL 48h`) |
| `koko:inv:{tenant_id}:{variant_id}` | String | Atomic inventory counter for high-concurrency storefront checkout via Lua |
| `koko:rate:{scope}:{key}` | String | Per-user / per-tenant / per-IP rate limiting counters |
