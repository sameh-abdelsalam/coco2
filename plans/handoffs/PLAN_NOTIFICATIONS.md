# Plan: one notification system (owner, 2026-12-26, approved)

Worktree `D:/koko-wt-notices`, branch `feat/notifications` (on top of PR 261).

- [x] 1. One place: no «الإشعارات» tab on any page; the bell opens `/notifications` with tabs (all, orders, money,
  stock, messages, errors and links, subscription); each notice can be marked read alone or all at once; a press opens
  the thing itself. One floating message at a time, never cards behind each other. An error is shown once: under its
  field, or floating when it has no field (sign-in showed both, because the button is disabled while busy and loses
  focus). A new notice enters softly and the bell shakes lightly.
- [x] 2. Missing notices: shipping company link stopped, company remitted less, CoCo Pay phone silent, custom domain
  problem, outside website link failing, abandoned cart recovered.

## Progress log
- 2026-12-26: today's shapes shown to the owner, plan approved; plus: no stacked floating messages.
- 2026-12-26: both stages written with tests and docs (PR 262); /code-review: 10 findings fixed; next: CI, merge, live check, then delete this plan.
