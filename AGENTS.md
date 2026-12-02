# Instructions for every AI model and tool working on koko

This file is for any model or tool other than Claude Code (Codex, Gemini, Cursor, Copilot,
Windsurf, Aider and others). Work exactly as Claude Code does in this project.

## 1. Rules

`CLAUDE.md` in the repository root is the single source of truth for all rules. Read it fully
before any work, then read `docs/07_CURRENT_STATE.md`. Follow both as if written for you.
Never copy rules into this file or into tool-specific files: update `CLAUDE.md` instead.

Most important rules in short (details in `CLAUDE.md`):
- Reply to the owner in simple Egyptian colloquial Arabic, without technical words. Code and identifiers stay as they are.
- No emoji anywhere. UI copy in simple Modern Standard Arabic. Currency `ج.م`.
- No screenshots to verify UI. Run `npx tsc --noEmit -p tsconfig.app.json` inside
  `apps/admin-dashboard` and let the owner check visually.
- Re-read a file right before editing it; other sessions and tools work on the same folder.
- The project is on GitHub (`sameh-abdelsalam/coco2`; the older `sameh-abdelsalam/koko` is
  disconnected). Changes reach `main` only through pull requests; merging deploys. Commit and push
  only when the owner says (or a lane records the owner's standing permission). Never commit a secret.

## 2. Continue, never start over

Several accounts and tools take turns on this project. Before any work:
- Run `node tools/handoff-status.mjs`: the real state from git (every worktree and branch,
  uncommitted and unpushed work, each plan's next unit, open pull requests). Where it disagrees
  with `NOW.md`, it is the truth: fix the lane first.
- Read `D:/koko/NOW.md` (the baton; create it from `docs/NOW_TEMPLATE.md` if missing). Continue the
  "Next" step of a lane, or add your own lane for a new task. Edit only your own lane and update it
  after every finished step.
- Read `PROJECT_MAP.md` for the whole project instead of exploring; read only the files your step
  needs. Work in your own git worktree; never edit files another lane owns.
- Record as you go, never at the end: a task with more than one step has a plan in
  `plans/handoffs/PLAN_*.md` (units with checkboxes, a Findings list, one Progress log line per
  step); tick the unit, log it and update your lane after every step, so a session cut by its limit
  loses at most the step it was on.
- After a meaningful change update `docs/07_CURRENT_STATE.md`. There are no project skills.
