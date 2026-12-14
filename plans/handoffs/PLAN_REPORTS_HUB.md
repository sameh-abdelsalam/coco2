# Reports hub (owner, 2026-12-14)

Branch `ui/lighter-grey-text`, worktree D:/koko. Owner approved the plan: one Reports tab, sections
like world platforms, every figure with the change from the previous period of the same length,
one plain line per card, tiles then a table.

## Stages
- [x] 0. Accuracy audit of `services/api/internal/reports` (3 fixes + tests).
- [x] 1. Frontend: sections الملخص، المكسب والخسارة، المبيعات، الطلبات، الشحن، المرتجعات، العملاء، التسويق، المخزون; previous-period change on the summary; profit cards move from the home overview to the hub.
- [ ] 2. Review (/code-review, /ponytail-review), docs (docs/07, PROJECT_MAP), push, draft PR, CI green, merge, live-smoke.

Not in scope: abandoned carts report (no report API yet; its own page has its summary).

## Progress log
- 2026-12-14: stage 0 done (uncommitted).
- 2026-12-14: stage 1 done (uncommitted): ReportsPanel hub, ReportSummary, OrdersReport, SalesReport, ChangeTag, previousRange (+test), Stat extra; e2e reports-match sales 950.
