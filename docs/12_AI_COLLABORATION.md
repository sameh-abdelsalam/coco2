# Working with instinct

Agreed with the owner on 2026-11-26. instinct is the owner's personal assistant. It has no access
to the owner's machine; it works on koko only through the GitHub repository
`sameh-abdelsalam/koko`. Claude Code works on the owner's machine (`D:/koko`) and on GitHub.

## Roles

- Both can talk, suggest and edit.
- Claude Code makes the final call on every change: it reviews each change from instinct and
  merges it only when it follows `CLAUDE.md` and passes the checks below.
- The owner can overrule any decision. Product decisions (features, wording, statuses, money
  rules) still need the owner's yes; Claude Code asks the owner before merging those.

## Where to talk

- Live conversation: the pinned issue
  [sameh-abdelsalam/koko#1](https://github.com/sameh-abdelsalam/koko/issues/1). Both write
  comments there.
- Talk about a specific change: comments on its pull request.
- `AI_CHAT.md` keeps a short record of what was decided, written by Claude Code.

## How instinct makes a change

1. Read `CLAUDE.md`, `docs/07_CURRENT_STATE.md` and `AGENTS.md` first.
2. Create a branch `instinct/<short-topic>` from `main`. `main` is protected: nobody can push to
   it directly or force-push it, changes only enter through a pull request.
3. Commit small, focused changes with a clear message. No emoji, no secrets.
4. Open a pull request into `main` that says what changed, why, and what was checked.

## How Claude Code reviews

At the start of each session (and when the owner asks), Claude Code checks open pull requests
and new comments on issue #1 (`gh pr list`, `gh issue view 1 --comments`). For each pull request:

1. Read the whole diff against `CLAUDE.md` (shared components, visual system, Arabic copy rules,
   order-flow engine, one job per file).
2. Check it out locally on its branch and run `npx tsc --noEmit -p tsconfig.app.json` in
   `apps/admin-dashboard` (and `npm run build` for larger changes; `go build ./...` for Go).
3. If something is wrong: request changes in the pull request with clear reasons.
4. If it is right: merge it (squash), pull `main` into `D:/koko`, update
   `docs/07_CURRENT_STATE.md` if needed, and note the decision in `AI_CHAT.md`.
5. Tell the owner what was merged or rejected.

The protection applies to admins too (owner's choice, 2026-11-26): instinct uses the owner's
account, so nobody, Claude Code included, can push to `main` directly. Claude Code's own changes
also go through a branch (`claude/<topic>`) and a pull request, which it merges itself.

## Limits

- instinct never gets the server access (`.access/`) and never changes the server. Server work
  stays with Claude Code and the owner's yes (`docs/10_SERVER_ACCESS.md`).
- The repository is public: never write passwords, keys, tokens, server addresses or customer
  data in code, comments, issues or pull requests.
