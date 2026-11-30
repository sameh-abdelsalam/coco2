---
name: code-craft
description: Use for ANY code change in koko (new page or module, feature, bug fix, refactor, cleanup, splitting big files, reviewing structure). Enforces the project's real standards - read the rules first, reuse shared components and stores, one source of truth, small focused files, useful comments only, the visual system and Arabic copy rules, typecheck before done, docs kept current.
---

# Code craft (koko)

The binding rules live in `CLAUDE.md` (repository root) and the current state in `docs/07_CURRENT_STATE.md`. This skill is the working procedure; when it and those files disagree, `CLAUDE.md` wins and this file gets fixed. Reply to the owner in Arabic; code, identifiers and comments in English.

## 1. Before writing anything
1. Read `CLAUDE.md` and the parts of `docs/07_CURRENT_STATE.md` for the area you touch. Do not re-read the whole project.
2. **Find what already exists** with Grep and Glob, then read only those files. Reuse before creating:
   - Tables: `src/components/data-table/` (selection, filters, toolbar, floating bar, confirm dialog, accordion fields, status changer, CSV export).
   - List-page pieces: `src/components/common/ModulePage.tsx` (filters card, status tabs, pagination, accordion cell, row styles, summary tile).
   - Form pieces: `src/components/common/form.tsx` (step card, field, unit input, chips, errors box, save/cancel buttons, not-found card, input classes); `StatusPill`, `CopyField`, `settings/SettingsCard`.
   - Helpers: `src/lib/money.ts`, `images.ts`, `names.ts`; hooks in `src/hooks/` (`use-presence`, `use-copy-to-clipboard`, `use-rows`, `use-active-page`).
   - Where everything lives and how to add a page: `docs/08_PROJECT_STRUCTURE.md`.
   - UI primitives: `src/components/ui/*` (switch, modal overlay, floating calendar, popover...).
   - Data: stores built on `src/lib/collection.ts` (`createCollection`, `useCollection`), one per module in `src/lib/*-store.ts`.
   A second copy of anything is a defect.
3. A new module copies the structure of an existing one (list page, separate create page, edit route reusing the create page). App-store style settings (payments, shipping) reuse `AppStorePage`.

## 1b. Bugs and new features
- **Bug**: find the root cause before changing code. Reproduce it (or read the exact error), trace the data back to where it goes wrong, state one hypothesis, then make one fix at the source. Never stack guesses or patch the symptom; after two failed fixes, stop and re-read the code path from the start.
- **New feature or behavior change**: if the owner's request leaves a real design choice open (layout, flow, where data lives), propose the approach in two or three lines and agree on it before writing code. Small, clear requests need no proposal.

## 2. While writing
- **One job per file or component.** A file well over a few hundred lines is a reason to split by responsibility. Components `PascalCase`, named exports, props typed right above the component.
- **Names explain themselves** (`deliveryStatusLabel`, not `dsl`).
- **One source of truth**: statuses, labels, colors, prices and limits live in one named place (a store or `src/lib/*` file), never copied into pages.
- **No dead code, no commented-out code.** Delete what you replace; confirm something is unused with a grep before deleting it.
- **TypeScript strict, no `any`.**
- **UI**: follow `docs/16_RULES_DETAILS.md` sections 3 to 6 exactly (colors, radius tokens, motion utilities, `ModalOverlay`, floating calendar, `Switch`, table rules). `lucide-react` icons, the official `SiWhatsapp` for WhatsApp, no emoji anywhere.
- **Copy**: simple Modern Standard Arabic, currency `ج.م`, no tatweel (ـ) anywhere, never typed by hand (owner, 2026-11-27).
- **Data**: pages read stores with `useCollection`; they never keep their own copy in `useState`.
- Never put secrets, tokens or keys in code or docs.

## 3. Comments
- Comment the **why** (a business rule, a trap, a decision, a limit), never what the code already says.
- Every exported component, hook and helper gets one short English doc comment: what it is for and any non-obvious rule.
- No decorative banners, no change-log comments, no commented-out code. Delete a comment the moment it stops being true.

## 4. Cleanup and refactor mode
- Do it as its **own change**, never mixed with a feature or a fix. Behavior and look must not change (the approved UI is frozen).
- Find candidates with facts: the longest files, duplicated blocks, page markup that should use a shared piece.
- Small safe steps: typecheck green, change one thing, typecheck again. If it goes red, undo that step instead of patching around it.

## 5. Definition of done (in this order)
1. `npx tsc --noEmit -p tsconfig.app.json` inside `apps/admin-dashboard` passes; for larger changes `npm run build` too. Say plainly if something could not run. Never say "done" or "fixed" without the command output from this turn; re-check that the change answers every point the owner asked for.
2. Verify with text only (typecheck, page text, console). **No screenshots**: the owner checks the look himself.
3. Docs updated in the same change: `docs/07_CURRENT_STATE.md` (and `CLAUDE.md` when a new rule was agreed). A fact that became untrue is edited or deleted.
4. Git history is the only backup: commit before deleting, then delete old code outright (no `backups/` folder, no `.bak` copies).

## 6. When unsure
Ask the owner one short question in Arabic instead of guessing, and write the decision into `CLAUDE.md` or the state doc so the next session does not ask again.
