# 00. Working method

This repository is the source of truth for the project. Any developer or AI model must be able
to understand the project from its files, without relying on earlier conversations.

## Where things are

| File | Purpose |
| --- | --- |
| `CLAUDE.md` (repository root) | Binding rules: working method, language, visual system, tables, orders domain |
| `docs/07_CURRENT_STATE.md` | What is built today, known gaps, next steps and planned work (the only task list) |
| `docs/01_ARCHITECTURE.md` to `docs/04_API_CONTRACTS.md` | Target architecture and backend design (planned, not built) |
| `docs/06_TESTING_AND_QUALITY.md` | Quality gates and verification |

## How to work

1. Read `CLAUDE.md` and `docs/07_CURRENT_STATE.md`, then inspect the code you are about to change.
2. Keep changes focused. Reuse the shared components and data files instead of duplicating them.
3. Verify with the TypeScript check and, for larger changes, the production build. Report results exactly; never claim untested work as done.
4. Update `docs/07_CURRENT_STATE.md` after meaningful changes, and `CLAUDE.md` when a new rule is agreed with the user.
5. Ask before anything destructive or hard to undo (the project is not under git).

## Engineering principles (for the backend and beyond)

- Money: integer minor units (piasters) or decimal types, never floating point, in stored and computed amounts. Payments are confirmed only from a trusted server-side source, and payment operations are idempotent.
- Security: validate all input on the server, enforce authorization on the server (never only in the UI), keep secrets out of the code and logs, and isolate each merchant's data.
- Data: explicit relations and constraints, safe and reversible migrations, transactions where consistency matters.
- Quality: test business rules (order states, totals, payments), handle loading, empty and error states in the UI, and do not add dependencies without a reason.
