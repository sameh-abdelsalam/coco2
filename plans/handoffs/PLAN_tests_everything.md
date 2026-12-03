# Plan: tests on everything, strict (owner, 2026-12-03)

Owner: "a full test of every piece and part, and strict". Runs by itself in CI on every pull request
(public repo: minutes are free); a red result blocks the merge. Never touches the live platform.

## Units (tick when merged)
- [ ] T01 Unit tests, dashboard: every `src/lib/*` helper (money, phone, tatweel, csv, order-flow, payment-status, record-numbers, dates, print). Vitest. (started: 8 tests)
- [ ] T02 Unit tests, store and intro site: their helpers and tatweel copy; Vitest in both.
- [ ] T03 Component tests: shared `ui`, `data-table`, `common/form` (render, errors, FormActions, Collapse), Testing Library + jsdom.
- [ ] T04 E2E harness: workflow job that starts PostgreSQL, Redis, API, worker, dashboard and store builds; Playwright (Chromium); fake email/WhatsApp catchers; seed per test.
- [ ] T05 E2E flows: sign-up with code, login, password change signs out everywhere; catalog (category, product with variants, stock); shipping and payment settings.
- [ ] T06 E2E flows: store order (cart, checkout COD and prepaid, tracking); dashboard lifecycle (confirm, ship, deliver, cancel), amounts from the ledger checked against expected numbers.
- [ ] T07 E2E flows: returns and exchange wizard, customer tier, reports and counters match what happened; bulk actions; print pages open.
- [ ] T08 Strict layer: tenant isolation (store A never sees B, every list and id route), wrong input on every form, double submit, API fuzz on order endpoints, broken network mid-action.
- [ ] T09 Gate: CI required check; flaky test = failure (no retries); coverage report per package with a floor that only goes up.
- [ ] T10 koko Pay: Flutter tests for reading, matching and sending transfers.

## Progress log
- 2026-12-03: worktree D:/koko-wt/tests, branch quality/12-tests. Vitest in dashboard, 8 tests pass.
