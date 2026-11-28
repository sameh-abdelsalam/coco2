# Plan: shipping management, complete and in production (2026-11-28)

> **Status:** In progress (Claude Code, branch `local/backend`). Owner: finish shipping management
> and put it in production, no questions. Themes are paused (`PLAN_themes_import_2026-11-28.md`).

## What was found (2026-11-28)

- Real on the API: shipping apps (install, settings, rates per governorate and area), carrier
  billing and invoices, collections, the order steps (ship, deliver, refuse, return, lost).
- Not saved: assigning a company or courier to an order (`changeOrder` only, lost on refresh) and
  the "label printed" line; no real printable waybill; no courier daily sheet.
- Sample shown as real: Bosta, Aramex and Mylerz look installable but are not connected; installing
  "مناديب المتجر" adds sample courier names.

## Steps

1. API: `POST /admin/orders/{id}/carrier {carrier, carrierLabel}` (before shipping only, logged in
   the order history, streamed), `POST /admin/orders/labels-printed {ids}` (history line).
2. Dashboard: carrier assignment and label printing through the API (single and bulk).
3. Printable waybill (A6, one per page): store, order number with a scannable code, customer,
   phone, governorate, area, address, items, amount to collect, carrier, notes. Bulk print.
4. Courier daily sheet: orders with a courier, grouped per courier, amounts to collect, signature
   lines; printable from the orders page.
5. Production cleanup: carriers not connected to their systems show as "قريبًا" and cannot be
   installed; installing own couriers starts with no sample names; no sample data in API mode on
   shipping screens.
6. Tests, docs, PR, merge, deploy.

## Progress log (updated after every step; read this first when resuming)

- 2026-11-28: plan written. Next: step 1.
- 2026-11-28: step 1 done: side steps `assign_carrier` and `label_printed` (`orders/engine_carrier.go`, via POST /admin/orders/{id}/actions/{action}), test TestAssignCarrierAndLabel. Next: step 2 dashboard wiring.
