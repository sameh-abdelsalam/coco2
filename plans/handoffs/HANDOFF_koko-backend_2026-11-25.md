# Handoff: koko Backend Build (Phase 0 Baseline)

> **Status (checked 2026-11-27):** History. The backend was then rebuilt and finished through `PLAN_orders_2026-11-26.md` and is live; read `docs/07_CURRENT_STATE.md` for the current state.

**Date:** 2026-11-25
**Status:** Phase 0 Complete (Contracts & Plan Ready)
**Git / Beads:** Project is not a git repository and has no `bd` tool; git/bd steps skipped.
**Paired Plan:** `plans/handoffs/PLAN_koko-backend_2026-11-25.md`

---

## 1. Context & Constraints

- **Goal:** Build the complete Go backend (`services/api`) for **koko**, matching the frozen React/TypeScript merchant admin dashboard (`apps/admin-dashboard/src/`) 1:1 in rules, statuses, JSON field names, and Arabic copy.
- **Hard Boundaries:**
  - Do NOT modify `apps/admin-dashboard/`.
  - Do NOT modify `services/koko-done/` (running on server at `127.0.0.1:8090`).
  - Stack: Go (`C:\Program Files\Go\bin\go.exe`), PostgreSQL 18, Redis 8.
  - Server changes/deploys require explicit owner approval.
  - Never print server IP, SSH keys, or secrets.

## 2. Verified Environment & Server State

- **Local Go:** `C:\Program Files\Go\bin\go.exe` exists (not on default PowerShell PATH; Git Bash / deploy scripts add `/c/Program Files/Go/bin`).
- **Server (`koko-vps` via `D:/koko/.access/ssh_config`):**
  - PostgreSQL 18 (`koko` DB, role `koko`, extensions `pg_stat_statements`, `pgcrypto`, `citext`).
  - Redis 8 (`noeviction`, AOF, password in `/etc/koko/koko.env`).
  - nginx: `/api/` -> `127.0.0.1:8080`, `/api/v1/events` SSE (no buffering, 1h), `/healthz`.
  - systemd: `koko-api.service` and `koko-worker.service` configured, waiting for `/opt/koko/bin/koko-api` and `/opt/koko/bin/koko-worker`.
  - Postfix + OpenDKIM ready for email verification codes.
  - `koko-done.service` running on `127.0.0.1:8090` with `WA_TOKEN`, publishing to Redis stream `koko:whatsapp:events` (`type`, `tenant`, `phone`, `text`, `msg_id`, `ref`, `reply_to`, `error`, `at`).
  - **Missing before go-live (owner reminder required):** off-server backups with tested restore, and monitoring with alerts.

## 3. Frontend Source-of-Truth Map

| Domain | Source Files in `apps/admin-dashboard/src/` |
| :--- | :--- |
| Types & Enums | `types/index.ts`, `lib/payment-status.ts`, `components/orders/order-statuses.ts`, `lib/order-sources.ts` |
| Order Flow Engine | `lib/order-flow/rules.ts`, `engine.ts`, `ledger.ts`, `derive.ts`, `confirmation.ts`, `transfers.ts`, `stock.ts`, `payment-options.ts` |
| Order History & Samples | `lib/order-history.ts`, `lib/orders-data.ts`, `lib/orders-store.ts` |
| Catalog & Customers | `lib/categories-store.ts`, `lib/products-store.ts`, `lib/products-data.ts`, `lib/customers-store.ts`, `lib/discounts-store.ts` |
| Integrations & Settings | `lib/integrations-store.ts`, `lib/settings-store.ts` |
| Returns, Damaged, Collections | `lib/returns-store.ts`, `lib/return-registration.ts`, `lib/damaged-store.ts`, `lib/collections-store.ts` |
| Carts & Notifications | `lib/abandoned-carts-store.ts`, `lib/notify.ts` |

## 4. Updated Contract Documents (Phase 0)

- `docs/02_REQUIREMENTS.md`: Rewritten from the real frontend modules, `11_ORDER_LIFECYCLE.md`, and `koko-done`.
- `docs/03_DATABASE_SCHEMA.md`: PostgreSQL 18 schema with `tenant_id` + RLS, integer piasters (`BIGINT`), immutable `order_money_ledger`, and Redis 8 key patterns.
- `docs/04_API_CONTRACTS.md`: Full Admin, Storefront, Auth/PIN, and SSE (`/api/v1/events`) contracts matching frontend types and Arabic copy.

## 5. Open Decisions Needed from Owner

1. **First Tenant / Auth Bootstrap:** Should Phase 1 seed a default merchant owner account and sample store from the frontend sample data, or start with an empty onboarding/registration flow?
2. **Off-Server Backups & Monitoring:** Confirm destination (e.g., S3/Backblaze/second VPS) for PostgreSQL backups and alert channel (email/Telegram/uptime probe) before Phase 10 go-live.
