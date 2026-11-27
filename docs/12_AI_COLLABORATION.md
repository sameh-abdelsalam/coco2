# Working with instinct

Agreed with the owner on 2026-11-26. instinct is the owner's personal assistant. It has no access
to the owner's machine; it works on koko only through the GitHub repository
`sameh-abdelsalam/koko`. Claude Code works on the owner's machine (`D:/koko`) and on GitHub.

## Roles

Changed by the owner on 2026-11-26 (in the Claude Code chat): instinct only reads the repository.

- instinct reads the repository (code, docs, pull requests) and writes prompts for the owner:
  specs for the next phase, review notes, the 38-order parity expectations and the Egyptian
  merchant review. It does not comment, open issues or push.
- The owner pastes instinct's prompts into the Claude Code chat. A prompt sent by the owner is the
  owner's instruction; product decisions in it still get a short confirmation if they change the
  product's behavior or look.
- Claude Code builds, pushes and merges: a branch and a pull request per phase, merged once the
  checks pass. Pull request descriptions are written so instinct can review them by reading.
- Issue #1 and `AI_CHAT.md` stay as a record of earlier decisions; new talk goes through the owner.

## How a phase runs

1. The owner sends instinct's spec for the phase in the Claude Code chat.
2. Claude Code builds it on a branch `claude/<phase>-<topic>` and opens a pull request that says
   what changed, how it was tested and which docs were updated.
3. GitHub Actions run the checks (Go with real PostgreSQL and Redis, dashboard typecheck and build).
4. instinct reads the pull request; the owner forwards its notes and Claude Code fixes or answers each point.
5. Claude Code merges (squash), pulls `main` into `D:/koko`, notes the decision in `AI_CHAT.md`,
   and tells the owner.

Changes only enter `main` through a pull request. Since the repository became private (2026-11-27)
GitHub's branch protection is not available on the free plan; instead the `.githooks/pre-push` hook
refuses direct pushes to `main` and the deploy workflow ships only commits from merged pull requests.
instinct no longer has access to the private repository (owner's choice).

Quality bar for every pull request: one job per module, no giant files, no duplicated logic, no
dead code or untracked TODO, and the docs updated in the same pull request
(`04_API_CONTRACTS.md`, `07_CURRENT_STATE.md`, `BACKEND_PROGRESS_LOG.md`, this file when the way
of working changes).

At the start of each session Claude Code checks open pull requests (`gh pr list`) and their checks,
and tells the owner what is waiting.

## Limits

- instinct never gets the server access (`.access/`) and never changes the server. Server work
  stays with Claude Code and the owner's yes (`docs/10_SERVER_ACCESS.md`).
- The repository is private since 2026-11-27, but the rule stays: never write passwords, keys, tokens, server addresses or customer
  data in code, comments, issues or pull requests.
