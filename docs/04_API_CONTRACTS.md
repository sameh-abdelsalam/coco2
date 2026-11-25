# 04. API Contracts & Real-Time Specifications

> Target HTTP & SSE contracts matching `apps/admin-dashboard/src/`, `services/koko-done/`, and `/etc/nginx/sites-available/koko` (`/api/` -> `127.0.0.1:8080`, `/api/v1/events` SSE, `/healthz`).

---

## 1. General Conventions

- **Base Paths:**
  - Health: `GET /healthz` -> `200 OK` (`{"status":"ok"}`)
  - Auth: `/api/v1/auth/*`
  - Merchant Admin API: `/api/v1/admin/*` (Bearer JWT, tenant-scoped)
  - Storefront API: `/api/v1/storefront/*` (`X-Store-API-Key` or store host/slug)
  - Live SSE Stream: `GET /api/v1/events` (authenticated; matches nginx SSE location)
- **JSON Field Names & Units:** Exact camelCase field names from `apps/admin-dashboard/src/` (`deliveryStatus`, `statusView`, `paymentStatus`, `confirmedBy`, `cancelledBy`, `ledger`, `transfer`, `confirmation`, etc.). Monetary values in JSON are **EGP numbers** (converted from integer piasters at the API boundary).
- **Idempotency:** Retriable mutations (`POST` payments, webhooks, remittances, refunds, order actions) accept `Idempotency-Key` header.
- **Error Format:** `{"error": "<Arabic user-facing message>", "code": "<machine_code>", "fields": {"<key>": "<Arabic error>"}}` — Arabic messages match the frontend's exact wording (no `فلوس`, neutral formal Arabic).

---

## 2. Auth & Security

- `POST /api/v1/auth/login` — Email/password or email OTP login -> JWT access + refresh token + user (`id`, `name`, `role`, `tenantId`).
- `POST /api/v1/auth/logout` — Revokes session.
- `GET /api/v1/auth/me` — Current user and tenant summary.
- `POST /api/v1/admin/pin/verify` — `{ "pin": "1234" }` -> Verifies owner PIN for employee-protected actions (`refund`, `reopen`, order delete). Returns short-lived approval token or `429` when locked for 15 minutes after 5 wrong tries.

---

## 3. Merchant Admin API (`/api/v1/admin/*`)

### 3.1 Orders & Engine
- `GET /api/v1/admin/orders` — List orders with derived fields (`statusView`, `deliveryStatusLabel`, `paymentStatus`, `paymentStatusLabel`, `paidAmount`, `needsActionReason`). Query params: `tab`, `search`, `period`, `from`, `to`, `paymentStatus`, `paymentMethod`, `carrier`, `customerStatus`, `page`, `limit`.
- `GET /api/v1/admin/orders/{id}` — Full `FullOrder` with `items`, `ledger`, `history`, `transfer`, `confirmation`, `lost`, `attribution`.
- `POST /api/v1/admin/orders` — Create manual order (same payload as `CreateOrderPage`: customer, items, payment plan/channel/deposit/transfer, initial status, discount code, `previousDue`). Runs `startConfirmation` if `new` and no `prepaidMissing`.
- `PUT /api/v1/admin/orders/{id}` — Edit order details/items (blocked for items if `isShipped`; swaps stock if `stockHeld`).
- `DELETE /api/v1/admin/orders/{id}` — Delete order (requires owner PIN if employee; releases stock if held).
- `POST /api/v1/admin/orders/{id}/actions/{action}` — Executes one engine step (`confirm`, `send_confirmation`, `process`, `ship`, `deliver`, `cancel`, `lost`, `reopen`, `confirm_transfer`, `remind_transfer`, `switch_cod`, `refund`, `compensation`). Validates `checkAction` + `needsPin` + writes `ledger` + `history` atomically in one DB transaction. Returns updated `FullOrder` + `message` (`ACTION_DONE[action]`).
- `POST /api/v1/admin/orders/bulk/status` — `{ "orderIds": [...], "action": "...", "payload": {...} }` -> Per-order results `{ "succeeded": [...], "skipped": [{"id", "orderNumber", "reason"}] }`.
- `POST /api/v1/admin/orders/bulk/ship` — `{ "orderIds": [...], "carrier": "...", "carrierLabel": "..." }` -> Per-order results.

### 3.2 Catalog (Categories & Products)
- `GET/POST /api/v1/admin/categories`, `PUT/DELETE /api/v1/admin/categories/{id}`, `POST /api/v1/admin/categories/bulk-delete`
  - Renaming updates `products.category`; deleting moves products to `بدون تصنيف`.
- `GET/POST /api/v1/admin/products`, `GET/PUT/DELETE /api/v1/admin/products/{id}` — Full `Product` + `variants[]`.

### 3.3 Customers & Discounts
- `GET/POST /api/v1/admin/customers`, `GET/PUT/DELETE /api/v1/admin/customers/{id}` — Validates Egyptian mobile (`010/011/012/015`, 11 digits) and uniqueness.
- `GET/POST /api/v1/admin/discounts`, `PUT/DELETE /api/v1/admin/discounts/{id}`, `POST /api/v1/admin/discounts/{id}/toggle`

### 3.4 Payments, Incoming Transfers & Shipping Integrations
- `GET /api/v1/admin/integrations` — All payment & shipping apps.
- `POST /api/v1/admin/integrations/{id}/install` / `uninstall` / `PUT .../settings` — Updates `enabled`, `settings` (`accounts`, `prepaidDiscount`, `extraFee`, `maxOrderValue`, `billing`, `fees`, `policies`, `rates`, `isDefault`, `couriers`, etc.). Saving `isDefault: true` clears it on other shipping apps.
- `POST /api/v1/admin/integrations/{id}/settle-invoice` — Records monthly invoice settlement (`billing.owed = 0`).
- `POST /api/v1/admin/transfers/incoming` — Phone app webhook/endpoint to ingest an incoming wallet/InstaPay SMS (`channel`, `amount`, `reference`, `from`, `receivedAt`) and immediately trigger `autoMatchTransfers`.

### 3.5 Collections, Returns & Damaged Goods
- `GET /api/v1/admin/collections` — List COD collections + carrier accounts summary.
- `POST /api/v1/admin/collections/remit` — `{ "collectionIds": [...], "arrivedAmount": ..., "fees": ..., "reference": "...", "shortMode": "short" | "fees" }` -> Updates collections and appends `remittance` to each order's ledger.
- `POST /api/v1/admin/collections/{id}/resolve-short` — `{ "mode": "received" | "fees" }` -> Resolves a `short` collection.
- `GET/POST /api/v1/admin/returns`, `PUT /api/v1/admin/returns/{id}` — Register/edit `ReturnCase` (creates replacement order on `exchange`, updates original order status & log, charges carrier account).
- `POST /api/v1/admin/returns/{id}/receive` — `InspectReturnDialog` (`items` final conditions, `surcharge`) -> Restocks good items, creates `damaged_items` for damaged ones, updates `moneyStatus`.
- `POST /api/v1/admin/returns/{id}/refund` — Refunds customer (`refundCustomer` + PIN gate if employee).
- `POST /api/v1/admin/returns/{id}/collect` — Records customer payment (`collectCaseCharge` -> `charge` ledger line).
- `POST /api/v1/admin/returns/{id}/carry-forward` / `waive`
- `GET/POST /api/v1/admin/damaged`, `PUT/DELETE /api/v1/admin/damaged/{id}`

### 3.6 Abandoned Carts, Settings, WhatsApp & Tracking
- `GET/DELETE /api/v1/admin/abandoned-carts`, `GET/PUT /api/v1/admin/abandoned-carts/settings`
- `GET/PUT /api/v1/admin/settings` — `StoreSettings` (`store`, `style`, `tracking`, `confirmation`, `orderFlow`, `security`).
- `POST /api/v1/admin/whatsapp/link`, `GET /api/v1/admin/whatsapp/status`, `DELETE /api/v1/admin/whatsapp/link` — Proxies to `services/koko-done` (`/v1/stores/{tenant}/link`, etc.).
- `GET /api/v1/admin/tracking/events` — Recent CAPI events (`TrackingEvent[]`).

---

## 4. Storefront API (`/api/v1/storefront/*`)

- `GET /api/v1/storefront/config` — Store info, style, active payment & shipping methods, governorates/areas.
- `GET /api/v1/storefront/products` & `GET /api/v1/storefront/products/{id}` — Published catalog.
- `POST /api/v1/storefront/discounts/validate` — Validates coupon code against subtotal.
- `POST /api/v1/storefront/checkout` — Atomic inventory check/decrement, creates `FullOrder` (`channel: 'store'`), applies `previousDue` if any, starts transfer timer or confirmation flow.
- `POST /api/v1/storefront/orders/{id}/transfer-reference` — Customer submits wallet transaction reference (`submitTransferReference` -> `checking` -> `autoMatchTransfers`).

---

## 5. Real-Time SSE Stream (`GET /api/v1/events`)

Matches nginx `/api/v1/events` (no buffering, 1-hour timeout) and `notify` in the frontend:

```json
{
  "event": "notification",
  "timestamp": "2026-11-25T04:00:00Z",
  "data": {
    "level": "success",
    "title": "تم التأكيد تلقائيًا عبر واتساب",
    "description": "#ORD-10435",
    "group": "wa-confirmed",
    "orderId": "ord_..."
  }
}
```

Events emitted:
- `order.created` (new storefront order)
- `order.updated` (status/ledger change)
- `whatsapp.status` (`connected`, `disconnected`, `logged_out`)
- `notification` (matching `notify.ts` groups: `wa-confirmed`, `wa-cancelled`, `wa-no-reply`, `transfer-matched`, `transfer-reminder`, `payment-failed`).
