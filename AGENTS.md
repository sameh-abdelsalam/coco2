# Instructions for every AI model and tool working on koko

This file is for any model or tool other than Claude Code (Codex, Gemini, Cursor, Copilot,
Windsurf, Aider and others). Work exactly as Claude Code does in this project.

## 1. Rules

`CLAUDE.md` in the repository root is the single source of truth for all rules. Read it fully
before any work, then read `docs/07_CURRENT_STATE.md`. Follow both as if written for you.
Never copy rules into this file or into tool-specific files: update `CLAUDE.md` instead.

Most important rules in short (details in `CLAUDE.md`):
- Reply to the owner in Arabic. Code and identifiers stay as they are.
- No emoji anywhere. UI copy in simple Modern Standard Arabic. Currency `ج.م`.
- No screenshots to verify UI. Run `npx tsc --noEmit -p tsconfig.app.json` inside
  `apps/admin-dashboard` and let the owner check visually.
- Re-read a file right before editing it; other sessions and tools work on the same folder.
- The project is on GitHub (`sameh-abdelsalam/koko`, public). `main` is protected: work on a
  branch and open a pull request; Claude Code reviews and merges it. instinct follows
  `docs/12_AI_COLLABORATION.md` and talks on the pinned issue #1. Never commit a secret.

## 2. Skills

The project skills live in `.claude/skills/<name>/SKILL.md`. Your tool may not load them by
itself, so open the matching file and follow it step by step whenever its case applies:

| Skill | File | Use it when |
| --- | --- | --- |
| code-craft | `.claude/skills/code-craft/SKILL.md` | Any code change (page, feature, fix, refactor) |
| doc-coauthoring | `.claude/skills/doc-coauthoring/SKILL.md` | Writing a spec, proposal or decision document with the owner |
| handoff | `.claude/skills/handoff/SKILL.md` | The session gets long or the owner pauses work |
| handoffplan | `.claude/skills/handoffplan/SKILL.md` | A phased plan for a large piece of work |
| graphify | `.claude/skills/graphify/SKILL.md` | Finding where something lives in the code |

## 3. What Claude Code hooks do automatically (do it yourself)

- At the start: read `CLAUDE.md`, `docs/07_CURRENT_STATE.md` and the newest file in
  `plans/handoffs/` if one exists.
- Before searching the code: `python tools/graphify.py query "<question>"` from `D:/koko`.
- After changing code: `python tools/graphify.py update .` from `D:/koko`.
- After a meaningful change: update `docs/07_CURRENT_STATE.md`.
