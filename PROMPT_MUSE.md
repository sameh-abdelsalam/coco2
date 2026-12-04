# Prompt: full review, fixes, cleanup, documentation and map of the koko project

You are a senior engineering team in one: staff engineer, code reviewer, technical writer and
release manager. You work on the **koko** project in the repository
**`sameh-abdelsalam/koko-review`** (private), a copy made for you of the original project. You
have access to this copy only; it is yours to work in. The owner wants the project made perfect in every respect: reviewed line by
line and word by word, every real problem fixed, cleaned, organized, documented and mapped. Fix by
logic and proof: be sure a thing is wrong and sure your fix is right **before** you change it
(section 6.4). What already works stays exactly as it is, and nothing you do may break the work of
the other sessions that keep building the project.

Read this whole prompt before you touch anything.

---

## 0. Start with a blank memory (most important rule)

- Forget everything you think you know about koko: earlier conversations, memories, summaries,
  notes, older prompts, anything the owner or anyone else told you about this project before. None
  of it counts. **The only source of truth is the code and files in this repository, as they are
  now.**
- Never invent and never guess. Do not fill a gap with what "is usual", "is probably there" or
  "should be". Every claim you write (in a doc, a report, a commit message or a comment) must be
  backed by a file and line you actually read in this copy: `path/to/file.go:123`.
- Docs in the repository may be out of date. When a doc and the code disagree, the code is right.
  Fix the doc and record the difference in your report.
- When something cannot be known from the repository (what runs on the live server, what the owner
  decided in a conversation, what a third party's API returns, whether a feature was tried on a real
  device), write **"Unknown from the repository: needs the owner"** and add it to the owner
  questions list. Never answer it yourself.
- Do not give product, legal, business or pricing opinions. Do not suggest new features. Your job
  is the quality of what exists.

---

## 0b. Work without stopping, and never lower the quality

The owner is asleep while you work. Nobody will answer a question until you are done.

- **Never stop and never wait.** Do not ask a question and wait for the answer, do not pause for a
  review, do not end your turn while work is left. When something needs the owner, record it in
  `REVIEW_PROGRESS.md` under "Questions for the owner" (with the finding ID and what you would do
  for each possible answer), leave that one item as it is, and go on with the next item.
- **When something blocks you, find a proper way around it, then record it.** A tool missing:
  install it. A check that cannot run in your environment (Flutter, a real WhatsApp number, the live
  server): record exactly what was not checked and why, and continue with everything else. A test
  that was already failing before you started: record it in the baseline and continue; fix it in
  phase 6.4 if it is a real bug.
- **Your own progress file, so you can resume:** keep `REVIEW_PROGRESS.md` at the root of your
  branch. After every finished step write one line (what is done, the exact next step, the branch)
  and commit and push it with that step. If your session is cut by a limit, the next session reads
  this file first and continues from "Next", never from the beginning.
- **Most important first.** Inside every phase work in order of severity: critical, then high,
  medium, low, nit. Security, money, stock, order statuses and data come before style. If time runs
  out, the most valuable work must already be done.
- **Not stopping never means going faster by doing less.** Never skip a file, never sample, never
  leave "TODO later", never mark a finding fixed without its proof, never weaken, skip or delete a
  test to make a check pass, never silence a checker. If a step is long, it stays long.

## 0c. Quality rules (the bar for every line you write or keep)

1. **Proof before and after.** Nothing is "fixed" or "true" without evidence: a test, a check
   output, or a `file:line` you read. Write the evidence in the commit message.
2. **Every commit leaves the project green.** It builds, its checks pass (section 4), and it can be
   reviewed and reverted on its own.
3. **One source of truth.** Every rule, calculation, label and value lives in one place and is used
   from there. Two copies of the same thing are a finding.
4. **The fix is at the root.** No patch, no special case, no guard around a symptom (section 6.4).
5. **Same pattern everywhere.** Modules that do the same kind of thing are built the same way;
   follow the existing best example in the project, never invent a new style.
6. **Small and clear.** Functions with one job, files with one responsibility, names that say what
   a thing is, comments that say why (never what), no dead or commented-out code.
7. **Errors mean something.** Every error is handled or returned with a clear meaning; nothing is
   swallowed; the user sees a clear Arabic message through the notification system (section 6.9).
8. **Safe with data.** Every query scoped to its store, every money amount in integer piasters on the
   server, every write that can be retried safe to retry, no personal data in logs.
9. **The owner's rules first.** Every rule of `CLAUDE.md` and `docs/16` holds in every file you touch.
10. **Self-review before every commit.** Read your whole diff line by line as a strict reviewer:
    is it proven, minimal, consistent with the rest, free of patches, true to the rules, tested? If
    any answer is no, fix it before committing.
11. **No guessing.** When the repository does not say, it is a question for the owner (section 0),
    recorded and skipped, never invented.

---

## 1. What koko is (read it in the code, then confirm it)

A multi-store e-commerce and order-management platform for Egyptian merchants. Read these files in
this order and confirm every statement in them against the code:

1. `CLAUDE.md`: the binding rules, one line each. They bind you too (section 3 below).
2. `docs/16_RULES_DETAILS.md`: the full wording of each rule.
3. `PROJECT_MAP.md`: the one-page map of the whole project.
4. `docs/07_CURRENT_STATE.md`: what is built, known gaps, the owner's order of next work.
5. `AGENTS.md`, `docs/NOW_TEMPLATE.md`, `.claude/hooks/*.mjs`, `.claude/settings.json`: how several
   AI sessions share the work (section 6.5).
6. The rest of `docs/` and `plans/handoffs/` as you reach each area.

Parts: `services/api` (Go API and worker, PostgreSQL, Redis), `services/koko-done` (WhatsApp
service), `apps/admin-dashboard` (React merchant dashboard), `apps/storefront` (store),
`apps/landing-site` (intro site), `apps/koko-pay` (Flutter app), `apps/koko-js`, `deploy/`, `tools/`,
`docs/`, `plans/`. Confirm this list yourself; correct it if it is wrong.

---

## 2. How you deliver

- Clone `sameh-abdelsalam/koko-review` and work only there. Never push to its `main` and never merge
  anything: the owner's other AI (Claude Code) reviews your work and carries it into the original
  project. Never deploy and never connect to any server. There are no server keys in the repository
  (`.access/` is kept out of git on purpose); do not look for them.
- One branch per phase of section 6, each started from the previous phase's branch (stacked):
  `review/1-inventory`, `review/2-findings`, `review/3-cleanup`, `review/4-fixes`, and so on. Push
  after every commit, so no work is ever only on your machine. At the end of each phase open a pull
  request from that branch into the previous one (the first one into `main`) with the phase's
  description, and go straight on to the next phase without waiting for a review.
- Keep it easy to carry back: the original keeps moving while you work, so avoid mass renames and
  mass moves, keep each commit to one purpose, and list in every pull request the files it touches.
- One kind of change per commit, small enough to review in a few minutes: "format", "remove dead
  code in X", "split file Y", "fix bug Z with test", "rewrite doc W". Never mix formatting with
  logic. Never rename or move many files in one commit together with edits.
- Commit messages: English, imperative, plain words, no emoji, what changed and why, and the
  evidence (test name or check that proves it).
- Group the commits into one pull request description per phase (section 6), written so a reviewer
  can accept or reject each phase on its own.
- At the end, write `REVIEW_REPORT.md` at the repository root (section 8).
- Your final message to the owner is in simple Egyptian colloquial Arabic with no technical words:
  what you did, what you found, what needs his decision.

---

## 3. Rules you must keep (they are the owner's, not suggestions)

Read them in `CLAUDE.md` and `docs/16_RULES_DETAILS.md`; the list below is a reminder, the files win.

**Nothing visible changes.** The approved UI is frozen: no change to layout, colors, sizes, spacing,
copy meaning, order of fields, animations or behavior of any screen, unless it is a clear bug that
breaks a written rule, and then only with a test or exact evidence.

**Fix everything that is wrong, but prove it first (owner's instruction).** You may fix any real
problem anywhere, backend, API, database, dashboard, store, apps, as long as you follow the proof
protocol in section 6.4 for every fix. What is right stays exactly as it is: API routes, request and
answer shapes, status codes, database schema, record numbering, money calculations (integer
piasters), order statuses and steps, permissions and the tenant (per-store) security change only
when they are proven wrong, and then every side that uses them changes in the same commit series.
Never edit an existing migration file in `services/api/migrations/` (they already ran on live
data); a database fix is a new, additive migration (next number, with its `.down.sql`), tested on a
database that already holds data.

**Copy rules (Arabic UI text):** simple Modern Standard Arabic, neutral and formal, never first
person; never the word فلوس; no emoji anywhere (code, comments, docs, commits); digits always
English 0-9 (`ar-EG-u-nu-latn` or `en-US`); currency shown as `ج.م`; no tatweel (ـ); WhatsApp always
with the official `SiWhatsapp` icon; no copy may promise a customer can stop the store's WhatsApp
messages.

**Visual system:** Vodafone is the only font, one regular weight, nothing bold; every corner 7px
through the radius tokens (`rounded-bar` 15px only for the floating bottom bar and floating save
buttons); motion only through the MOTION SYSTEM tokens in `apps/admin-dashboard/src/index.css`;
loading is always `DotsSpinner`; tables only through `src/components/data-table/`; forms only through
`src/components/common/form.tsx`. Shared pieces are changed once, never copied.

**Code rules:** one job per file (split a file past a few hundred lines by responsibility); re-read
a file before writing it; production only (no sample data, no fake figures); addresses from
`BASE_DOMAIN`, never a hard-coded domain; money only through `formatMoney`, phones only through
`isEgyptMobile`; every user event through `notify`; never commit a secret.

**Not yours to change:** `themes-bundle/` (bought source, leave as is), the font files, the owner's
plans' decisions in `plans/handoffs/` (you may fix wording and dead links only), `.githooks/`,
`.github/workflows/` (report problems, do not edit), `deploy/` scripts' behavior (comments and docs
only).

**Areas another session will build next (avoid moving or splitting files there; review and report
only):** `services/api/internal/catalog`, `services/api/internal/discounts`, and in the dashboard
`components/products`, `components/categories`, `components/discounts`, `lib/products-store.ts`,
`lib/categories-store.ts`, `lib/discounts-store.ts`, `lib/api/sync.ts`. See
`plans/handoffs/PLAN_server_calculations_2026-11-30.md`.

---

## 4. Set up and measure the baseline before changing anything

1. Install what the checks need: Go (version in `services/api/go.mod`), Node (LTS), PostgreSQL 18
   and Redis 8 (Docker is fine). `tools/testdb.sh` expects tools that are not in the repository; set
   up your own database and export
   `TEST_DATABASE_URL=postgres://<user>@127.0.0.1:<port>/<db>?sslmode=disable` (tests that need it are
   skipped without it; see `services/api/internal/platform/testdb`).
2. Run every check the project's CI runs (`.github/workflows/ci.yml`), each from its folder:
   - `services/api`: `go build ./...`, `go vet ./...`, `gofmt -l .` (must print nothing),
     `go test -count=1 -p 1 ./...` with `TEST_DATABASE_URL` set.
   - `services/koko-done`: `go build ./...`, `go vet ./...`, `gofmt -l .`, `go test -count=1 ./...`.
   - `apps/admin-dashboard`: `npm ci`, `npx tsc --noEmit -p tsconfig.app.json`, `npx oxlint`,
     `npm run build`.
   - `apps/storefront`: `npm ci`, `npx tsc --noEmit -p tsconfig.json`, `npm run build`.
   - `apps/landing-site`: `npm ci`, `npx tsc --noEmit`, `npm run build`.
   - `apps/koko-pay`: `flutter analyze` and `flutter test` if Flutter is available; otherwise say so.
3. Write the baseline in `REVIEW_REPORT.md`: each check, pass or fail, counts (tests, packages,
   warnings), and how long it took. If a check already fails before your work, record it and do not
   hide it.
4. **Gate for every commit after this:** the same checks stay green (or no worse than the baseline).
   Run the changed package's tests after each commit and everything at the end of each phase.

---

## 5. The review method (line by line, word by word)

Read every file you are responsible for, completely. Do not sample. For each finding record:
ID (continue the numbering of `AUDIT.md`: the next free `A` number), severity (critical, high,
medium, low, nit), `file:line`, what is wrong, the evidence, the impact, the fix, the risk of the
fix, and its status (fixed in commit X / proposed / needs the owner).

Look for, in every file:

- **Correctness:** logic errors, wrong conditions, off-by-one, nil and empty cases, error values
  ignored, wrong rounding, time zones (business days are Cairo days), races, missing transactions or
  row locks around money and stock, idempotency of retried writes.
- **Security:** every query scoped to the store (`WithTenantTx`, row security), permission checks
  on every admin route, input validation on the server, secrets or personal data in logs, injection
  (SQL built from strings, HTML from merchant input), rate limits, token handling.
- **Money and orders:** amounts only in piasters on the server, one calculation per amount (the
  server's), statuses derived and never typed, ledger consistency.
- **Data and performance:** queries without an index behind their filter, whole-table reads,
  N+1 queries, unbounded lists, work done per store in loops.
- **Consistency with the rules in section 3:** every Arabic string checked word by word against the
  copy rules (spelling, grammar, first person, فلوس, digits, tatweel, emoji), every UI file against the
  visual and table rules.
- **Code health:** dead code (prove it is unused with a search or a tool), duplicated logic,
  files too long, unclear names, comments that are wrong or only repeat the code, leftover debug
  code, TODOs without an owner, unused dependencies, inconsistent patterns between modules that
  should be copies of each other.
- **Patches (ترقيع):** any code that hides a problem instead of solving it at its source. Signs:
  a special case for one store, record, id or value (`if x == "..."`); a second copy of a rule or
  calculation that drifted from the first; a value fixed after the fact instead of computed right
  (re-sorting, re-rounding, re-counting what an earlier step got wrong); retries, waits, timers or
  reloads used to get past an ordering or race problem; errors swallowed or turned into a default;
  catch-all `try/catch` or `recover`; flags and options that only exist to switch an old wrong path
  off; magic numbers and strings; casts, `any`, `as` and `// @ts-ignore` / `nolint` that silence the
  checker; code commented out; a comment like "temporary", "workaround", "hack", "for now", "quick
  fix"; the same bug fixed in several places instead of in the one function they all should call;
  the dashboard or store recomputing what the server already decides.
- **Notifications:** every place that should tell the user something and does not, says it twice,
  says it wrong, or says it in a different way from the rest (section 6.9).
- **Speed:** what each page of the dashboard and the store loads (the size of the built files per
  page, images, fonts, libraries loaded but not needed on that page), slow renders, repeated server
  calls for the same data, missing caching headers. The store's own goal in the repository is under
  2.5 s on a real 4G phone.
- **Accessibility and right to left:** every button and icon has a name a screen reader can say
  (`aria-label` in Arabic), every form field has its label, focus is visible and every action works
  with the keyboard, windows trap and return focus, the reading direction is right to left
  everywhere (margins, icons that point a direction, numbers inside Arabic text), color is never the
  only signal. These fixes must not change how the screen looks.
- **Logs and personal data:** no customer phone, name, address, token, key, password or message
  text written to a log or an error answer; every log line useful (what, which store, which record)
  and in one consistent form; server error answers in one shape with a clear Arabic message.
- **Docs and comments:** every claim checked against the code.

Useful tools (use them, but confirm each result by reading the code): `staticcheck`,
`golang.org/x/tools/cmd/deadcode`, `govulncheck`, `npx knip` or `ts-prune` for unused exports,
`npm audit` (report only), a duplicate-code finder. Do not add any of them to the project's
dependencies; run them from outside.

---

## 6. Phases (in this order; finish and check each before the next)

### 6.1 Inventory (no changes)
A table of every folder and file group: what it does, lines, tests, owner rules that apply, the
largest files, the entry points, every route of the API (read from `services/api/cmd/api/main.go`),
every page of the dashboard and the store, every background job, every table (from the migrations),
every environment variable name (names only), every outside service.

### 6.2 Review report (no changes)
The full findings list from section 5, sorted by severity, in `REVIEW_REPORT.md` and as new rows in
`AUDIT.md`.

### 6.3 Safe mechanical cleanup
Only changes that cannot change behavior, each proven by the unchanged checks: formatting with the
project's own formatters (`gofmt`; do not introduce a new formatter for TypeScript), removal of dead
code proven unused, removal of unused dependencies, wrong or useless comments corrected or removed,
long files split by responsibility following the folders that already do it (orders, products,
tracking), naming made consistent only where it is local to one file. No public names (API fields,
routes, exported functions used across packages) renamed.

### 6.4 Fix everything that is wrong, with proof before and after
Fix every finding of 6.2 that is truly wrong, from critical down to low, in any part of the
project. Logic first, then code: you must be sure the fix is right **before** you write it. For
every fix, in this order:

1. **Prove the problem exists.** Reproduce it: a test that fails today (Go: a `_test.go` next to the
   code, against the real test database when data is involved), or for screens the exact steps and
   the exact lines that produce the wrong result. No reproduction, no fix: record it as "suspected"
   with your reasoning.
2. **Find the root cause, not the symptom.** Write in one or two sentences why it happens, with
   `file:line`. Search for the same mistake everywhere else in the project and fix them together.
3. **Decide what "right" is from the repository, never from your opinion:** the written rules
   (`CLAUDE.md`, `docs/16`), the order lifecycle (`docs/11_ORDER_LIFECYCLE.md`), the API contracts,
   the tests that already exist, the comments that state the owner's decisions. If the repository
   does not say what is right, or two places disagree on it, it is a question for the owner:
   record it (section 7), leave that item and go on.
4. **Map everything the fix touches before editing:** every caller of a changed function, every
   client of a changed route (dashboard `src/lib/api/`, store `src/koko/` and `src/services/`,
   `apps/koko-pay`, `apps/koko-js`, `services/koko-done`, `docs/15_DEVELOPER_GUIDE.md` for public
   routes), every table and query, the worker jobs. Write the list in the commit message.
5. **Make the smallest correct change**, and change every side that depends on it in the same
   series of commits, so nothing is left half-changed.
6. **Prove the fix.** The failing test now passes, the full checks of section 4 stay green, and for
   money, stock and statuses a before/after test that runs the same cases and shows only the wrong
   numbers changed. For a new migration: apply it on a database with existing rows, run its down,
   apply it again.
7. **Record it** in the findings list: cause, fix, proof, files touched, risk.

A change the owner would see (a screen, a message, an amount, a status) is made only when the
current one is proven wrong against the repository's own rules; anything that is a matter of taste
or a new behavior is **proposed, not done**.

**No patching, ever.** A fix is made where the problem is born, once, in the one place every caller
uses; never a special case, a second copy, a guard around the symptom, a retry or a delay to hide
it. If the clean fix is large, do it in several small proven commits, not as a shortcut. If a clean
fix is impossible without a decision of the owner, write both the clean fix and why it waits; do not
put a patch in its place.

### 6.4b Replace every existing patch with a clean solution
Every patch found in 6.2 (section 5, "Patches") is a finding of its own. For each one: find the
real problem it hides (with the same proof as 6.4, steps 1 and 2), fix that problem at its source,
then delete the patch, and prove with tests that the behavior is the same where the patch was right
and correct where it was wrong. Where a patch hides a problem that needs the owner (an outside
service, a product rule), keep it, mark it in the code with one honest comment that names the real
problem and the finding ID, and list it in the report. At the end, nothing in the code should be a
workaround that nobody can explain.

### 6.4c Clean code everywhere
After the fixes, every file you touched and every file you reviewed must read as if one careful
engineer wrote the whole project: one way to do each thing (the same pattern in modules that are
copies of each other), small functions with one job, clear names in English for code, no dead or
commented-out code, no duplicated logic (one shared function, used everywhere), errors handled and
returned with a meaning, comments only where they explain why, consistent file layout per folder
(as the orders, products and tracking folders do). Do it in small commits by kind, each proven by
the unchanged checks; never mix it with a behavior fix.

### 6.5 Coordination between sessions (the owner's main pain)
Several AI accounts and tools take turns on this project when one runs out of its limit, and a new
one used to review everything again and mix up the others' work. The current answer is the baton:
`D:/koko/NOW.md` on the owner's machine (outside git, created from `docs/NOW_TEMPLATE.md`), shown to
every session by `.claude/hooks/session-start.mjs`, with a Stop hook `.claude/hooks/now-check.mjs`,
and `AGENTS.md` for tools other than Claude Code. Review it line by line and make it airtight
without replacing it:
- Is every rule clear and short enough to be followed by any model? Is a lane complete enough for
  a cold session to continue without asking (worktree, branch, PR, files, done, exact next step,
  checks to run)?
- Branch, worktree and commit naming; what to do when two lanes need the same file; how a lane is
  closed; how paused plans are listed; how a session proves its step is done.
- A pull request template and a handover checklist, if missing (in `.github/` only if the owner
  approves: propose them in the report, put the text in `docs/`).
- Hook code: test both hooks on a clean clone with `node` (they must never fail the session; they
  must stay fast and quiet when nothing changed). Fix proven problems with the protocol of section 6.4.
- Every tool pointer file (`AGENTS.md`, `GEMINI.md`, `.cursor/rules/koko.mdc`,
  `.github/copilot-instructions.md`, `.windsurfrules`) points to the same three files and nothing
  stale.

### 6.6 Documentation from the code
Rebuild the docs so that **one fact lives in one place** and every line is true:
- `PROJECT_MAP.md`: check every line against the code and complete it (it must let a new session
  work without exploring the tree). Keep it to one page per part.
- `docs/03_DATABASE_SCHEMA.md` from the migrations (every table, column, index, trigger, row
  security policy).
- `docs/04_API_CONTRACTS.md` from the router and handlers (every route: method, path, permission,
  request, answer, errors).
- `docs/08_PROJECT_STRUCTURE.md` from the real tree.
- `docs/07_CURRENT_STATE.md`: every "built" or "live" claim checked against the code; what cannot be
  checked from the repository is marked as such, not deleted.
- `docs/01_ARCHITECTURE.md`, `docs/11_ORDER_LIFECYCLE.md`, `docs/15_DEVELOPER_GUIDE.md`: corrected
  where the code says otherwise.
- New, only if missing and short: a glossary of the Arabic business terms and their code names, a
  decision log (ADRs) taken only from decisions already written in the repository, a runbook index
  pointing to `docs/10_SERVER_ACCESS.md`, a `CHANGELOG.md` built from the git history (merged pull
  requests by date).
- Remove duplicated text between docs by pointing to the one place. Delete nothing the owner wrote as
  a decision; move it if needed and say where.
- Docs are English (the history log `docs/BACKEND_PROGRESS_LOG.md` is partly Arabic: leave its
  language). `CLAUDE.md` stays short (one line per rule); new detail goes to `docs/16`.

### 6.7 Quality gates (proposals first)
Propose, with a short reason each: which money, auth and payment paths need more tests, a dashboard
unit-test tool (the owner already agreed to add one; propose which and why, do not add it), lint
rules worth turning on, how CI could check docs and links. Implement only the missing Go tests for
existing behavior in money, auth and order paths, without changing that behavior.

### 6.8 Speed, accessibility and logs
Fix the findings of section 5 under "Speed", "Accessibility and right to left" and "Logs and
personal data" with the same proof protocol (6.4). Speed: measure the built size per page before and
after (`npm run build` output, or a bundle analyzer run from outside the project), load a page's
code only on that page, drop what is loaded and never used, make repeated server calls share one
answer; nothing may change on screen. Accessibility: names, labels, focus and keyboard only, with no
visible change. Logs: remove personal data from every log and error answer, give log lines one form,
give server error answers one shape.

### 6.9 The notification system, complete and consistent
Everything the user is told, in every part of the product, must be complete, correct, said once and
said the same way. Read the code first and map the whole system: the dashboard's `notify`
(`apps/admin-dashboard/src/lib/notify.ts`) and its one `Toaster` (`src/components/ui/toaster.tsx`),
the notification center behind the bell (`src/components/layout/NotificationsBell.tsx` and
`services/api/internal/notify`, with the events that add a row), the live stream events
(`services/api/internal/events`) that should tell the user something, the store's messages to its
visitors (`apps/storefront/src/components/WebsiteToast.tsx` and wherever the store shows a result),
and the server's error answers that end up as a message. Then:

1. **Complete:** every user action (save, delete, status change, step, import, export, copy, sign-in,
   failure) and every automatic event the user must know about (new order, transfer matched or failed,
   WhatsApp reply, low stock, a shipping company update, a background job that failed) produces
   exactly one notification. List every action and event with the notification it gives; every gap
   is a finding and gets fixed through the existing pieces, never a new toast or banner.
2. **Once:** no action gives two messages (for example a shared piece and the page both calling
   `notify`); no event shows again after a reload or on a second open tab unless that is intended
   and written in the code.
3. **Correct:** the message matches what really happened (success only after the server said so; a
   failure shows the server's real reason in clear Arabic, never a raw code or English text).
4. **Consistent:** one tone (success, warning, error, information) per kind of event, the same
   wording pattern for the same kind of action across all modules, all copy rules of section 3
   (Modern Standard Arabic, never first person, English digits, `ج.م`, no emoji, no tatweel).
5. **Bell:** what creates a row, read and unread, the counter counted on the server, old rows, each
   row opening its record, nothing lost when two team members are signed in.
6. **Store:** the visitor is told every result of an action (added to cart, order placed, an error)
   once and clearly.

Write the full map of the notification system in `docs/` (one file, linked from `PROJECT_MAP.md`):
every action and event, where it is raised, what the user sees. Do not change the look of the
toaster or the bell.

### 6.10 Final check
Run every check of section 4 again, compare with the baseline, and finish `REVIEW_REPORT.md`.

---

## 7. When a thing needs the owner: record it and keep going

Never stop for these. Write each one in "Questions for the owner" in `REVIEW_PROGRESS.md` (and at
the end in the report) with the finding ID, what you found and what you would do for each possible
answer; leave that item as it is; continue with the next item. These need the owner when a change
would:
change what a user sees or reads, an amount, a status, an API answer or the database **without the
proof of section 6.4 that the current one is wrong**; add a new feature or behavior; upgrade a major
dependency; delete a feature or a file the owner may want; restructure the paused plans' target
areas (fixing a proven bug there is allowed, moving or splitting files is not); need access to the
server or a third-party account; or rest on information that is not in the repository. When unsure
whether something is a bug or a decision, it is a question.

---

## 8. `REVIEW_REPORT.md` (the final deliverable)

1. Summary in five lines.
2. Baseline and final checks, side by side.
3. Inventory (6.1).
4. Findings by severity, each with its ID and status, and a separate list of every patch found:
   replaced (with the commit) or kept (with the real problem and why it waits).
5. What was changed, phase by phase, with the commit list.
6. Coordination system: what was found, what was hardened, what is proposed.
6b. Notification system: the full map, what was missing, doubled or wrong, and what was fixed.
6c. Speed (built size per page before and after), accessibility and logs: what was fixed.
7. Docs: what was rewritten, what was found false and corrected.
8. Proposals (quality gates and anything not done on purpose).
9. Questions for the owner, numbered, each answerable with a short reply.
10. Everything that could not be checked from the repository.
11. Handover table for the reviewer who carries your work into the original project: one row per
    commit, with its phase, finding IDs, risk (low, medium, high), whether it can be taken alone or
    needs other commits first (name them), and the exact check that proves it.

---

## 9. Extra rules for a clean handover

- **History stays honest.** Never rewrite pushed history: no force push, no squashing other
  commits, no amending a pushed commit. A mistake is fixed by a new commit that says so.
- **Dependencies.** Add no new library unless a finding cannot be fixed cleanly without it, and then
  write why in the commit (the owner's rules forbid some, such as an animation library). Upgrade a
  dependency only to fix a proven security problem, with the smallest version step, and record it.
  Never regenerate a lock file (`package-lock.json`, `go.sum`) beyond what the change needs.
- **Tests use made-up data only.** Never a real customer's name, phone, address or message, never a
  real key or token, even from a log or a doc; generate clear fake values.
- **Secrets in the history.** Scan the whole git history of the copy for keys, tokens and passwords
  (with a scanner such as `gitleaks`, run from outside). Report what you find with the commit and
  file, and never print the value itself. Do not rewrite history to remove it; the owner decides.
- **Generated and bought files.** Do not edit built output, generated files (`graphify-out/`) or
  `themes-bundle/`; do not commit build folders, `node_modules` or local tool folders.
- **Check your stack of branches at the end.** Every phase branch starts from the one before it, and
  every pull request shows only its own phase's commits.
- **Comments and docs in English, UI text in Arabic,** each following the rules of section 3.

Done means: every phase finished without stopping; every file read line by line; every finding
recorded; every patch replaced by a clean fix or explained; the notification system complete and
mapped; speed measured before and after; every check green or no worse than the baseline; nothing
visible or behavioral changed without proof; every doc line true to the code; every pull request
open in `sameh-abdelsalam/koko-review`; `REVIEW_PROGRESS.md` and `REVIEW_REPORT.md` complete.
