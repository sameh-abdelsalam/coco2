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
- The project is on GitHub (`sameh-abdelsalam/koko`, private). Changes reach `main` only through
  pull requests; commit and push only when the owner says. Never commit a secret.

## 2. Continue, never start over

Several accounts and tools take turns on this project. Before any work:
- Read `D:/koko/NOW.md` (the baton; create it from `docs/NOW_TEMPLATE.md` if missing). Continue the
  "Next" step of a lane, or add your own lane for a new task. Edit only your own lane and update it
  after every finished step.
- Read `PROJECT_MAP.md` for the whole project instead of exploring; read only the files your step
  needs. Work in your own git worktree; never edit files another lane owns.
- After a meaningful change update `docs/07_CURRENT_STATE.md`. There are no project skills.
