# 04. API Contracts & Real-Time Specifications

> The routes `services/api` serves (checked against `cmd/api/main.go` and every `Routes` function on
> 2026-11-27). nginx sends `/api/`, `/pay/` and `/healthz` to the API on 127.0.0.1:8080. Change this file
> in the same change as the code.

---

## 1. General Conventions

- **Base Paths:**
  - Health: `GET /healthz` -> `200 OK` (`{"status":"ok"}`)
  - Auth: `/api/v1/auth/*`
  - Merchant Admin API: `/api/v1/admin/*` (Bearer JWT, tenant-scoped)
  - Storefront API: `/api/v1/storefront/*` (`X-Store-Key`, section 4.0); store lookup `GET /api/v1/stores/{slug}`
  - Customer payment page: `GET /pay/{code}` (HTML) and `/api/v1/pay/{code}` (section 3.7)
  - Live SSE Stream: `GET /api/v1/events` (authenticated; matches nginx SSE location)
- **JSON Field Names & Units:** Exact camelCase field names from `apps/admin-dashboard/src/` (`deliveryStatus`, `statusView`, `paymentStatus`, `confirmedBy`, `cancelledBy`, `ledger`, `transfer`, `confirmation`, etc.). Monetary values in JSON are **EGP numbers** (converted from integer piasters at the API boundary).
- **Idempotency (implemented 2026-11-26):** every write under `/api/v1/admin/*` accepts an `Idempotency-Key` header (one fresh key per user action, at most 200 characters). The same key again returns the first answer (header `Idempotent-Replay: true`); `409 in_progress` while the first is still running; `422 idempotency_mismatch` if the key was used for another method or path. A server error releases the key so the retry runs.
- **Protected actions:** a team member's protected action (refund, reopen, deletes) needs a manager's authenticator code in `X-Manager-Code` (section 2.1). With no manager linked only the owner may do it: a team member gets `403 approval_needed`. The owner PIN (`X-Owner-Pin`) was removed on 2026-11-26.
- **Permissions:** every `/admin` route checks the member's permissions (`auth.RequirePermissions`; the owner may do everything); some groups are owner only (noted below).
- **Error Format:** `{"error": "<Arabic user-facing message>", "code": "<machine_code>", "fields": {"<key>": "<Arabic error>"}}` — Arabic messages match the frontend's exact wording (no `فلوس`, neutral formal Arabic).

---

## 2. Auth & Security

- `POST /api/v1/auth/signup/start` — `{storeName, storeSlug, name, email, password}`: checks the fields and the reserved link names, emails a 6-digit code (10 minutes, 5 tries, limits per client and per email). `POST /api/v1/auth/signup/verify` — `{email, code}`: creates the store and the owner and signs in. The old open `/auth/register` is gone.
- `POST /api/v1/auth/login` — `{email, password}` → a JWT (30 days, `JWT_TTL`) in the body and an HttpOnly session cookie, and the user (`id`, `tenantId`, `name`, `email`, `role`, `active`, `number`). A stopped account or a wrong email or password gets the same `401`. 20 tries a minute per client. `POST /api/v1/auth/refresh` (signed in) gives a fresh token; the dashboard calls it on start and every 6 hours.
- `POST /api/v1/auth/password/start` — `{email}`: emails a 6-digit reset code (10 minutes, 5 tries); the answer is the same whether the email has an account or not. `POST /api/v1/auth/password/reset` — `{email, code, password}`: saves the new password; the user then signs in with it.
- `POST /api/v1/auth/logout` — Ends the session.
- `GET /api/v1/auth/me` — Current user and store. Also accepts a koko Pay device key.
- Team (owner only, `internal/team`): `GET /admin/team/permissions`, `GET/POST /admin/team/members`, `PUT /admin/team/members/{id}`, `PUT /admin/team/members/{id}/password`, `GET /admin/team/performance?from=&to=`. Older routes `GET/POST /admin/employees` (owner only) are still mounted.

### 2.1 Manager approval by authenticator codes (implemented 2026-11-26, local, `internal/managerauth`)

Each manager (today: a user with role `owner`) links an authenticator app (Google Authenticator or any
RFC 6238 app: 20-byte random secret, 6 digits, 30 seconds, SHA-1, one time step of drift either way).
Once any manager is linked, an employee's protected action runs only with a valid code from any active
manager. The secret is encrypted at rest (AES-256-GCM, key derived from `APP_SECRET`, bound to the store
and manager) and is returned only once, by the setup route.

**Protected actions** (one list: `Protected` in `internal/managerauth/actions.go`; the order steps are the
ones with `NeedsPin`, checked by a test):

| Action id | Endpoint |
| --- | --- |
| `order.delete` | `DELETE /admin/orders/{id}` |
| `order.reopen`, `order.refund` | `POST /admin/orders/{id}/actions/reopen`, `.../actions/refund` |
| `customer.delete` | `DELETE /admin/customers/{id}` |
| `product.delete` | `DELETE /admin/products/{id}` |
| `category.delete` | `DELETE /admin/categories/{id}`, `POST /admin/categories/bulk-delete` |
| `discount.delete` | `DELETE /admin/discounts/{id}` |
| `return.delete` | `DELETE /admin/returns/{id}` |
| `damaged.delete` | `DELETE /admin/damaged/{id}` |
| `cart.delete` | `DELETE /admin/carts/{id}`, `POST /admin/carts/bulk-delete` |
| `whatsapp.unlink` | `DELETE /admin/whatsapp/link` (owner-only route) |

(`settings.security` is still defined in `actions.go` but no route uses it since the PIN route was removed.)

**Sending the code:** the protected request itself carries `X-Manager-Code: 123456` (preferred: the
check and the audit line are one transaction, then the action runs). The owner needs no code, except for
`settings.security`. The role check of owner-only routes still applies after approval.

**No manager linked:** only the owner may do a protected action; a team member gets
`403 approval_needed` ("هذا الإجراء يحتاج كود تطبيق المصادقة من المدير..."). The owner PIN is gone
(2026-11-26).

**Refusals** (`fields.managerCode` carries the same message):

| Status | `code` | Message |
| --- | --- | --- |
| 403 | `manager_code_required` | هذا الإجراء يحتاج موافقة المدير. أدخل الكود الظاهر في تطبيق المصادقة لدى المدير. |
| 422 | `manager_code_wrong` | كود الموافقة غير صحيح أو انتهت صلاحيته. |
| 422 | `manager_code_reused` | تم استخدام هذا الكود من قبل. انتظر ظهور الكود التالي في التطبيق. |
| 403 | `manager_code_locked` | تم إيقاف موافقة المدير مؤقتًا بعد 5 محاولات خاطئة. حاول مرة أخرى بعد 10 دقائق. |

Rules: a code approves one kind of action for one employee while it is valid (up to about 90 seconds),
so a batch of deletes needs one code; the same code for another action or another employee is refused as
used (`manager_code_reused`, not counted as a wrong try; migration `0013`). 5 wrong codes lock each manager of the store for 10 minutes (counted per store and per
manager; a wrong code counts against every linked manager not locked yet); a right code from a locked
manager is refused. Because idempotency keeps 4xx answers, the dashboard sends a new `Idempotency-Key`
when it retries with a code.

**Routes** (under `/api/v1/admin/manager-auth`):
- `GET /status` (any user) — `{"enabled": bool}`; managers also get `"me": "none" | "pending" | "active"` and
  `"managers": [{"userId", "name", "status", "locked", "createdAt", "activatedAt"}]`. `enabled` tells the
  dashboard whether a team member can ask for a code (true) or must leave the action to the owner (false).
- `POST /setup` (owner) — starts or restarts a pending link: `{"otpauthUri", "secret", "issuer", "digits", "period"}`,
  `Cache-Control: no-store`. The only time the secret leaves the server. `409 already_linked` when active.
- `POST /setup/confirm` (owner) — `{"code"}` activates the link: `{"status": "active", "message": "تم ربط تطبيق المصادقة"}`;
  wrong code `422 manager_code_wrong` (same lock); `409 no_pending_setup`, `409 already_linked`.
- `DELETE /managers/{userId}` (owner) — unlinks a manager (to relink, or a lost phone); written to the audit
  log: `{"message": "تم إلغاء ربط تطبيق المصادقة"}`, `404 not_linked`.
- `POST /verify` (any user) — `{"code", "action", "entityId"}` checks a code for one protected action and uses
  it up: `{"verified": true, "approvedBy": "<manager name>"}`; refusals above; `400 unknown_action`;
  `409 manager_auth_off` when no manager is linked.
- `GET /audit?page=1&pageSize=10` (owner) — newest first, default 10, at most 200:
  `{"data": [{"id", "actorUserId", "actorName", "action", "actionLabel", "entityType", "entityId", "result"
  ("accepted" | "rejected" | "locked"), "reason" ("ok" | "missing_code" | "wrong_code" | "reused_code" | "locked"),
  "managerUserId", "managerName", "createdAt"}], "total", "page", "pageSize"}`. One line per code attempt,
  plus the owner's link (`manager_auth.enable`) and unlink (`manager_auth.reset`). Never the secret or the
  code. The owner's own protected actions are not written here.

Order steps approved by a code log the approving manager's name in the order's activity line.

**Dashboard (implemented 2026-11-26):** `src/lib/api/client.ts` answers `manager_code_required`
by opening the one approval window (`ApprovalPrompt`) and sending the request again with
`X-Manager-Code` and a fresh `Idempotency-Key`; after `manager_code_wrong` or `manager_code_reused` it
asks again with the server's message under the field.
`withSharedApproval` sends one approval with every request of a batch delete. `usePinGate` asks a team member for
the code when `GET /status` says `enabled`, and otherwise says only the owner may act. Settings > موافقة المدير: linking with a QR code, the linked
managers with unlink, and the audit log (10 a page).

---

## 3. Merchant Admin API (`/api/v1/admin/*`)

### 3.1 Orders & Engine
- `GET /api/v1/admin/orders` (implemented 2026-11-26) — Query: `tab` (`all`, `needs_action`, `waiting_payment` or a shown status), `search` (order number, customer name, phone, city, tracking number), `period` (`today`, `yesterday`, `last_7_days`, `this_month`, `last_30_days`, or `custom` with `from` and `to` as `YYYY-MM-DD`, Cairo days, on the creation time), `paymentStatus`, `paymentMethod` (`cod`, or the id of an installed wallet app: its transfer channel or payment name), `customerStatus` (`high_delivery` 90% and up, `risky` under 75%, `new` no delivered or refused order, `duplicate` another counted order from the same mobile within a day, `blocked` a blocked customer with either number; 2026-11-29), `customer` (a phone: orders of that number, main or extra), `number` (one order number, exact), `deliveryStatus` (one stored delivery status, for example `new`), `page` (default 1), `limit` (default 10, at most 200). Newest first. Each `OrderView` here and in `GET /admin/orders/{id}` may carry `flags` (`duplicateOf`: the other order numbers, `blocked`: why). Search and phones are indexed (migration `0033`). Answer: `{"orders": [OrderView], "total", "page", "pageSize", "tabCounts": {"all", "needs_action", "waiting_payment", "<shown status>": n}}`; tab counters cover all of the store's orders, like the dashboard.
  - `OrderView` = the `FullOrder` with its derived fields (`statusView`, `deliveryStatusLabel`, `paymentStatus`, `paymentStatusLabel`, `paidAmount`) plus `needsActionReason`, `refundDue`, `moneySummary` and `actions` (allowed steps in display order: `id`, `label`, `group`, `tone`, `blocked` (reason or null), `needsPin`).
- `GET /api/v1/admin/orders/{id}` (implemented) — `{"data": OrderView}` with `items`, `ledger`, `history`, `transfer`, `confirmation`, `lost`, `attribution`. `404` with "هذا الطلب غير موجود. ربما حُذف."
- `POST /api/v1/admin/orders` (implemented) — Manual order from the create page: `customerName`, `customerPhone`, `customerAltPhone`, `customerGovernorate`, `customerArea`, `customerAddress`, `customerHasWhatsApp`, `items` (`name`, `variant`, `quantity`; `unitPrice` only with `itemPricesManual`), `notes`, `source`/`sourceLabel`/`sourceColor`, `shippingFee` (only with `shippingManual`), `addCarried`, `discountCode`, `carrier` (empty: the method serving the governorate), `paymentPlan` (`cod`, `wallet`, `deposit`), `depositAmount` (typed deposit, 0: the store rule), `transfer` (`channel`, `arrived`, `reference`, `senderPhone`). Every amount is computed by the server (`internal/pricing`, 2026-11-30): catalog prices, shipping price, cash fee, wallet discount and fee, code discount, carried amount, total, deposit; `total`, `previousDue`, `carrierLabel` and `paymentChannel` sent by a browser are ignored. The API numbers the order (`OR-10401` and up per store, from the database), checks the fields with the create page's messages (`422` with `fields`: `phone`, `altPhone`, `name`, `governorate`, `address`, `products`, `carrier`, `method`, `deposit`, `reference`, `coupon`), refuses a `transfer` that says it already arrived when its `reference` already confirmed another order (2026-12-02, `reference`: "رقم العملية هذا مسجّل على طلب آخر."), checks and counts the discount code in the same transaction, sets the transfer deadline from the chosen method's prepay rule (`settings.prepay.timeoutMinutes`, 2026-12-02), copies the customer's record by phone, and writes the creation line. Store orders are priced by the same rules (section 4.1). A new order starts confirmation (trusted customer, WhatsApp request) or the transfer timer and payment link. Answer `201 {"data": OrderView, "message": "تم إنشاء الطلب"}`.
- `POST /api/v1/admin/orders/quote` (2026-11-30, permission `orders.edit`) — The same body as the create; nothing is saved. Answer `{"data": {"totals": {"products", "codeDiscount", "prepaidDiscount", "shipping", "freeShipping", "codFee", "extraFee", "carried", "total", "plan", "payNow", "payOnDelivery"}, "items", "owed", "owedOrders", "depositSuggested", "carrier", "carrierLabel", "paymentChannel", "errors": {field: message}}}`. Sent without an Idempotency-Key.
- `PUT /api/v1/admin/orders/{id}` (implemented) — Edit: customer fields, `items`, `notes`, `shippingFee`, source (manual orders only). Products cannot change after shipping ("خرج الطلب للشحن، فلا يمكن تغيير منتجاته..."); held stock is swapped with row locks ("المخزون لا يكفي: ..."). Total = products - saved code discount + shipping, plus the earlier due, as the edit page does. Writes an `edit` history line.
- `DELETE /api/v1/admin/orders/{id}` (implemented) — Owner, or a team member with a manager's code (2.1). Everything the order opened closes with it, like cancel: held stock goes back, an open collection line is dropped and the customer's open-order count closes.
- `POST /api/v1/admin/orders/{id}/actions/{action}` (implemented 2026-11-26) — One engine step in one transaction (order, ledger, stock with row locks, collections, customer record, damaged goods, history). Steps and body fields: `confirm` (`allowShortage`, `channel`), `process`, `ship` (`carrier`, `carrierLabel`, `trackingNumber`; opens the collection line and charges the carrier account through O5), `deliver` (`collected` in pounds, default the full amount; `shortReason` when less), `cancel` (`reason`, `by`), `lost` (`kind`, `bearer`, `carrierAmount`, `shippingCost`, `resolution`, `note`), `reopen` (`reason`, protected), `confirm_transfer` (`amount`, `reference`; a full transfer starts confirmation), `remind_transfer`, `switch_cod`, `request_prepay` (`amount` in pounds, `channel` the transfer method, `arrived`, `reference` when arrived, `senderPhone`; a deposit or the whole amount by transfer on a cash-on-delivery order before shipping, 2026-12-02), `refund` (`channel`, `to`, `reference`, `fee`, protected), `compensation` (`amount`, `reference`), and two side steps that never move the status (2026-11-28): `assign_carrier` (`carrier`, `carrierLabel`; only while new, confirmed or processing) and `label_printed` (needs a carrier; not for a cancelled order), each with a history line. `refuse`, `return`, `exchange` answer 422 "يُسجَّل الرفض والمرتجع والاستبدال من نافذة المرتجع." (they go through return cases, 3.x); `send_confirmation` is in 3.y. A refused step: `422 step_refused` with the dashboard's message. Answer `{"data": OrderView, "message": ACTION_DONE[action]}`. Protected steps (`needsPin` in `actions`) need a manager's code from a team member and log who approved.
- `POST /api/v1/admin/orders/bulk/status` (implemented) — `{"orderIds": [...], "action": "confirm|send_confirmation|remind_transfer|process|deliver|cancel", "payload": {"reason": "..."}}`. Each order runs in its own transaction; delivery is always the full amount. Answer `{"succeeded": [{"id","orderNumber"}], "skipped": [{"id","orderNumber","reason"}]}` with the bulk window's reasons ("الطلب «...»، و«...» غير متاح له."). At most 500 orders.
- `POST /api/v1/admin/orders/bulk/ship` (implemented) — `{"orderIds": [...], "carrier": "...", "carrierLabel": "..."}`; only orders being prepared ship.
- `POST /api/v1/admin/orders/{id}/transfer-reference` (implemented 2026-11-26) — `{"reference": "IP-90210", "senderPhone": "01012345678"}`: the transaction number the customer gave, and optionally the number they transferred from (used in matching). The transfer moves to `checking` and matching runs at once.
- `GET /api/v1/admin/orders/{id}/pay-link` (implemented 2026-11-30) → `{"data": {"link": "https://.../pay/<code>"}}`: the payment page of an order that still waits for a transfer, the same link sent on WhatsApp, for the dashboard's «نسخ رابط الدفع». An order with nothing to transfer answers a step error.
- `POST /api/v1/admin/transfers/incoming` (implemented) — A "money received" message from the merchant's phone: `channel`, `amount` (pounds), `reference`, `from`, `receivedAt`. Saved once per wallet and number; matching runs at once. Orders match only with the same number on the order's wallet (2026-12-02), or the number the money came from, and the exact amount still missing; anything else never matches by itself.
- `GET /api/v1/admin/transfers/incoming` (implemented) — The phone's messages, newest first, with `orderId` once used.
- Worker (`koko-worker`, every 15 seconds, one store at a time under an advisory lock): matches waiting transfers (each unused receipt drives the pass, never a reload of every waiting order) and fails transfers whose waiting time passed (each payment method's own `settings.prepay.timeoutMinutes`, kept on the transfer when it started; "لم يصل التحويل خلال N دقيقة"). Also (O4): automatic WhatsApp transfer reminders once per order, the minutes its payment method set, no reply after `replyHours` ("فشل التأكيد: لم يرد العميل خلال N ساعة"), and the optional auto cancel after `autoCancelHours`.
- `POST /api/v1/admin/orders/{id}/resend` (implemented 2026-11-26) — A lost or damaged shipment sent again: new order with the same pieces, what the customer paid as credit, confirmed with stock held when available; both orders get link lines; the lost record keeps `resendOrderId`.

### 3.z Live stream (implemented 2026-11-26, O7)

- `GET /api/v1/events` (Bearer JWT) — Server-Sent Events for the signed-in store. Each line `data: {"event", "timestamp", "data"}` with events `order.created`, `order.updated`, `order.deleted`; `data` = `orderId`, `orderNumber`, `customerName`, `statusView`, `deliveryStatusLabel`, `paymentStatus`, `needsActionReason`, `text` (the newest activity line, for the notification). A `: ping` comment every 25 seconds keeps proxies open; `X-Accel-Buffering: no` for nginx.
- Events are sent with PostgreSQL `NOTIFY koko_events` inside the change's transaction, so only committed changes are streamed, and every API server LISTENs, so a dashboard on any server sees changes made on any other (or by koko-worker: matched transfers, WhatsApp replies, timers).
- The dashboard must read it with `fetch` and a stream reader: `EventSource` cannot send the Authorization header. On reconnect it reloads the visible list (events missed while offline are not replayed).

### 3.y WhatsApp confirmation (implemented 2026-11-26, O4)

- `send_confirmation` is an order step: writes the confirmation message to the outbox (`whatsapp_outbox`) and sets `waiting_reply` with `sentAt`; when WhatsApp is not linked or the customer has no WhatsApp it sets `send_failed`. New orders send it by themselves when the number is linked, `whatsappEnabled` and `autoSend` are on (trusted customers are still confirmed at once).
- Four templates (request, after confirm, after a change request, after cancel) with placeholders `{name}` `{order}` `{items}` `{shipping}` `{total}` `{payment}` `{address}` `{store}`; empty ones use the defaults in `internal/orders/messages.go` (the same as the dashboard's `order-flow/messages.ts`). The request is followed by a WhatsApp poll (تأكيد الطلب، تعديل الطلب، إلغاء الطلب; outbox column `poll`); Koko Done turns the first vote into the reply 1, 2 or 3 and deletes the poll. If the poll cannot be sent, a short line asks for 1, 2 or 3. After a reply the matching answer is queued in the same transaction.
- What waits for the merchant (owner, 2026-11-28): `GET /admin/attention` returns `{orders, returns, abandoned-carts, collections, damaged}` counts, only for the pages the member may see (`internal/attention`). Same rules as the dashboard's "تحتاج تدخّلك" tabs (`src/lib/attention.ts`): orders with a needs-action reason, return cases not closed, carts not ordered, collections held or short, damaged pieces pending.
- Abandoned cart recovery (S4): `GET /admin/carts/recovery` and `POST /admin/carts/recovery` (`carts.view`) read and save `{enabled, first:{delayMinutes,text}, second:{delayMinutes,text}, sendCoupon, couponId}` (first 5 min to 7 days, second longer than first; 422 with field errors `first`, `second`, `text`, `coupon`). koko-worker (`storefront.SweepCarts`, every minute) registers store carts with a phone, no order and 15 minutes idle as abandoned carts, queues the two messages (kind `cart_recovery`) after their delays when WhatsApp is linked, never for carts idle over 3 days, and marks a cart `recovered_whatsapp` or `recovered_self` when it becomes an order.
- Customer replies (Koko Done `message` events): `1`/`١` confirm (call needed when the total reaches `callAbove`), `2`/`٢` change requested, `3`/`٣` cancel (automatic) (any other text is a normal chat message; customers cannot stop the store messages, owner 2026-11-27). Applied to the customer's newest new order that waits for a reply, checked again under the order's lock, so a reply that arrives after the merchant moved the order never confirms twice.
- `koko-worker` hands queued messages to Koko Done within the number's limit (old number: 200 a day; new number: 20 a day rising to 200 over its first week; every number 30 an hour) and reads the stream `koko:whatsapp:events` in consumer group `koko-worker` (link state into `whatsapp_links`, replies, `sent`/`failed` results; a failed confirmation sets `send_failed`).
- `POST /api/v1/admin/whatsapp/link` (QR or `linked`), `GET /api/v1/admin/whatsapp/status`, `DELETE /api/v1/admin/whatsapp/link` — owner only, passed to Koko Done.

### 3.x Return cases and damaged goods (implemented 2026-11-26, O6)

- `GET /api/v1/admin/returns` (paged 2026-11-30, plan phase 4) — Query: `tab` (`all`, `attention`, a case status), `type`, `money`, `fault`, `search` (case or order number, customer, phone), `page`, `limit` (default 30, at most 200); or `orderId` alone for every case of one order (`{"data": [...]}`). Answer `{"data": [...], "total", "page", "pageSize", "tabCounts" (over every case), "summary": {"shipping", "customerShare", "owedToCustomers", "owedByCustomers"} (over the filtered cases)}`; each case carries `attentionReason`. Cases, newest first (`ReturnCase` with `items`, `moneyStatus`, `received`, `exchangeOrderId`, `exchangeOrderNumber`, `carriedToOrder`).
- `POST /api/v1/admin/returns` — The return window's save: `{"case": ReturnCase, "replacements": [{"name","variant","quantity","unitPrice"}], "money": {"shippingCost" (null: the method's return or exchange price), "payer" (`store`, `customer`, `half`, `fixed`; empty: the method's policy), "fixedShare", "paidOverride" (lowers what the customer paid, never above the order's ledger; null: the ledger), "depositChoice" (`deduct`, `keep`, `refund_all`), "surcharge" (only with a piece the customer damaged)}}`. The case's `shippingCost`, `customerShare`, `paidByCustomer`, `surcharge` and `moneyStatus` are computed by the server from these (2026-11-30, `returns/money.go`); the values in `case` are ignored, and `refunded`, `collected`, `carried_forward`, `waived` are reached only through `settle` and the order's refund step. Checks: type allowed for the order's status (dashboard's `caseTypeBlocked` messages), at least one piece, no piece returned twice ("قميص: المتبقي في الطلب 1 فقط."), customer share not above the shipping cost, replacements for an exchange. In one transaction: the case, the customer's returned counter, the trip charged to the carrier account, the case line and the new status on the order (`delivery_refused`, `partial_return`, `full_return`, `exchanged`), the replacement order for an exchange (credit = returned pieces' value, confirmed with stock held when possible) and its link lines, and receiving when the pieces are already here.
- `POST /api/v1/admin/returns/quote` (2026-11-30) — The same body plus `editId` (a case being edited: its paid amount and settled status stay); nothing is saved. Answer `{"data": {"money": {"itemsValue", "suggestedCost", "suggestedShare", "methodName", "shippingCost", "payer", "paidDefault", "paid", "customerShare", "surcharge", "balance", "moneyStatus", "difference", "exchangeDue"}, "errors": {field: message}}}`. Sent without an Idempotency-Key.
- `GET /api/v1/admin/returns/{id}`, `PUT /api/v1/admin/returns/{id}` (edit; identity and links stay), `DELETE /api/v1/admin/returns/{id}`.
- `POST /api/v1/admin/returns/{id}/receive` — Inspection: `items` with final `condition`, `surcharge` (kept only when a piece is `customer_damaged`), `status` (`received` or `closed`). Good pieces back to stock, damaged ones to damaged goods, a refused order stops holding stock, money status follows the new balance unless already settled.
- `POST /api/v1/admin/returns/{id}/settle` — For `collect_pending` cases: `mode` `collect` (`channel`, `reference`; written on the order's ledger as `charge`), `carry_forward` (added to the customer's next order) or `waive`. Refunds are the order step `refund` (protected), which marks the order's `refund_pending` cases `refunded`.
- `GET /api/v1/admin/returns/carried?phone=` — Amounts a customer owes from earlier cases; a new order with `previousDue` links them (`carriedToOrder`).
- `GET /api/v1/admin/damaged` (paged 2026-11-30, plan phase 4) — Query: `tab` (`all`, `attention`, a status), `source`, `search` (number, product, order number), `page`, `limit`. Answer `{"data": [...], "total", "page", "pageSize", "tabCounts" (over every piece), "summary": {"loss", "pieces", "pending", "recovered"} (over the filtered pieces)}`; `GET /api/v1/admin/damaged/{id}` one piece.
- `GET/POST /api/v1/admin/damaged`, `PUT /api/v1/admin/damaged/{id}`, `PUT /api/v1/admin/damaged/{id}/status` (`{"status"}`, message "حالة التالف: ..."), `DELETE /api/v1/admin/damaged/{id}`.

### 3.2 Catalog (Categories & Products)
- `GET/POST /api/v1/admin/categories`, `PUT/DELETE /api/v1/admin/categories/{id}`, `POST /api/v1/admin/categories/bulk-delete`
  - Renaming updates `products.category`; deleting moves products to `بدون تصنيف`.
- `GET/POST /api/v1/admin/products`, `GET/PUT/DELETE /api/v1/admin/products/{id}` — Full `Product` + `variants[]`.

### 3.3 Customers & Discounts
- `GET/POST /api/v1/admin/customers`, `GET/PUT/DELETE /api/v1/admin/customers/{id}` — Validates Egyptian mobile (`010/011/012/015`, 11 digits) and uniqueness. `blocked` and `blockedReason` are saved with the record (2026-11-28); the list is paged (2026-11-29): query `tab` (`all`, `trusted`, `average` (the good tier), `risky`, `critical`, `new`, `blocked`: the tiers of `customer_rating`), `governorate`, `search` (number, name, phones, governorate, address), `phone` (one mobile, main or extra), `page`, `limit` (default 30); answer `{data, total, tabCounts, governorates}`, each customer with read-only `ordersCount`, `totalSpent`, `lastOrderDate` and `rating: {delivered, refused, returned, refused30d, rate (null for a new customer), returnRate, tier}`; orders carry `customerTier`. The store checkout answers a number whose tier is `blocked` with the field error `phone` (unchanged message). New `orderFlow` keys (JSON, defaults in `customer_rating`): `minDeliveredForTrusted` 3, `criticalRefusals30d` 2, `rateWindowOrders` 10, `rateWindowMonths` 12; `autoBlockRefusals` defaults to 3 when not saved; `confirmation.trustedRate` 90 and `confirmation.callAbove` 1000 EGP when not saved. Store shipping prices come only from the store's shipping method: a governorate without a price is not offered and refused at checkout.
- `GET/POST /api/v1/admin/discounts`, `PUT/DELETE /api/v1/admin/discounts/{id}`, `POST /api/v1/admin/discounts/{id}/toggle`

### 3.4 Payments, Incoming Transfers & Shipping Integrations
- `GET /api/v1/admin/integrations?kind=payment|shipping` — All payment and shipping apps.
- `POST /api/v1/admin/integrations/{id}/install`, `POST .../uninstall`, `PUT .../settings` — Updates `enabled` and `settings` (`accounts`, `prepaidDiscount`, `extraFee`, `maxOrderValue`, `billing`, `fees`, `policies`, `rates`, `couriers`, `companyName`, ...). A company's name follows `companyName`. One method per governorate: an enabled shipping method that would ship with a price to a governorate another enabled method serves is refused with `422` and `fields: {"rate:<governorate>": "تشحنها <method>. أوقفها هناك أولًا."}`. Uninstalling resets the settings. Every save is checked on the server (`integrations/validate.go`, 422 with one message per field). Uninstalling a shipping method with orders being prepared or shipped is refused (409); uninstalling is also refused while the company account holds money or a debt (409 `account_open`, owner 2026-12-01: everything must be closed first). Changing the payment mode (here or in `.../billing`) while the account holds money or a debt is refused (409 `account_open`), and so is deleting the company.
- `POST /api/v1/admin/integrations/shipping` `{name}` — Adds a shipping company (`co_<id>`, an SH number, installed, no prices) → `201 {data}`. `DELETE /api/v1/admin/integrations/{id}` — Deletes a company (`private_company` or `co_*`); `409` while it has orders being prepared or shipped. Past orders keep its name.
- `PUT /api/v1/admin/integrations/{id}/billing` — Saves only `settings.billing` (validated, balance and amount owed kept), so the account shows for the chosen mode at once.
- `GET /api/v1/admin/integrations/{id}/account` — The latest 100 movements on the store's account with a shipping company, newest first: `{id, kind: charge | paid | topup | payment | adjust, amount, after, channel, reference, note, by, createdAt}` (settings.manage or money.collections).
- `POST /api/v1/admin/integrations/{id}/account` `{kind: topup | payment | adjust, amount, channel, reference, note}` — A top-up (prepaid, deposit), a payment against what is owed (not above it), or a correction to `amount` with a reason in `note`. `422` when the action does not fit the billing mode. A `PUT .../settings` keeps `billing.balance` and `billing.owed` as the movements left them and checks `billing` (mode `deduct | per_shipment | prepaid | deposit | invoice`, `settlement`, `settleDays`, `payMethod`, `payTiming`, `depositAmount`).
- koko Pay phones (`internal/paydevices`): `POST /api/v1/admin/pay-devices` (the app registers and gets its device key), `GET /api/v1/admin/pay-devices`, `DELETE /api/v1/admin/pay-devices/{id}` (owner). Incoming transfers: 3.1.

### 3.5 Collections
- `GET /api/v1/admin/collections` (paged 2026-11-30, plan phase 4) — Query: `tab` (`all`, `attention`, a status), `holder`, `type` (`company`, `courier`), `search` (remittance or order number, customer), `page`, `limit`. Answer `{"data": [...], "total", "page", "pageSize", "tabCounts" (over every amount), "summary": {"heldCompanies", "heldCouriers", "notCollected", "remittedThisMonth"} (each `{"amount", "count"}`, over every amount, months in Cairo days), "holders": [...]}`; each line carries `attentionReason`.
- `POST /api/v1/admin/collections/remit` — `{"collectionIds": [...], "arrivedAmount", "fees", "reference"}`: marks the lines remitted and writes a `remittance` line on each order's ledger. Refused (422 with the reason) for a line already remitted or short, a line not collected yet, lines of more than one holder, an amount of zero, negative fees, or more than was collected.
- `POST /api/v1/admin/collections/{id}/resolve-short` — `{"mode": "received" | "fees"}` for a short remittance.

(Return cases and damaged goods: 3.x.)

### 3.6 Abandoned carts, settings, WhatsApp, uploads
- `GET /api/v1/admin/carts` (paged, 2026-11-29): query `tab` (`all`, `attention`/`abandoned`, `recovered_self`, `recovered_whatsapp`), `from`/`to` (registered dates, inclusive), `search` (number, name, phone), `page`, `limit` (default 30). Carts still waiting come by score. Answer `{data, total, tabCounts}`. `DELETE /api/v1/admin/carts/{id}`, `POST /api/v1/admin/carts/bulk-delete` (protected). A cart: `{id, number, customerName, phone, items, source, lastActivity, status, orderNumber, value, step: cart | details | shipping | payment, attribution, governorate, score (0-100 follow-up priority), messagesSent, recoveredTotal, couponCode}`.
- `GET|POST /api/v1/admin/carts/recovery` (implemented 2026-11-28): `{enabled, abandonAfterMinutes (5-1440), messages: [{enabled, delayMinutes (5-4320, each after the previous), text (empty = default; must contain {link}), couponId}] (3), quietHours: {enabled, from, to}, skipLowRate, minDeliveryRate, lowStockLine, weeklyLimit (0-20)}`. Field errors: `abandonAfterMinutes`, `messages.N.delayMinutes`, `messages.N.text`, `quietHours`, `minDeliveryRate`, `weeklyLimit`. Settings saved by the first version (`first`, `second`, `sendCoupon`) are read and converted.
- `GET /api/v1/admin/carts/stats?from=&to=` (default the last 30 days): `{abandoned, stillAbandonedValue, recoveredWhatsappValue, recoveredSelfValue, stopAtShipping, recoveredWhatsapp, recoveredSelf, recoveryRate, abandonedValue, recoveredValue, recoveredByMessages, messagesSent, bySteps, byProducts, bySources, byCampaigns, byGovernorates: [{key, carts, recovered, value}]}`.
- Ad tracking (implemented 2026-11-28, `internal/ads`): `GET /admin/ads/events?status=&limit=` → `{data: [{id, platform, event, orderNumber, at, status: pending | sent | failed, ok, attempts, error, sentAt, test}], health: {sent, pending, failed}}` (last 24 hours); `POST /admin/ads/events/retry` (failed events of the last 7 days back to the queue); `POST /admin/ads/test/{platform}` (`422 not_ready` when the platform cannot send); `GET /admin/ads/performance?from=&to=` → `{data: [{platform, campaign, orders, confirmed, delivered, refused, cancelled, revenue, deliveredRevenue, spend, costPerDelivered, returnOnSpend, abandonedCarts}]}`; `GET /admin/ads/spend?month=YYYY-MM`, `PUT /admin/ads/spend {month, platform, campaign, amount}` (0 removes); `GET|POST /admin/ads/links {name, url, platform}`, `DELETE /admin/ads/links/{id}`.
- Themes (implemented 2026-11-28, `internal/themes`): `GET /api/v1/themes/spec` (public) returns the whole theme contract: section ids (`slider_template`, `categories_template`, `featured_template`, `home_products_grid_template`, `list_template`), every global and object identifier with its aliases (store/shop, products, categories, slides/hero_slides, section, theme_data, theme.settings, links; product, variant, variation, category, slide), filters (standard Liquid plus `money`, `imgs`, `where`), tags, the `data-koko-*` actions and the rules. `GET /admin/theme` → `{data: {slug, sections: {id: liquid}, themeData, style, trusted}}`; `PUT /admin/theme` (owner) saves it and `POST /admin/theme/check` only checks it: every template must parse and carry no script (`<script>`, `iframe`, `on...=`, `javascript:`), 200 KB each, CSS 400 KB; field errors `sections.<id>`, `style`, `themeData`. `themeData.slides` and `themeData.sections.<id>` (section settings) feed the templates.
- Public, no login: `GET /api/v1/go/{code}` (short campaign link: counts the click, `302` to its address); `GET /api/v1/feeds/{slug}.xml` (product feed, Google Merchant RSS read by Meta, TikTok, Google and Snapchat; one item per variant).
- `GET /api/v1/admin/settings` (any member), `PUT /api/v1/admin/settings` (owner) — `StoreSettings` (`store`, `style`, `tracking`, `confirmation`, `orderFlow`, `security`). Platform keys in `tracking` (`<platform>.token`, `googleOffline.developerToken|oauthClientSecret|refreshToken`) are never returned: reading gives `""` and `<key>Saved: true`; saving `""` with `<key>Saved: true` keeps the stored key, without the flag removes it. `tracking` also holds `<platform>.testCode`, `serverSide`, `purchaseAt: ordered | confirmed | delivered`, `confirmedOrders`, `onlinePaidOrders`, `deliveredOrders`, `events: {pageView, viewContent, addToCart, initiateCheckout, addPaymentInfo}`.
- WhatsApp link: 3.y. Image uploads: 4.0b. Store keys: 4.0.
- Server sending: koko-worker queues order signals (purchase at the chosen moment, confirmed, delivered, paid online, refund for GA4) for store orders of the last 7 days, once per order and signal (`ad_signals`), and sends `ad_events` to Meta Conversions API, TikTok Events API, Snapchat Conversions API and GA4 Measurement Protocol with hashed phone and names, retrying up to 6 times (2 to 32 minutes); a 4xx refusal fails at once with the platform's answer.

### 3.7 Customer payment page (`internal/paypage`, no login)
- `GET /pay/{code}` — The HTML page for an order waiting for a transfer: order number, amount, wallet numbers with copy buttons, time left. Never the customer's details.
- `GET /api/v1/pay/{code}` — The same data as JSON; `POST /api/v1/pay/{code}/reference` `{"reference", "senderPhone"}` — the transaction number and optionally the number the customer transferred from, matched like 3.1; rate limited.
- Codes are 8 characters (`pay_links`, migrations `0017`, `0019`), sent in the WhatsApp request and transfer reminders.

---

## 4. Storefront API (`/api/v1/storefront/*`)

### 4.0 Store keys and connection (implemented 2026-11-26, storefront plan S1)

Every storefront request carries `X-Store-Key`:
- Public key `pk_live_...`: safe in a browser. A request with an `Origin` header passes only when the origin's host (with or without `www.`) is in the store's allowed addresses, or is the platform's store host (`STORE_HOST`, default `cocoorders.com`, accepted for every store); the answer then carries `Access-Control-Allow-Origin`. Without `Origin` (a server or curl) it passes.
- Secret key `sk_live_...`: a store's own server only; refused with `403 secret_key_in_browser` when an `Origin` header is present.
- Preflight `OPTIONS` (no key) is answered `204` for any origin with the allowed methods and headers (`Content-Type, X-Store-Key, Idempotency-Key`); the real request is checked as above.
- Errors: `401 store_key_missing`, `401 store_key_invalid` (wrong or stopped key, or the store is not active), `403 origin_not_allowed`, `429 rate_limited` with `Retry-After` (600 requests a minute per visitor address, 30,000 per store; a verified key is kept for 30 seconds, so a stopped key or changed addresses take effect within that).
- `GET /api/v1/storefront/ping` → `{"store": {"name", "slug"}, "keyKind": "public" | "secret"}`: lets a store, or the dashboard's test button, check its key.
- `GET /api/v1/stores/by-host/{host}` (2026-11-28): the same answer for a store opened on its own active domain (with or without www). `GET /.well-known/acme-challenge/{token}` (outside `/api/v1`) answers Let's Encrypt. Owner routes: `GET /admin/domain` (`{data: null}` or the domain with `status`, `message`, `withWww`, `checkedAt`, `nextCheckAt`, `certExpiresAt`, `dns: [{type, name, value}]`), `PUT /admin/domain` `{domain, withWww}` (`422 invalid_domain`, `409 domain_taken`, field `domain`), `DELETE /admin/domain`.
- `GET /api/v1/stores/{slug}` (no key, no login; implemented 2026-11-27) → `{"name", "slug", "publicKey"}`: the platform store at `cocoorders.com/store/<slug>` finds the store from its link name and then calls the routes above with that key. The public key is made the first time. `404 store_not_found` for an unknown name or a store that is not active (`tenants.status`); 120 requests a minute per visitor address; readable by any site (`Access-Control-Allow-Origin: *`).

Owner-only admin routes:
- `GET /api/v1/admin/store-connection` → `{publicKey, secretKeys[], origins[]}` (the public key is made on the first call). A key: `{id, kind, name, display, createdAt, lastUsedAt}`.
- `POST /api/v1/admin/store-connection/public-key/rotate` → `{publicKey}`; the old public key stops at once.
- `POST /api/v1/admin/store-connection/secret-keys` `{name}` (60 characters at most) → `201 {key, secret}`; `secret` is the whole key, returned only this once.
- `DELETE /api/v1/admin/store-connection/secret-keys/{id}` → `204`; the key stops at once.
- `PUT /api/v1/admin/store-connection/origins` `{origins: ["https://www.mystore.com/shop", "localhost:3000"]}` (20 at most) → `{origins: ["mystore.com", "localhost:3000"]}`; a wrong entry gives `422` with `fields.origins`.

### 4.0b Image uploads (implemented 2026-11-26, storefront plan S1b)

- `POST /api/v1/admin/uploads/images` (permission `catalog.manage` or `settings.manage`), multipart form with two files: `large` (at most 2000 px a side) and `small` (at most 640 px), each a WebP or JPEG image of 3 MB at most, checked from its content. The dashboard makes them in the browser (1600 px and 480 px, WebP, JPEG on white where the browser cannot make WebP). → `201 {"url": ".../<tenant>/<yyyy>/<mm>/<id>-l.webp", "thumbUrl": ".../<id>-s.webp"}`. Files are stored in Cloudflare R2 with `Cache-Control: public, max-age=31536000, immutable`; the record keeps `url`, and the small size is the same address ending in `-s`.
- Errors: `422 validation_failed` with `fields.image` (not a real image, too big in pixels, missing size), `413 too_large`, `502 storage_failed`, `503 uploads_off` (R2 settings missing on the server).

### 4.1 Storefront routes (implemented 2026-11-26, storefront plan S2, `internal/storefront`)

All behind `X-Store-Key` (4.0). Amounts are in pounds like the admin API. The server prices everything from the catalog, the store's shipping method and payment apps; a store never sends an amount.

- `POST /storefront/events` (implemented 2026-11-28) `{name: PageView | ViewContent | AddToCart | InitiateCheckout | AddPaymentInfo | Purchase, eventId, url, cartId, value, items: [{id, name, price, quantity}], attribution}` → `204`; queued for every platform that sends from the server, with the visitor's address and browser and the cart's customer hashed; the purchase is reported from the order instead (event id `purchase-<order number>`, which the browser pixel uses too). 600 per 10 minutes per visitor. `GET /storefront/carts/restore/{token}` → the cart a recovery link opens (`?cart=<token>` on the store link). Carts also take `step` and `attribution` `{source, medium, campaign, content, term, fbclid, ttclid, gclid, sccid, fbp, fbc, ttp, gaClientId, landingPage, referrer}` (an ad visit replaces an earlier source), and return `customerName`, `customerPhone`, `step`; the order keeps the source (`source`: meta | tiktok | google | snapchat | other).
- `GET /storefront/home` → `{themed, slug, sections: [{id, html}], style, themeData}`: the store's theme sections rendered on the server with its live published products, categories and slides (every store text HTML-escaped, exact stock never shown: `quantity` is 0, 3 or 99). `themed: false` when no theme is saved.
- `GET /api/v1/admin/reports/overview?from=YYYY-MM-DD&to=YYYY-MM-DD` (reports.view; default the last 30 days, Cairo days) — The orders created in the period by result, `deliveryRate` (null when none finished), `sales`, `received`, `averageSale`, `heldByCarriers`, `toCollect`, WhatsApp and automatic confirmations, `todayOrders`, `todayShipped`, `needsAction`, `carriers[]`, `days[]` (every day), `products[]` (top 10).
- `GET /api/v1/admin/reports/money?from=&to=` (reports.view) — The ledger of the period by the time the money moved: `lines[] {kind, channel, count, amount, fees}`, `in`, `refunds`, `fees`, `net`, `remitted`, `carriers[] {name, held, owed, balance}` now, `entries[]` (newest 5000, for the CSV).
- AI tools (owner): `GET/POST /api/v1/admin/ai-tools` `{name}` (the token `koko_ai_...` is returned once), `DELETE /admin/ai-tools/{id}`. `POST /api/v1/mcp` with `Authorization: Bearer koko_ai_...`: MCP (JSON-RPC 2.0) `initialize`, `tools/list`, `tools/call` with `get_theme_contract`, `get_design`, `check_template`, `save_design`, `list_products`, `list_categories`, `get_store_link`.
- Webhooks (owner): `GET/POST /api/v1/admin/webhooks` `{url, events}` (the secret is returned once), `DELETE /admin/webhooks/{id}`, `POST /admin/webhooks/{id}/test`, `GET /admin/webhooks/deliveries` (newest 100). Deliveries: `{id, event, createdAt, data}` with `X-Koko-Signature: t=<unix>,v1=<HMAC-SHA256 hex of "<t>.<body>">`. The public routes are in `services/api/openapi.yaml`.
- `GET /api/v1/admin/notifications` → `{data: [{id, kind: low_stock | out_of_stock | store_order, title, body, link, createdAt, readAt}], unread}` (newest 50); `POST /api/v1/admin/notifications/read` `{ids}` (empty: all). `GET /api/v1/admin/stock/movements?product=<id>` (catalog.view) → the newest 200 `{productName, variantName, change, stockAfter, reason, reference, by, at}`.
- `GET /seo/robots.txt`, `GET /seo/sitemap.xml` (nginx, by `Host` and `X-Original-URI`): a store's robots and sitemap on its own domain or at `/store/<slug>/sitemap.xml`, the platform's robots and sitemap index at `cocoorders.com`. `GET /store-gate`: a store page of a store with an active domain answers `301` to the same page there; others get `X-Accel-Redirect`.
- `GET /storefront/config` → `{store: {name, slug, active, bio, announcement, logo, phone, whatsapp, email, address, social, shippingPolicy, returnPolicy}, style, payments: [{id, name, payOnDelivery, accounts, prepaidDiscount, extraFee, maxOrderValue, prepay}], shipping: {method, freeShippingFrom, codFee, governorates: [{name, price, method, freeShippingFrom, codFee, areas: [{name, price}]}]}, currency, tracking: {pixels: [{platform, id}], purchaseAt, events}}` (ids only, never keys). A transfer method carries `prepay` (`mode` full | deposit | choice, `depositRule` shipping | fixed | percent, `depositValue`, `depositPercent`, `defaultChoice`, `depositMinOrder`, `timeoutMinutes`, `reminderAuto`, `reminderMinutes`): the store shows the method's deposit / full choice from it and the server decides again at checkout (the old top-level `deposit` object was removed 2026-12-02). `shipping.codFee` now comes from the cash-on-delivery payment method. Only installed and enabled apps. Each governorate is priced by the one enabled method that serves it (with its free shipping and COD fee); the top-level `method`, `freeShippingFrom` and `codFee` are set only when one method serves every governorate. A governorate no method prices is not listed. The cart totals and the store order use the same method (the order's suggested carrier).
- `GET /storefront/categories` → `{data: [{id, name, slug, description, image}]}` (published only).
- `GET /storefront/products?category=&q=&sort=newest|price_asc|price_desc&page=&limit=` (limit 24 by default, 100 at most) → `{data, page, limit, total}`; `GET /storefront/products/{id or PR number}`. A product: `{id, number, name, category, description, image, images, hasVariants, variants: [{id, name, price, compareAtPrice, image, availability: in_stock | low_stock | sold_out}], priceFrom, available, storePage}`. Drafts and products of hidden categories are never returned; purchase cost and exact stock never leave the server.
- `POST /storefront/carts` (optional body as PATCH) → `201` cart; `GET /storefront/carts/{id}`; `PATCH /storefront/carts/{id}` `{items: [{productId, variantId, quantity}], governorate, area, payment, plan: cod | wallet | deposit, coupon, customerName, customerPhone}` (missing fields kept; quantity 1 to 99, 50 lines at most; quantity 0 removes). A cart: `{id, items: [{productId, variantId, name, variantName, image, quantity, unitPrice, lineTotal, availability}], governorate, area, payment, plan, coupon, totals: {products, codeDiscount, prepaidDiscount, shipping, freeShipping, codFee, extraFee, total, payNow, payOnDelivery}, problems: {field: message}, orderNumber}`. Problems never block reading: a removed product is dropped with `problems.products`, a wrong code gives `problems.coupon`, a governorate without shipping `problems.governorate`. A cart that became an order answers `409 cart_ordered` to PATCH.
- `POST /storefront/carts/{id}/checkout` `{customerName, customerPhone, customerAltPhone, governorate, area, address, notes, payment, plan}` → `201 {orderNumber, total, payNow, payOnDelivery, payment, accounts, transferBy, next: confirmation | transfer}`. The cart is locked during checkout and the order is made by the same engine as the dashboard (`channel: store`, the store's shipping method, the discount code counted once, WhatsApp confirmation or the transfer timer and payment link). Checking out the same cart again returns the same order. Errors: `422 validation_failed` with fields (`name`, `phone`, `address`, `products`, `governorate`, `coupon`, `payment`, `plan`), `503 store_closed` (Settings > store turned off). 20 checkouts an hour per visitor address.
- `GET /storefront/orders/{number}?phone=` → `{orderNumber, date, status, statusLabel, items, total, payment, phone, trackingNumber, awaitingTransfer, payNow, transferState, transferBy}` (2026-12-02): the order number alone is enough; a `phone`, when given, must be the order's (main or extra) or the answer is `404`. `phone` in the answer is masked (`010****657`) unless the customer searched by it; `transferState` is `awaiting | checking | failed | paid`. `GET /storefront/orders?phone=` → `{data: [TrackedOrder]}`: the 20 newest orders of a phone, for tracking by phone (always full phone, no name or address). `POST /storefront/orders/{number}/transfer-reference` `{phone, reference, senderPhone}` → `{message}`: the transaction number (and optionally the sender number) goes through the same matching as the dashboard; the phone is no longer required. 60 tries per minute per visitor address.

---

## 5. Live stream (`GET /api/v1/events`)

The stream is described in 3.z. Only three events exist today: `order.created`, `order.updated` and
`order.deleted`. The dashboard turns them into notifications itself (`src/lib/api/live.ts`). WhatsApp
link changes and other notification events are not streamed yet; the WhatsApp screen asks
`GET /admin/whatsapp/status` instead.
