# Plan: tests on everything, strict (owner, 2026-12-03)

Owner: "a full test of every piece and part, and strict". Runs by itself in CI on every pull request
(public repo: minutes are free); a red result blocks the merge. Never touches the live platform.

## Units (tick when merged)
- [x] T01 Unit tests, dashboard: every pure `src/lib/*` helper (money, phone, csv, dates, names, payment-status, record-numbers, carrier billing, shipping coverage, prepay, order-flow rules and messages, customer rate). Stores and API callers are left to the E2E units (T05-T07). 47 tests.
- [x] T02 Unit tests, store: money, digits, phone, ad source (attribution). Intro site has no helpers (copy rules only).
- [x] T03 Component tests: shared `ui`, `data-table`, `common/form` (render, errors, FormActions, Collapse), Testing Library + jsdom.
- [x] T04 E2E harness: workflow job that starts PostgreSQL, Redis, API, worker, dashboard and store builds; Playwright (Chromium); fake email/WhatsApp catchers; seed per test.
- [ ] T05 E2E flows: sign-up with code, login, password change signs out everywhere; catalog (category, product with variants, stock); shipping and payment settings.
- [ ] T06 E2E flows: store order (cart, checkout COD and prepaid, tracking); dashboard lifecycle (confirm, ship, deliver, cancel), amounts from the ledger checked against expected numbers.
- [ ] T07 E2E flows: returns and exchange wizard, customer tier, reports and counters match what happened; bulk actions; print pages open.
- [ ] T08 Strict layer: tenant isolation (store A never sees B, every list and id route), wrong input on every form, double submit, API fuzz on order endpoints, broken network mid-action.
- [ ] T09 Gate: CI required check; flaky test = failure (no retries); coverage report per package with a floor that only goes up.
- [ ] T10 koko Pay: Flutter tests for reading, matching and sending transfers.

## Coverage map (owner 2026-12-03: "literally everything")

Every part of the platform, from the code (cmd/api/main.go routes, dashboard pages, store, intro site,
worker, koko Pay). A part is ticked when an end-to-end or package test proves its main path, its
refusals (bad input 4xx, never 500) and, for store data, that another store cannot reach it.

API and dashboard (e2e/tests):
- [x] Sign-up, wrong code, sign in (account.spec.ts)
- [x] Store isolation, sign-in required (isolation.spec.ts: products, orders, customers, returns, actions, reports)
- [x] Orders: lifecycle to delivered, refused steps, cancel, bad input, price from catalog (orders.spec.ts)
- [ ] Returns and refunds, exchange, refusal (returns.spec.ts: return + refund + over-return done; exchange left)
- [ ] Password reset, email change, password change signs out everywhere
- [ ] Team members and permissions (a member without a permission is refused)
- [ ] Catalog: categories, products with variants, stock changes, images upload, import file
- [ ] Customers: list, tiers, block, search
- [ ] Discounts: codes, limits, expiry
- [ ] Shipping: companies, rates per governorate, bulk ship, carrier statement
- [ ] Collections (remittances): held, remitted, short
- [ ] Damaged goods
- [ ] Abandoned carts and recovery
- [ ] Payments: transfers incoming, matching, pay links, prepay rules, koko Pay devices
- [ ] Ads tracking and links; webhooks out; store domain; themes
- [ ] Attention counters, notifications, reports (reports-match.spec.ts: overview, profit, insights match real orders; counters and notifications left)
- [ ] WhatsApp settings and message log (no real sending)
- [ ] Settings: store, order flow, confirmation, personal data
- [ ] Isolation for every module above (not only products)

Store (storefront, needs the store build in e2e.yml):
- [ ] Browse, product page, search, categories
- [ ] Cart, checkout COD and prepaid, order tracking, recovery link
- [ ] Price and stock always from the server

Intro site: [ ] pages open, sign-up link reaches the dashboard sign-up.
Worker: [ ] sweep, carts recovery, tier refresh (package tests exist; e2e checks effects).
koko Pay (Flutter): [ ] reading, matching, sending transfers (T10).
Screens: [x] each dashboard page opens with no console error (smoke over every route).

## Progress log
- 2026-12-04: T03 done: jsdom + @testing-library/react (dev), form.test.tsx (Field, FieldError, FormActions, useSectionSaves), table.test.tsx (useRowSelection, ConfirmDialog). copy-rules skips .test.tsx too. Dashboard 59 tests green, uncommitted.
- 2026-12-04: T01, T02 done in D:/koko-wt/tests (tests/next, at cc469a5): helpers.test.ts, order-flow.test.ts (dashboard), attribution.test.ts (store). tsc and tests green, not committed.
- 2026-12-04 (#45, merged): reports-match, parallel stock and money (money-race), isolation of every order record, input.spec (wrong input on 12 writes, broken report periods, double submit). T08 left: network drop mid-action in the UI, API fuzz beyond these. Money-walk and money-race were already in (#38, #39). 20/20 green.
- 2026-12-03: worktree D:/koko-wt/tests, branch quality/12-tests. Vitest in dashboard, 8 tests pass.
