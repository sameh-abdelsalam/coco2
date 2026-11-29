# 02. Functional & Non-Functional Requirements Specification

> Grounded in the frozen merchant admin dashboard (`apps/admin-dashboard/src/`), `docs/11_ORDER_LIFECYCLE.md`, and the owner's decisions. The backend is built and live; what is done and what is not is in `docs/07_CURRENT_STATE.md` (checked 2026-11-27).

---

## 1. Business Vision & Platform Scope

**koko** is a multi-tenant e-commerce platform for Egyptian merchants (`ج.م` / EGP). Every merchant gets a store at `kokoorders.online/store/<slug>` on the central Storefront API (themes the merchant can edit are planned; hand-made designs on request), can connect their own site with store keys, and a unified Merchant Admin Dashboard managing:
- Orders and the full order lifecycle engine (confirmation, preparation, shipping, delivery, refusal, return, exchange, lost/damaged shipments).
- Immutable financial money ledger per order, wallet transfer matching, COD collections, and shipping company accounting.
- Automatic WhatsApp confirmation and transfer reminders via **Koko Done** (`services/koko-done`).
- Products (with variants), categories, customers (delivery success rate), discount codes, abandoned carts, damaged goods, and ad tracking (Meta, TikTok, Google, Snapchat).

---

## 2. Core Functional Requirements

### 2.1 Multi-Tenancy, Auth & Security
- Every table carries `tenant_id` with PostgreSQL Row-Level Security (RLS) or mandatory tenant filtering on every query.
- **Accounts & Roles:** `owner` and `employee` accounts per tenant.
- **Manager approval:** Protected actions (`refund`, `reopen`, and the deletes) need a 6-digit code from a manager's authenticator app when a team member performs them; with no app linked only the owner may do them (the owner PIN was removed on 2026-11-26). Wrong codes lock approvals for 10 minutes after 5 tries.
- **Rate Limiting & Idempotency:** Per-user and per-tenant rate limits in Redis; `Idempotency-Key` support on retriable writes (payments, webhooks, remittances, refunds).

### 2.2 Orders & State Machine (`lib/order-flow/`)
- **Stored Delivery Statuses (`DeliveryStatusId`):** `new`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled_before_ship`, `delivery_refused`, `partial_return`, `full_return`, `exchanged`, `lost`.
- **Derived Shown Statuses (`OrderStatusViewId`):** Splits `confirmed` into `confirmed_manual` / `confirmed_auto` (`confirmedBy`) and `cancelled_before_ship` into `cancelled_manual` / `cancelled_auto` (`cancelledBy`), and surfaces `awaiting_confirmation` (قيد التأكيد, `confirmation.state === 'waiting_reply'`), `confirmation_failed` (`confirmation.state === 'no_reply'`) and `payment_failed` (`transfer.state === 'failed'`) for `new` orders.
- **Computed Tabs:** `all`, `needs_action` (driven by `needsActionReason`), and `waiting_payment` (`awaiting_transfer` or `awaiting_confirmation`).
- **Allowed Actions (`rules.ts` & `engine.ts`):** `confirm`, `send_confirmation`, `process`, `ship`, `deliver`, `cancel`, `refuse`, `return`, `exchange`, `lost`, `reopen`, `confirm_transfer`, `remind_transfer`, `switch_cod`, `refund`, `compensation`.
- **Bulk Operations:** Bulk status change (`confirm`, `send_confirmation`, `remind_transfer`, `process`, `deliver`, `cancel`) and bulk shipping (`ship`), returning per-order success/skip reasons.
- **Activity Log (`history`):** Every order mutation appends an immutable `OrderEvent` (`created`, `payment`, `delivery`, `carrier`, `edit`, `message`, `label`, `return`, `exchange`, `money`, `stock`, `approval`) in the same database transaction.
- **Order Source:** Two separate fields — `channel` (`store` | `manual`) and `source` (`direct` | `meta` | `tiktok` | `google` | `snapchat` | `whatsapp`), plus optional `attribution` (UTM, `clickId`, `landingPage`).

### 2.3 Money Ledger & Wallet Transfers (`ledger.ts`, `transfers.ts`, `payment-status.ts`)
- **Payment Plans (`paymentPlan`):** `cod` (cash on delivery), `wallet` (full electronic transfer), `deposit` (partial transfer "الدفع الجزئي" + rest on delivery).
- **Immutable Ledger (`ledger`):** Entries of kind `transfer`, `credit`, `cod_collected`, `refund`, `remittance`, `compensation`, `charge`. Stored in integer piasters in PostgreSQL; exposed as EGP numbers in JSON.
- **Derived Payment Status (`PaymentStatus`):** Computed strictly from the ledger and `transfer`: `unpaid`, `awaiting_transfer`, `awaiting_confirmation`, `partially_paid`, `paid`, `collected_by_courier`, `payment_issue`, `refunded`. (`charge` lines on returns do not count as order payment.)
- **Automatic Transfer Matching:** Matches orders in `transfer.state === 'checking'` against incoming phone transfer messages (`incoming_transfers`) by exact `reference` AND exact `amount === prepaidMissing`. Each incoming message can match at most one order.
- **Timeouts & Reminders:** Background worker expires overdue `awaiting`/`checking` transfers after `transferTimeoutMinutes` (default 10 min) and sends a one-time WhatsApp reminder after `transferReminderMinutes` when `transferReminderAuto` is enabled.

### 2.4 WhatsApp Confirmation (`confirmation.ts` & `services/koko-done`)
- Communicates with `services/koko-done` (`127.0.0.1:8090`) via HTTP API (`POST/GET/DELETE /v1/stores/{tenant}`, `POST /v1/stores/{tenant}/messages`) and consumes `koko:whatsapp:events` Redis Stream (`connected`, `disconnected`, `logged_out`, `qr_success`, `message`, `sent`, `failed`).
- Enforces daily sending limits by `numberAge` (`old` vs `new`) before dispatching messages.
- **Confirmation Flow:**
  - Trusted customers (`deliverySuccessRate >= trustedRate` and below `callAbove`) are auto-confirmed (`confirmedBy: 'auto'`, channel `trusted`).
  - Otherwise sends WhatsApp confirmation when connected and `autoSend` is on.
  - Customer numbered replies map to `confirm`, `change`, `cancel`, `stop`: `confirm` auto-confirms (unless `total >= callAbove` -> `call_needed`), `cancel` auto-cancels (`cancelledBy: 'auto'`), `change` sets `change_requested` with `customerNote`, `stop` disables further WhatsApp messages (`manual`).
  - Background worker marks `waiting_reply` as `no_reply` after `replyHours` and optionally auto-cancels after `autoCancelHours`.

### 2.5 Shipping, Carrier Billing & COD Collections (`integrations-store.ts`, `collections-store.ts`)
- **Payment & Shipping Apps:** App-store model (`cod`, `vodafone_cash`, `instapay`; `own_couriers` and any number of shipping companies: `private_company`, `co_<id>`) with per-governorate and per-area pricing (`price`, `cost`, `returnPrice`, `exchangePrice`, `ships`), free shipping threshold, COD fee, and who-pays policies (`store`, `customer_full`, `customer_half`, `customer_fixed`).
- **Carrier Billing Modes:** `deduct` (fees deducted from COD collections, remitted daily, weekly or every N days), `per_shipment` (paid by wallet, InstaPay or cash, at pickup or later into `owed`), `prepaid` (balance decremented on shipment/return with `lowBalanceAt` warning), `deposit` (fixed `depositAmount` drawn down and topped back up), `invoice` (monthly `owed`). Every change to a balance or `owed` is a movement in `carrier_account_entries`.
- **Carrier Fees:** `pickupMode` (`none`, `per_visit`, `per_shipment`) + `collectionPercent` / `collectionFixed`.
- **Collections:** Tracks COD cash held by companies or store couriers (`out_for_delivery`, `held`, `remitted`, `short`). Supports single and bulk remittance, recording fees, and resolving short amounts (recorded as payment or written off as carrier fees).

### 2.6 Returns, Exchanges, Lost Shipments & Damaged Goods (`returns-store.ts`, `damaged-store.ts`)
- **Return Cases (`refusal`, `return`, `exchange`):**
  - Stock returns **only** upon arrival & inspection (`receiveReturnCase`), not on registration. Good pieces return to stock; `damaged` / `customer_damaged` pieces create `damaged_items` records.
  - Prevents returning quantities already included in other open/closed cases (`returnedQuantities`).
  - **Exchanges:** Creates a linked replacement order carrying the returned pieces' value as `credit` in its ledger.
  - **Money Settlement:** `refund_pending`, `refunded`, `collect_pending`, `collected`, `carried_forward` (added as `previousDue` on the customer's next order), `waived`.
- **Lost Shipments:** Tracks `lost` / `damaged` bearer (`carrier`, `store`, `split`), `goodsCost` at purchase price, `shippingCost`, damaged goods records, carrier compensation, and `resend` (linked replacement order) or `refund`.
- **Damaged Goods:** Tracks items from `return`, `shipping`, or `warehouse` across `pending`, `written_off`, `repaired`, `to_supplier`, `claimed`.

### 2.7 Catalog, Customers, Discounts, Abandoned Carts & Ad Tracking
- **Categories:** Publish/hide; renaming updates products; deleting moves products to `بدون تصنيف`.
- **Products:** Supports simple products and 2-level variants, SKU, `price`, `compareAtPrice`, `costPrice`, `stock`, `storePage` content, `shipping` dimensions, and `published`/`draft` status.
- **Customers:** Unique Egyptian mobile (`010/011/012/015`, 11 digits), `deliveredOrders`, `refusedOrders`, `returnedOrders`, live `deliveryRateOf`.
- **Discounts:** `percent` or `fixed`, `minSubtotal`, `maxUses`, `used`, `startsAt`, `endsAt`, `active`.
- **Abandoned Carts & Recovery:** Tracks carts (`abandoned`, `recovered_self`, `recovered_whatsapp`), 2-step WhatsApp recovery messages with optional discount coupon.
- **Ad Tracking & CAPI:** Per-platform settings (Meta, TikTok, Google, Snapchat, Google Offline Conversions), server-side event dispatch off the request path, `tracking_events` log, monthly ad spend, and `purchaseAt` (`ordered` | `confirmed` | `delivered`).

### 2.8 Live Events (SSE)
- Single SSE endpoint at `/api/v1/events` pushing real-time notifications (new store order, WhatsApp reply/confirmation/cancellation/no-reply, transfer matched/failed/reminder, status changes) with the exact Arabic titles and descriptions used by `notify` in the frontend.

---

## 3. Non-Functional Requirements (NFRs)

| Metric / Requirement | Target Standard |
| :--- | :--- |
| **Stack** | Go (single module producing `koko-api` and `koko-worker`), PostgreSQL 18, Redis 8 |
| **Stateless Design** | No in-memory session/order state in API processes; horizontal scaling by adding nodes |
| **Financial Precision** | Integer piasters (`BIGINT`) in DB; immutable ledger; transactional updates |
| **Inventory Safety** | Transactional stock hold and release in PostgreSQL with row locks (a Redis reservation for flash sales is a later option) |
| **Background Work** | `koko-worker` for WhatsApp (outbox and Redis stream), transfer matching and expiry, confirmation timers; ad events are not built |
| **Parity** | 100% behavioral & Arabic copy parity with `apps/admin-dashboard/src/` |
| **Observability & Backups** | Structured JSON logs, `/healthz`, off-server backups with tested restore, and uptime/resource alerts before going live |
