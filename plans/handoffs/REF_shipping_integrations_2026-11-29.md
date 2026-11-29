# Prompt: Build merchant shipping-company integrations for KokoOrders (10+ Egyptian couriers)

> Copy everything below into your coding model (Claude Code) as one task. Work phase by phase (Phase 1 architecture first, then one courier at a time in the given order — do not start the next courier until the previous one passes its acceptance rows). Run the existing tests after each phase. All research below was read from the couriers' official docs on 2026-11-29; items marked **[VERIFY]** were NOT verifiable from public docs — confirm them with the courier (account manager / docs portal) before coding that part, and say so in your summary if you could not.
>
> Deliverable per phase: code + tests + a short summary (what was built, what was verified live vs docs-only, and any **[VERIFY]** item still open).

---

## 0. Context

- **Platform:** KokoOrders — multi-tenant Egyptian e-commerce SaaS. Go API + PostgreSQL 18 + Redis 8, React 19 dashboard, `kokoorders.online`. Money is stored in **integer piasters** everywhere. Immutable per-order ledger `order_money_ledger`. Multi-tenant with `tenant_id` + forced RLS. Existing shipping model in `02_REQUIREMENTS.md` §Payment & Shipping Apps: app-store model (`cod`, `vodafone_cash`, `instapay`; `own_couriers`, `private_company`, `bosta`, `aramex`, `mylerz`) with per-governorate and per-area pricing (`price`, `cost`, `returnPrice`, `exchangePrice`, `ships`), free-shipping threshold, COD fee, who-pays policies (`store`, `customer_full`, `customer_half`, `customer_fixed`).
- **Docs to read first:** `01_ARCHITECTURE.md`, `02_REQUIREMENTS.md`, `03_DATABASE_SCHEMA.md` (esp. `collections`, `return_cases`), `04_API_CONTRACTS.md` (esp. order actions `ship`/`deliver`, `label_printed`, `assign_carrier`), `07_CURRENT_STATE.md`, `11_ORDER_LIFECYCLE.md`.
- **Goal:** every merchant can connect **their own** shipping-company account (their own credentials, their own contracted prices) from the dashboard, create shipments, print labels, get live status updates, and reconcile COD money — for at least 10 couriers.
- **Market fact:** Egypt is COD-heavy (55–75% of orders). COD remittance timing is **contract/portal, not API** for almost every courier — never mark an order paid on `delivered` alone.

---

## 1. Phase 1 — Carrier architecture (build once, reuse for every courier)

### 1.1 Carrier adapter interface (Go)

One `Carrier` interface; every courier is an adapter implementing it. The adapter returns a **canonical shipment**:

```go
type CanonicalShipment struct {
    TrackingNumber string
    Status         CanonicalStatus // one of the 12 below
    RawJSON        json.RawMessage // keep the courier's raw response per shipment, for disputes
    CODMinor       int64           // integer piasters, converted at the adapter boundary
    CostMinor      *int64          // nil when the courier does not expose cost
    Events         []ShipmentEvent // timestamped status history
    LabelBytes     []byte
    LabelFormat    string // pdf | html | zpl | url
}
```

Canonical statuses (exactly these 12, no others):
`created | picked_up | in_transit | out_for_delivery | failed_attempt | on_hold | delivered | rto | returned | cancelled | lost_or_damaged | unknown`

Methods: `CreateShipment, GetShipment, Cancel, RequestPickup, GetLabel, Quote, ListReference(governorates/cities/zones), PollStatuses`.

Rules:
- Convert courier decimal/float money → integer piasters **at the adapter boundary** (×100 for EGP; 3-decimal currencies where relevant). Never store courier floats.
- Never retry a refused validation error (`COURIER_REJECTED`). Retry 429/5xx with backoff + per-carrier circuit breaker. Queue creates so a courier outage never blocks checkout.
- Idempotency keys on create where the courier supports them; use `businessReference` (merchant order number) as the dedupe key elsewhere.

### 1.2 Per-merchant credentials (PostgreSQL)

New table (migration):

```sql
merchant_carrier_credentials(
  merchant_id UUID, carrier TEXT, environment TEXT, -- 'test' | 'prod'
  encrypted_blob BYTEA, key_version INT, scopes TEXT,
  status TEXT, -- 'ok' | 'reconnect_required'
  last_health_check_at TIMESTAMPTZ,
  PRIMARY KEY (merchant_id, carrier, environment)
)
```

- Encrypt with AES-256-GCM + per-tenant KMS/DEK. Credentials **never** reach the frontend/React and never appear in logs.
- Store only the credential *type* each courier needs (see §2 per courier).
- Support test vs prod per merchant. Least-privilege scope (e.g. Bosta Read/Write, not Full, unless the merchant opts in for terminate).
- Credential-health check on connect (a cheap read call per courier, e.g. Bosta `GET /users/fullData`, ShipBlu `GET /merchants/`, FedEx token exchange) + `COURIER_RECONNECT_REQUIRED` state when it fails.

### 1.3 Per-governorate / per-area pricing

New table:

```sql
carrier_pricing(
  merchant_id UUID, carrier TEXT, governorate_id TEXT, city_id TEXT, zone_id TEXT,
  package_size TEXT, weight_bracket TEXT,
  delivery_fee_piasters BIGINT, return_fee_piasters BIGINT,
  cod_fee_bps INT, cod_fee_min_piasters BIGINT, cod_fee_max_piasters BIGINT,
  vat_bps INT
)
```

- Seed from each carrier's reference APIs (ShipBlu governorates→cities→zones; Bosta cities/zones/districts; Mylerz cities/zones; Turbo governorate/area names) and refresh nightly.
- **Quote at checkout from KokoOrders' table, then re-quote via the carrier rate API where one exists** (Bosta, ShipBlu, Mylerz, Aramex, SMSA, FedEx, UPS, DHL) and warn on mismatch. Where no quote API exists (J&T, Turbo, QP) use the contracted table only and flag the price as "estimated".
- Merchant markup and free-shipping threshold are stored separately from carrier cost — never mix them.

### 1.4 Status sync — webhooks + polling fallback

- One webhook receiver per carrier: `POST /webhooks/{carrier}`.
- Capture the **raw body before JSON parsing** (required for HMAC verification: iMile `X-Merdi-Signature`, FedEx `fdx-signature`; Bosta/ShipBlu use a dashboard-registered secret / custom header — verify per carrier).
- Verify signature in constant time, dedupe by `(trackingNumber, state, timestamp/event_id)` + idempotency key, answer 2xx fast, enqueue async processing (no DB work inside the webhook handler).
- **Polling fallback is mandatory** (Mylerz is sync-only; Aramex/SMSA have no webhooks; FedEx/UPS/DHL webhooks do not cover Egypt accounts): poll open shipments every 15–30 minutes, back off for terminal states (delivered/returned/cancelled), poll failed-attempt/RTO more frequently.
- Map every courier status to the 12 canonical states; keep `exceptionReason`/`exceptionCode` + `numberOfAttempts` for RTO logic.

### 1.5 Labels

- Store label bytes/URL **at create** (FedEx/DHL labels exist only at create; Aramex label is a report URL that may expire — download immediately).
- Support PDF (ShipBlu 2-per-A4 or 1-per-page; J&T print sizes A5 / 100×100 / 100×150; UPS GIF/PDF/ZPL/EPL/SPL for thermal). Store `label_format` per shipment. Bulk-print multiple tracking numbers in one PDF where the courier supports it (ShipBlu, Mylerz ≤ 20, Bosta AWB batch).

### 1.6 COD reconciliation (the money part — get this right)

New ledger table:

```sql
cod_receivables(
  shipment_id UUID, order_id UUID,
  expected_cod_piasters BIGINT, collected_piasters BIGINT, collected_at TIMESTAMPTZ,
  remitted_piasters BIGINT, remittance_ref TEXT, fees_piasters BIGINT,
  status TEXT -- 'expected' | 'collected' | 'remitted' | 'discrepancy'
)
```

- `expected` = order total at shipment creation; `collected` = delivered webhook/event `cod`; `remitted` = carrier report only.
- Remittance sources: Bosta `/analytics/cash-cycles`, ShipBlu `/cash-collections`, SMSA `getDeliveredShipments`. For couriers with no payout API (Mylerz, J&T, Turbo, QP, Aramex), build a **CSV import** from day one — merchants upload the courier's statement and the system matches by tracking number + amount.
- Match by tracking number + amount; flag 2–5% discrepancies for manual review. **Never mark an order paid on `delivered` alone — only on remittance match.**
- Handle partial/prepaid (Bosta `escrowInfo`), FOD / fees-on-delivery (ShipBlu), refunds (Bosta CRP type 25, Mylerz negative COD).

### 1.7 Failed deliveries / returns

- Count attempts (`numberOfAttempts`). On failed attempt/exception, surface `exceptionReason` to merchant (and customer via WhatsApp), allow reschedule/address-fix where the carrier allows (Bosta update in listed states; Aramex `ScheduleDelivery`/`HoldShipments`; ShipBlu `PATCH`).
- On RTO/returned: auto-create the return leg, charge the return fee from the pricing table, restock **only** on `RETURNED` (not on RTO-started).
- Cancel rules differ per carrier — enforce them in the UI per carrier capability, never offer a generic Cancel button (Bosta terminate needs Full Access scope; Aramex has no shipment cancel; ShipBlu cancel is dashboard-only; SMSA B2C cannot be cancelled via API; J&T cancel only until pickup).

### 1.8 Merchant UX (dashboard, Arabic)

- Settings → Shipping → "Connect a company": list of couriers with logo/name, per-courier credential form (only the fields that courier needs, with Arabic help text and a link to the courier's docs page for getting the key), "Test connection" button (runs the health check), test/prod toggle, and a visible capability list per courier (e.g. "no API cancel — cancel from the courier dashboard").
- Per-merchant shipping setup: enable/disable each connected courier, per-governorate price override, free-shipping threshold, COD fee, who-pays.
- Order page: "Ship with [courier]" → creates the shipment, shows tracking number + label (print button), live status timeline from canonical events, cancel button only when that carrier allows it.
- All merchant-facing text in Egyptian Arabic. No English jargon in labels (no "webhook", "AWB", "CORS" — use "رقم الشحنة", "بوليصة الشحن", "تحديث تلقائي للحالة").

### 1.9 Phase 1 acceptance

- Two stub adapters (one webhook courier, one polling-only courier) pass: create → label → status sync (webhook + polling) → cancel-per-rules → COD ledger row created → remittance CSV import matches.
- `go test ./...` passes. No credential value appears in any log line (add a test that asserts this).

---

## 2. Phase 2 — Build the first 5 couriers, in this order

### 2.1 #1 Bosta — docs: https://docs.bosta.co (public, OpenAPI https://docs.bosta.co/api/api.yaml)
- **Auth:** raw `Authorization: <API_KEY>` (no `Bearer`). Key from dashboard Settings → API Integration → OTP; copy once. Scopes: Read-only / Read-Write (most common) / Full Access (needed for DELETE/terminate).
- **Base:** prod `https://app.bosta.co/api/v2`. Staging `https://stg-app.bosta.co` **[VERIFY — not confirmed in official docs]**.
- **Endpoints:** `POST /deliveries?apiVersion=1` (+ `/deliveries/bulk`), `GET /deliveries/{trackingNumber}`, `POST /deliveries/search`, `PUT /deliveries/{trackingNumber}` (COD/address/receiver/notes only in states 10,11,20,21,22,24,30,41,47), `DELETE /deliveries/{trackingNumber}` (Full Access only), `POST /deliveries/awb` (label), pickups `GET/POST /pickups` (+ available-dates/search/points), pickup-locations CRUD, `GET /cities` (city/zone/district required, error 3009), pricing `GET /pricing/calculator`, `GET /pricing/shipment-estimate`, `GET /analytics/cash-cycles` (the only source of per-delivery fees — deliveries search exposes no fees).
- **Types:** 10 Deliver, 15 Cash Collection, 25 CRP (return pickup), 30 Exchange. COD max **30,000 EGP**. `allowToOpenPackage=true` requires `deliveryImages` (1–10 URLs). Prepaid via `escrowInfo.amountToBeCollected`.
- **Statuses:** numeric `state` codes — get the full table from `api.yaml`/docs reference; **do not hard-code from secondary trackers**. Webhook payload: `{_id, trackingNumber, state, type, cod (only in Delivered state), timeStamp, exceptionReason, exceptionCode, businessReference, numberOfAttempts}`. Webhook signing/retry **[VERIFY — not documented]**; polling fallback mandatory.
- **COD:** remittance claimed next-day/weekly/bi-weekly; reconcile via `/analytics/cash-cycles` + dashboard Wallet.
- **Accept:** create → AWB label → webhook status update → cancel (Full scope) → cash-cycle reconciliation row.

### 2.2 #2 ShipBlu — docs: https://docs.shipblu.com/tutorial, https://docs.shipblu.com/quick-start, Swagger https://api.staging.shipblu.com/docs/?format=openapi
- **Auth:** `Authorization: Api-Key <key>`; key from dashboard Integrations → Generate API Key. Merchant Profile account type must be set or pickups fail.
- **Base:** prod `https://api.shipblu.com/api/v1/`, staging `https://api.staging.shipblu.com/api/v1/` (separate staging key? **[VERIFY]**).
- **Endpoints:** `GET /governorates/` → `GET /governorates/{id}/cities/` → `GET /cities/{id}/zones/` (zoneId required on order address); `POST /delivery-orders/`, `PATCH /delivery-orders/`; `POST /pickups` {trackingNumbers 1–100}; `GET /orders/shipping-label/?tracking_numbers=a,b&type=pdf` (PDF 2-per-A4 or `?one_per_page=True`; HTML single div); `GET /rates` {governorateId, codMinor, packageSizes}; `GET /cash-collections`.
- **No cancel endpoint — cancel in dashboard only.** Enforce in UI.
- **Statuses (full, from tutorial):** CREATED, PICKUP_REQUESTED, RETURN_REQUESTED, PICKUP_RESCHEDULED, RETURN_ATTEMPTED, PICKED_UP, IN_TRANSIT, EN_ROUTE, OUT_FOR_DELIVERY, OUT_FOR_RETURN, DELIVERY_ATTEMPTED, RETURN_TO_ORIGIN, RETURN_REFUSED, RETURN_POSTPONED, DELIVERED, RETURNED, CANCELLED. Map all to canonical.
- **Webhooks:** dashboard Integrations → Webhooks, endpoint URL + custom header (e.g. `{"ShipBluToken":"…"}`), subscribe per status (must add every status wanted, incl. `returned`). Payload/signing/retry **[VERIFY]**.
- **COD:** max **10,000 EGP** per order, COD fee **0.5%**, max 10 kg. FOD (fees on delivery) per governorate on refusal. Payout timing conflicts in secondary sources (same-day vs next-day) — **[VERIFY in contract]**; reconcile via `/cash-collections`.
- **Accept:** create → label (PDF + HTML) → webhook status → rate quote matches table → cash-collection reconciliation.

### 2.3 #3 Mylerz — docs: https://integration.mylerz.net/Help (gated, per-endpoint pages)
- **Auth:** username + password → Bearer token, per-country host; also needs country, warehouse name, Merchant ID (needed to cancel). Credentials from account manager. Old v1.3 PDF staging IP **must NOT be used in prod** — get the per-country production host from Mylerz.
- **Endpoints:** `POST api/Orders/AddOrders` → 14-digit barcode tracking number; `EditPackage`, `UpdatePackageCodValue`; `DELETE` package (refused if already picked up); returns (negative COD refund); pickups {trackingNumbers 1–100}; AWB PDF ≤ 20 tracking numbers; ExpectedCharges rate API (shipping/fulfilment/VAT/transfer); cities/zones, warehouses, pickup-time-windows; tracking by ref/barcode.
- **Webhooks: none found — polling only.** No ticket/COD-payout API. COD settlement timing **[VERIFY with account manager]**.
- **Services:** DTD/DTC/CTD/CTC, SD/ND, payment PP/COD/CC. Amounts in account-country currency/decimals.
- **Accept:** create → AWB → polling status sync → edit COD → cancel before pickup → ExpectedCharges quote.

### 2.4 #4 J&T Express Egypt — NO public Egypt docs (global: https://developer.jet.co.id/documentation; Egypt VIP portal vip.jtjms-eg.com, login-only; hotline 15885)
- **Auth:** FOUR credentials: (1) open-platform API account + private key, (2) branch customer code (e.g. `J0086024297`) + password; each request signed with `digest` (MD5/Base64).
- **Endpoints (community/Beta — verify against the open platform before coding):** `order/addOrder` → `billCode`; `order/getOrders`; `order/printOrder` (printSize 0=A5, 1=100×100, 2=100×150 — **marks order Printed, so it is state-changing**); `order/cancelOrder`; `logisticsTrackInquiry`. **No rate-quote API, no separate pickup booking** (pickup = `sendStartTime..sendEndTime` window on the order), no COD/payout API.
- **COD:** `payType=CC_CASH`; prepaid `PP_PM`/`PP_CASH`. Payout timing **[VERIFY with branch]**.
- **Blocker:** **area mapping** (client district/city/province names ↔ J&T area codes) must be completed before production. Build the mapping table + an admin UI for it.
- **Webhooks:** push URL registered in open platform + 30-min sync. Signing **[VERIFY]**.
- **Accept:** create → print → track → cancel before pickup → area mapping covers Cairo/Giza/Alexandria at minimum.

### 2.5 #5 Aramex — docs: https://www.aramex.com/ht/en/developers-solution-center/aramex.com-platform (public PDFs: Shipping Services API manual, Tracking manual, Location manual)
- **Auth:** SOAP `ClientInfo`: username, password, accountNumber, accountPIN, accountEntity (e.g. CAI/EG — verify), accountCountryCode. From account manager; no self-serve key. Go has no native SOAP — use `net/http` + manual XML (or a small SOAP helper); do not add a heavy dependency without justification.
- **Endpoints (SOAP ShippingAPI V2):** `CreateShipments` (1–50), `PrintLabel` (report 9201, URL or base64 — download immediately), `CreatePickup` / `CancelPickup`, `HoldShipments`, `ScheduleDelivery`, `CalculateRate`, Tracking `ShipmentTracking`, Location `FetchCountries/States/Cities/Offices`.
- **No shipment cancel/edit (hold only), no COD-remittance API, no webhook found — polling only.** COD via `CODS` service + `CashOnDeliveryAmount`; settlement 7–14 business days **[VERIFY — secondary source only]**.
- **Accept:** create → label → tracking poll → rate quote → pickup create/cancel.

---

## 3. Phase 3 — Next 5+ couriers (after the first 5 pass)

Build in this order. Each gets its own adapter + merchant connect form + acceptance rows. Do not start Phase 3 until Phase 2 is done.

### 3.1 #6 Turbo (Egypt-only) — NO public docs (known from Vondera help + probed `platform.turbo.info`)
- Auth: Auth Key + Main Client Code from `business.turbo.info` → Settings → Shipment Integration; key travels **in the JSON body**, not a header.
- Endpoints (probed only, **[VERIFY with Turbo]**): `POST /external-api/add-order|edit-order|delete-order`, `get-government`, `get-area/{id}`. Governorate/area are **Arabic names**, not IDs — store the exact strings.
- **No label file (trackingUrl only), no rate API, no pickup request, no COD-statement API.** Webhook status is conflicting in secondary sources — verify directly.
- Accept: create → tracking URL → status sync (however verified) → COD = `amount_to_be_collected`.

### 3.2 #7 iMile (MENA) — WARNING: two different iMile APIs
- Public docs at https://uat-global.imile.com/developers are **cross-border Express, NOT Egypt domestic**. Egypt/MENA last-mile docs are in the iMile Developer Portal (account-manager access). **Do not build Egypt COD on the Express docs** — confirm with iMile which API serves Egypt first.
- MENA auth (per secondary sources): Customer ID + API key. COD available in Egypt, weekly remittance claim (secondary). Express auth (for reference only): `mk_test_*`/`mk_live_*`, Bearer, Idempotency-Key, HMAC-SHA256 `X-Merdi-Signature` webhooks, 100 req/s, 10k/day.
- Accept: written confirmation from iMile of the correct Egypt API + sandbox credentials, then create → label → track → cancel until picked up.

### 3.3 #8 SMSA Express — portal https://ecom.smsaexpress.com (REST docs behind login) + legacy SOAP SECOM http://track.smsaexpress.com/SECOM/SMSAwebService.asmx
- Auth REST: environment-specific API key (prod key 401s on sandbox). Sandbox: `https://ecomapis-sandbox.azurewebsites.net`, prod `https://ecomapis.smsaexpress.com`.
- Endpoints REST: `POST /api/shipment/b2c/new`, `POST /api/c2b/new`, `POST /api/c2b/cancel/{awb}` (**only C2B can be cancelled via API; B2C cancel via customer service**), track single/ref/bulk, `POST /api/invoice`. Legacy SOAP: `addShip`, `cancelShipment`, `getStatus`, `getShipCharges`, `getDeliveredShipments` (COD reconciliation, max 31 days).
- **Polling only, no webhook found.** COD: `CODAmount` as JSON **number** (not string). Build REST first, SOAP only if a merchant needs it.
- Accept: create B2C → track → `getDeliveredShipments` reconciliation → C2B cancel works, B2C cancel correctly refused in UI.

### 3.4 #9 QP Express — NO public docs (known from Analify + WeSell/Vrobo)
- Auth: company username + password for the QP portal.
- Endpoints (Beta): `POST /integration/order` {fullName, phone, address, **cityId** (not name — name is refused), contents, codMinor…}, `PATCH` by serial (only while Pending), `GET /cities`, `GET /history` (max 92 days). **No cancel, label, rate quote, pickup, or ticket API — those happen in the portal.**
- Accept: create → status via history polling → cityId mapping enforced in UI.

### 3.5 #10 ABS Courier — https://vendors.absegy.com (gated portal, claims REST/JSON)
- **No endpoint list, auth header, sandbox, status list, or COD detail was verifiable without login — do not commit build effort until ABS shares docs.** Build only after direct docs from ABS.

### 3.6 International add-on (prepaid only — NOT domestic COD): FedEx, DHL Express, UPS
- **FedEx** — https://developer.fedex.com, OAuth2 client credentials (`/oauth/token`, ~60 min, cache till 401), sandbox `https://apis-sandbox.fedex.com`, prod `https://apis.fedex.com`, **1,400 tx/10s**, ship/rate/track/pickup, labels only at create, no update. Webhook is US-billing accounts only — **Egypt = polling**.
- **DHL Express MyDHL** — https://developer.dhl.com, HTTP Basic MyDHL username/password (separate from portal key), test `/mydhlapi/test` with separate creds, rates/landed-cost/shipments/pickups, no cancel/update, no COD remittance.
- **UPS** — https://developer.ups.com, OAuth2 client credentials, CIE `https://wwwcie.ups.com` vs prod `https://onlinetools.ups.com`, ship/void/label/rating/track/pickup.
- Build these ONLY as a prepaid international add-on after the 10 Egypt couriers. Never present them as COD couriers.

### 3.7 DO NOT BUILD
- **Fetchr — DEFUNCT** (PitchBook "Out of Business", liquidation 2021-03-30). Any Fetchr listing in aggregators is stale. Do not build, do not list it.
- **Sprint (Egypt)** — Shopify app exists, but **no public merchant API/docs found**. Revisit only if Sprint publishes docs.
- **PDC Logistics** — credentials only (Account_Number/Name/Token via Voila/Helm), no public docs. Aggregator-only for now; revisit after direct docs.

---

## 4. Global acceptance criteria (whole task)

1. A merchant can connect each courier with only that courier's credentials, see a green "connected" state after the health check, and create a shipment from an order in under 2 minutes.
2. Every shipment has: tracking number, canonical status, raw courier JSON, label (or a clear "print from courier portal" note where the courier has no label API), and a COD ledger row.
3. Status changes arrive via webhook where the courier supports it AND via polling fallback everywhere; an order's status updates without the merchant refreshing.
4. A refused/returned shipment triggers the return leg + return fee + restock-only-on-`RETURNED` behaviour.
5. COD money is never marked paid on `delivered` alone — only on remittance match (API report or CSV import).
6. No courier credential ever appears in a log, an API response to the frontend, or an error message.
7. All 10 Egypt couriers have: adapter + connect form + reference-data seeding + status mapping + acceptance rows passing (sandbox or test account where the courier offers one; otherwise docs-verified + a note of what could not be live-tested).

## 5. What NOT to do

- Do not hard-code any merchant's credentials, prices, or COD fees. Do not hard-code list prices from secondary sources — fees are contracted per merchant.
- Do not build Fetchr or Sprint. Do not present FedEx/DHL/UPS as COD couriers.
- Do not invent endpoints, status codes, or webhook signatures for the **[VERIFY]** items — confirm with the courier first, or implement the polling fallback and say so.
- Do not change the order state machine, the money ledger, or the existing `bosta`/`aramex`/`mylerz` references in `02_REQUIREMENTS.md` — extend them.

## 6. Deliverable

Per courier: files changed, docs URL used, live-test evidence (sandbox/test account or "docs-only + reason"), pass/fail against its acceptance rows, and the list of **[VERIFY]** items still open. End with a one-page integration-status table (courier → status → what a merchant needs to connect).
