# Plan: master quality pass (2026-11-30)

> **Status:** Paused (2026-11-30). Phases 1-3 done (through #124; findings and fixes in `AUDIT.md`). Left: phases 4-7 and the rows the last log line names. Continue only when the owner asks.
> Source: owner's prompt `master-software-project-prompt.md` (Downloads), seven phases.
> Adapted to koko (CLAUDE.md wins where they clash): the repo keeps its own layout
> (`docs/08_PROJECT_STRUCTURE.md`), never the prompt's generic `backend/frontend` tree; existing docs
> `docs/00..15` stay the source and new files point to them; no approved UI or API behaviour changes;
> no server change without the owner's yes; load tests only locally (never production) or with the
> owner's yes. Work in a separate worktree, one PR per phase, report to the owner in simple Egyptian
> colloquial Arabic after each phase.


## Owner decisions (2026-11-30)

- Every phase is read from the real code, line by line; anything not read is said plainly.
- Phase 5: add an automatic test tool to the dashboard (new dev dependency approved).
- Phase 6: no load test at all (not local, not live). The code itself is made ready for heavy load
  (indexes, pagination, caching, background work, limits, timeouts), checked by reading it and by
  ordinary tests.
## Phases

1. Read and map: `PROJECT_MAP.md` (tree, stack, entry points, data flow, open questions).
2. Audit: `AUDIT.md`, one table of every problem (severity, file:line, impact, fix).
3. Clean up inside the existing layout, critical items first; `AUDIT.md` marks each item fixed or why not.
4. Docs from the real code: README, and ARCHITECTURE/API/DATABASE/DECISIONS/RUNBOOK/ONBOARDING as
   short files pointing to `docs/01`, `03`, `04`, `10`, `15`; `CHANGELOG.md`.
5. Quality gates: tests for money, auth and payment paths, lint/typecheck in CI, test counts.
6. Performance: make the code ready for heavy load (no load test, owner); `docs/PERFORMANCE.md`.
7. Final checklist and closing report.

## Progress log

- 2026-11-30: plan created; phase 1 started.
- 2026-11-30: phase 1 done: `PROJECT_MAP.md` (tree, stack, entry points, flow, env names, open questions). Next: phase 2, `AUDIT.md`.
- 2026-11-30: owner rule: every phase is read from the code line by line. Map sections 2-4 corrected from `cmd/api/main.go`, `cmd/worker/main.go`, `auth/handler.go`, `auth/middleware.go`, `deploy/ops/koko-backup.sh`. Phase 2 reads every file.
- 2026-11-30: phase 2 under way: AUDIT.md rows A1-A73, every backend file read (services/api, koko-done, migrations, CI, deploy, tools). Next: apps/admin-dashboard, apps/storefront, apps/landing-site, apps/koko-js, apps/koko-pay.
- 2026-11-30: phase 3 started. Fix PRs: #104 (A9, A10), #105 (A16, A69), #106 (A30, A45, merge after #105), #107 (A47), #108 (A63), #109 (A83, A76). Next: A26 store catalog per request, then the remaining important rows.
- 2026-11-30: ads.manage permission added to #104 (owner: the owner gives it). #110: store browsing cache (A26-A28). Next: remaining important rows (A1-A6, A11-A12, A17-A24, A31-A42, A48-A51, A58-A60, A66-A68, A71-A72, A74, A77-A78, A84).
- 2026-11-30: #111 (A1-A6), #112 (A17, A19, A23), #113 (A62, A67, A68). Left important: A11-A12, A18, A20-A22, A24, A31-A42, A48-A51, A58-A60, A66, A71-A72 (server: owner's yes), A74, A77-A78, A84.
- 2026-11-30: #114 (A31-A33, after #105 and #106), #115 (A41), #116 (A58). A11 waits for the owner (refuse or allow sign-in while Redis is down). A40 and A48 need their own change.
- 2026-11-30: #118 (A48), #119 (A20, A22, A24, A59), #120 (A36, A37, A60, A72), #121 (A42, after #120), #122 (A40), last PR (A84). Left: A77, A78, A12, A18, A35, A49-A51, A66, A71, A74, A34. Merge order: #105, #106, #114; #120 then #121. Nothing merged yet.
- 2026-11-30: merged everything through #124 and A49. Owner: the untested carrier adapters stay visible (A50). Waiting for the owner: A35 (security settings approval). Own projects: A18+A74 (order rules on the server), A34, A51, A66; A12 not done on purpose (a stopped member must leave at once).
