# 00. Working method

This repository is the source of truth for the project. Any developer or AI model must be able
to understand the project from its files, without relying on earlier conversations.

## Where things are (one place per fact)

| File | Holds |
| --- | --- |
| `CLAUDE.md` (repository root) | Binding rules: working method, language, visual system, tables, orders domain, numbering |
| `AGENTS.md` | Points every other AI tool to `CLAUDE.md` and the skills |
| `docs/07_CURRENT_STATE.md` | What is live and built now, known gaps, next steps (the only task list) |
| `docs/08_PROJECT_STRUCTURE.md` | Where every file lives, how to add a page, a module or an API package |
| `docs/01_ARCHITECTURE.md` | Architecture decisions and the scale principle |
| `docs/02_REQUIREMENTS.md` | What the platform must do (functional and non-functional) |
| `docs/03_DATABASE_SCHEMA.md` | Tables, keys and Redis use |
| `docs/04_API_CONTRACTS.md` | Every API route, its body, answers and errors |
| `docs/06_TESTING_AND_QUALITY.md` | Checks before "done" and the targets for load tests |
| `docs/09_ADS_CENTER_NEXT_PHASE.md` | What the ads center still needs (Arabic) |
| `docs/10_SERVER_ACCESS.md` | Server access, what runs there, releases, deploy commands |
| `docs/11_ORDER_LIFECYCLE.md` | The order lifecycle agreed with the owner |
| `docs/12_AI_COLLABORATION.md` | How Claude Code and instinct work together through GitHub |
| `docs/14_WORK_BOARD.md` | Which session works on what now, and claimed files |
| `docs/BACKEND_PROGRESS_LOG.md` | History of the backend build, phase by phase (Arabic) |
| `plans/handoffs/` | Phase plans and session handoffs; each starts with its status (history once finished) |
| `docs/12_BACKEND_BUILD_PROMPT.md`, `docs/13_BACKEND_AUTORUN_PROMPT.md` | History: the prompts used to start the backend build (finished) |

## How to work

1. Read `CLAUDE.md`, `docs/07_CURRENT_STATE.md` and `docs/14_WORK_BOARD.md`, then inspect the code
   you are about to change.
2. Keep changes focused. Reuse the shared components and data files instead of duplicating them.
3. Verify with the checks in `07_CURRENT_STATE.md` section 7. Report results exactly; never claim
   untested work as done.
4. Update `docs/07_CURRENT_STATE.md` after meaningful changes, the contracts (`03`, `04`) with any API
   or table change, and `CLAUDE.md` when a new rule is agreed with the owner.
5. Ask before anything destructive or hard to undo, back files up in `backups/` before deleting them,
   and commit, push or deploy only when the owner says.

## Engineering principles

- Money: integer piasters in storage and calculations, never floating point. Payments are confirmed
  only from a trusted server-side source, and payment operations are idempotent.
- Security: validate all input on the server, enforce authorization on the server (never only in the
  UI), keep secrets out of the code and logs, and isolate each merchant's data (row-level security).
- Data: explicit relations and constraints, safe and reversible migrations, transactions where
  consistency matters.
- Quality: test business rules (order states, totals, payments), handle loading, empty and error
  states in the UI, and do not add dependencies without a reason.
