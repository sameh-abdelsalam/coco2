# PLAN: profit reports on the home page (owner, 2026-12-04)

Worktree `D:/koko-wt/reports`, branch `reports/profit`. Owner approved: net profit card first, costs
line by line, sale-time cost on new orders (old ones at today's cost, marked), no guessing missing
costs (a warning instead), Recharts for charts, numbers computed on the server.

## Units
- [x] R01 Migration 0057: `order_items.unit_cost_piasters`, `orders.shipping_cost_piasters`, `orders.shipping_billing`; saved in `replaceItems` and on ship (`engine_delivery.go`).
- [x] R02 `internal/reports/profit.go`: `GET /admin/reports/profit` (income, goods, shipping, return trips, fees, damaged, ads, net, warnings, per product); `profit_pg_test.go`.
- [x] R03 Dashboard: `recharts`, `src/lib/api/reports-api.ts` profit call, a profit card on the home page (net green/red, costs one per line, warnings with links).
- [x] R04 Charts and tables: income vs costs, per product margin table.
- [ ] R05 Checks, docs (04 API, 07 state), PR.

## Progress log
- 2026-12-04: R01, R02 done; TestProfit passes on local PostgreSQL.
- 2026-12-04: R03, R04 done: ProfitCard + ProductProfitCard on the home overview, recharts 2.15; tsc, build, vitest, copy rules pass. Next: R05 owner review, PR.
- 2026-12-04: days, campaigns, carriers added (profit_breakdown.go, ProfitBreakdownCards.tsx); TestProfit checks they add up. Next: R05 owner OK, full suite, PR.
- 2026-12-04: insights report (payments, governorates, returns, customers, discounts, stock) server + Reports tab; TestInsights passes. Next: R05 full suite, owner OK, PR.
