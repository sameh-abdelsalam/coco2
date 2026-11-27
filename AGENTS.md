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
- The project is also on GitHub (`sameh-abdelsalam/koko`), but for now all work stays local on
  branch `local/backend` and goes up at the end, when the owner says. Never commit a secret.

## 1b. Working next to Claude Code

Another session (Claude Code) may be working in the same folder. Before any work read
`docs/14_WORK_BOARD.md`, claim your task and files there, never edit files another task claims,
and update the board when you finish. Work locally; do not push to GitHub until the owner says.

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
