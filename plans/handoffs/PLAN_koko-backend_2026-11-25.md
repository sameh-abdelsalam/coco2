# Plan: koko Go Backend (Phases 1–10)

> **Status (checked 2026-11-27):** Replaced by `PLAN_orders_2026-11-26.md` (the backend was built and is live). Kept as history.

**Date:** 2026-11-25
**Status:** PLANNED
**Context:** See `plans/handoffs/HANDOFF_koko-backend_2026-11-25.md`, `docs/02_REQUIREMENTS.md`, `docs/03_DATABASE_SCHEMA.md`, `docs/04_API_CONTRACTS.md`, and `docs/12_BACKEND_BUILD_PROMPT.md`.

---

## Problem Statement

The merchant admin dashboard (`apps/admin-dashboard`) is complete and frozen on in-memory sample data, and the server (`koko-vps`) is provisioned with PostgreSQL 18, Redis 8, nginx, Postfix, and `koko-done` (WhatsApp service). We need to build `services/api` in Go so every rule, status, ledger calculation, background job, and Arabic message matches the frontend 1:1.

## Anti-Goals

- Never modify `apps/admin-dashboard/` or `services/koko-done/`.
- Never store money as floats in PostgreSQL (always `BIGINT` piasters).
- Never copy code or conventions from other local projects (`D:/Yalla Orders`).
- Never deploy or alter the server without explicit owner approval.

---

## Phased Implementation Plan

### Phase 1: Skeleton, Auth, Tenants & PIN Gate
- **Goal:** Establish `services/api` Go module with `cmd/api` (`koko-api`) and `cmd/worker` (`koko-worker`), env config, SQL migrations, `/healthz`, structured logging, JWT auth (`owner` / `employee`), tenant middleware/RLS, and Redis-backed owner PIN gate (5 wrong tries -> 15m lock).
- **Files:** `services/api/go.mod`, `services/api/cmd/api/main.go`, `services/api/cmd/worker/main.go`, `services/api/internal/config/`, `services/api/internal/db/`, `services/api/migrations/0001_init.sql`, `services/api/internal/auth/`, `services/api/internal/platform/ratelimit/`.
- **Validates with:** `go vet ./...`, `go test ./...`, up/down migration on empty DB, `GET /healthz`, PIN lock unit tests.

### Phase 2: Catalog (Categories, Products, Variants, Stock)
- **Goal:** Implement `categories`, `products`, and `product_variants` CRUD, category rename propagation and delete-to-`بدون تصنيف`, and transactional stock hold/release helpers.
- **Files:** `services/api/internal/catalog/`, `services/api/migrations/0002_catalog.sql`.
- **Validates with:** `go test ./internal/catalog/...` covering rename/delete product updates and stock hold/release concurrency.

### Phase 3: Customers & Discounts
- **Goal:** Implement `customers` (Egyptian mobile `010/011/012/015` validation, uniqueness, `deliveryRateOf`, `returnedOrders`), `discounts` (`percent`/`fixed`, `minSubtotal`, `maxUses`, `startsAt`/`endsAt`, usage increment).
- **Files:** `services/api/internal/customers/`, `services/api/internal/discounts/`, `services/api/migrations/0003_customers_discounts.sql`.
- **Validates with:** `go test ./internal/customers/... ./internal/discounts/...`.

### Phase 4: Orders & Order Flow Engine + Parity Test
- **Goal:** Port `rules.ts`, `engine.ts`, `ledger.ts`, `derive.ts`, `order-statuses.ts`, `order-history.ts` into Go inside single DB transactions; implement `orders` CRUD, single action endpoint, bulk status & bulk ship, and export frontend sample fixtures to `services/api/testdata/` for the full Parity Test.
- **Files:** `services/api/internal/orders/`, `services/api/testdata/`, `services/api/migrations/0004_orders.sql`.
- **Validates with:** Table-driven tests for every rule/transition/Arabic error + Parity Test verifying all 38 sample orders match `statusView`, `deliveryStatusLabel`, `paymentStatus`, `moneySummary`, `needsActionReason`, and `availableActions`.

### Phase 5: Payments, Wallet Transfers & Reminders
- **Goal:** Implement `incoming_transfers` ingestion, `autoMatchTransfers` (exact reference + exact `prepaidMissing`), `confirm_transfer`, `remind_transfer`, `switch_cod`, and `koko-worker` jobs for `expireTransfers` and `autoRemindTransfers`.
- **Files:** `services/api/internal/payments/`, `services/api/internal/worker/transfers.go`.
- **Validates with:** Tests matching `transfers.ts` fixtures (matched, wrong amount never matched, unmatched, expiry, one-time reminder).

### Phase 6: WhatsApp Confirmation (Koko Done Integration)
- **Goal:** Integrate `koko-done` HTTP client (`link`, `status`, `unlink`, `send`), `koko-worker` Redis Stream consumer for `koko:whatsapp:events`, `numberAge` daily rate limiting in Redis, `confirmation.ts` reply mapping (`confirm`, `change`, `cancel`, `stop`), trusted customer auto-confirm, `callAbove`, and `expireConfirmations` (`no_reply` & `autoCancelHours`).
- **Files:** `services/api/internal/whatsapp/`, `services/api/internal/worker/confirmation.go`.
- **Validates with:** Tests for all confirmation states, daily limit enforcement, and reply handling.

### Phase 7: Shipping, Carrier Billing & COD Collections
- **Goal:** Implement `integrations` (`payment` & `shipping`), governorate/area rate resolution (`ratesFor`), `carrierCharges` (`deduct`, `prepaid`, `invoice`, pickup & collection fees), `collections` CRUD, single/bulk remittance, short-amount resolution, and invoice settlement.
- **Files:** `services/api/internal/shipping/`, `services/api/internal/collections/`.
- **Validates with:** Tests for area overrides, all 3 billing modes, remittance fee breakdown, and short resolution.

### Phase 8: Returns, Exchanges, Lost Shipments & Damaged Goods
- **Goal:** Port `returns-store.ts`, `return-registration.ts`, `damaged-store.ts`, and `markLost`: stock return only on arrival (`receiveReturnCase`), `returnedQuantities` guard, exchange replacement order + `credit` ledger entry, `charge` collection, `carried_forward` -> `previousDue`, `waived`, and `refundCustomer` (with PIN gate).
- **Files:** `services/api/internal/returns/`, `services/api/internal/damaged/`.
- **Validates with:** Parity & table-driven tests for refusal, partial/full return, exchange, lost shipment, and damaged goods.

### Phase 9: Settings, Abandoned Carts, Ad Tracking & SSE (`/api/v1/events`)
- **Goal:** Implement `store_settings`, `abandoned_carts` + recovery worker, `tracking` CAPI background dispatcher + `tracking_events`, Storefront API (`/api/v1/storefront/*`), and Redis Pub/Sub -> SSE `/api/v1/events` stream with exact Arabic notifications.
- **Files:** `services/api/internal/settings/`, `services/api/internal/carts/`, `services/api/internal/tracking/`, `services/api/internal/storefront/`, `services/api/internal/events/`.
- **Validates with:** End-to-end integration tests + `go vet ./...` + `go test ./...`.

### Phase 10: Deploy, Off-Server Backups & Monitoring (Requires Owner Approval)
- **Goal:** Add `deploy/deploy-api.sh` (following `deploy/deploy-koko-done.sh`), run migrations, upload `koko-api` & `koko-worker`, start systemd units, and configure off-server PostgreSQL backups (with tested restore) + uptime/resource alerts.

---

## Quick Start for Phase 1

1. Confirm with the owner on Phase 0 decisions (bootstrap tenant/owner account + backup/monitoring target).
2. Obtain owner approval to begin Phase 1 (`services/api` skeleton).
3. Initialize `services/api/go.mod` and create `cmd/api`, `cmd/worker`, `internal/config`, `internal/db`, and `migrations/0001_init.sql`.
