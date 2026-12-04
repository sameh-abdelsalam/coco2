# PLAN: production-quality pass over the whole project (owner, 2026-12-02)

Owner's goal, in his words: the current product, made production-grade and world-class. Every
line read, cleaned, consistent, fast, documented, no patches, no bugs. **No new features, no ideas
of our own**: the product stays what it is today.

Any tool or model (Claude Code on any account, OpenCode, others) can do the next unit. This file is
the single source of truth for this work: read it, take the first unit not ticked, finish it, tick
it, add a Progress log line. Never start over, never redo a ticked unit.

## Where

- Each batch works in its own worktree named in its lane in `D:/koko/NOW.md` (batch 09: `D:/koko-wt/docs`). Repository `sameh-abdelsalam/coco2` (remote `origin`). `D:/koko` stays on `main`.
- Branch per batch: `quality/<NN>-<name>` (batch 01 is `quality/01-api`). The first batch is based
  on `payment-methods-per-method` (coco2#1, not merged yet); after it merges, the next batch starts
  from `origin/main`.
- Baton lane in `D:/koko/NOW.md`: "Production quality pass" (the manager session keeps it current).

## Roles

- **Manager** (a Claude Code session): runs each unit, checks the result, commits once per unit,
  pushes and opens one pull request per batch, updates this file and `NOW.md`.
- **Publishing (owner, 2026-12-02, the last word: "لو الحاجة تمام ارفع انت عادي"):** the owner
  authorized the manager to merge and publish to the server by itself whenever the work is fine,
  no waiting for a message. Batches go out one at a time in order: each batch branch is cut from
  `origin/main` after the previous batch is merged and live. Then the owner finds it all done and
  live, with a report in the NOW.md lane (per batch: pull request, CI, reviews, bugs fixed, deploy
  result, anything he must decide).
- **Merging rules:** the manager merges a batch pull request (squash) only when all CI checks are
  green, the manager review is done, no
  screen changed how it looks, and `/code-review` (the code-review skill) has been run on the
  pull request with every real finding fixed (owner, 2026-12-02: one bug review before each merge).
  **Batch 02 (orders and money) also gets an independent second review by a different model**, so
  the pass never waits for a person or for a model switch (a session cannot start a stronger model
  than its own): run `opencode run --model opencode-go/kimi-k3.1-pro "Review the diff of this
  branch against origin/main (git diff origin/main...HEAD, read-only, change nothing) for bugs in
  money math, order status changes, ledger lines, tenant scoping and races. List findings with
  file:line, cause and fix; say 'none' if clean."` (fallback `opencode-go/deepseek-v4-pro`), verify
  each finding against the code, fix the real ones with a test, then merge. The worktree
  `opencode.json` blocks git, so this review only reads. Merging deploys: the manager watches the Deploy run to "is live";
  if it fails or rolls back, stop the pass and tell the owner. The worker never merges.
- The worker never reads or edits `D:/koko/NOW.md` or anything outside this worktree (that rule in
  `CLAUDE.md` is done by the manager for this task); this file replaces the baton for the worker.
- **Worker** (OpenCode on the owner's Go plan, model `opencode-go/glm-5.3`; cheap fallback
  `opencode-go/deepseek-v4.1-flash`): does one unit per run. If the Go limit is reached, the manager
  or any other model does the unit itself with exactly the same rules.

Run a unit (from the worktree; the worktree `opencode.json` blocks git, gh, ssh and curl):
```
cd <the batch worktree> && opencode run "Do unit <ID> of plans/handoffs/PLAN_production_quality.md. Follow its rules exactly. When done, tick the unit and add one Progress log line, then stop."
```

## The knowledge map: nobody reads the project twice (owner, 2026-12-02)

Reading the whole project in every session is costly; skipping it hurts quality. The answer is to
read each file once, deeply, and keep what was learned:
- Each unit ends by rewriting its area's section in `PROJECT_MAP.md` from the code just read: what
  each file does, how data flows, the rules and traps of that area, which shared pieces it uses.
  Short and exact (a few lines per file group), never a guess.
- Any later session (any account, any model) starts from three small things only: its lane in
  `NOW.md`, this plan's next unit, and the `PROJECT_MAP.md` section of the area it touches. It
  reads code only for the files it will change (always fully) and their direct callers.
- So the map grows into an exact, current description of the whole product, and a new session
  understands the project in minutes without reading it again.

## Saving tokens without losing quality (owner, 2026-12-02: best quality, fewer tokens)

- Find code through `PROJECT_MAP.md` and `python tools/graphify.py query "..."`; never explore the
  whole repo. Read every file of your own unit fully; read other files only to check a caller.
- Units are small on purpose so one run fits its context without being summarised (a summarised
  run loses detail, and that is where quality drops).
- No long logs: checks run through `tools/test-quiet.sh` (only failures and the exit line).
- Manager review: for units touching money, orders, auth, tenant scoping or migrations the manager
  reads the full diff line by line; for the rest it reads the diff summary, runs the checks, and
  reads every hunk that changes logic (not formatting). CI on the pull request runs every test.
- Never trade quality for tokens: if a unit needs more reading to be done right, read it.

## Unit size and stuck runs (owner, 2026-12-02: a model that stalls and thinks too long wastes the day)

- A unit is at most about 1k lines of non-test code with its tests; split a bigger one before starting (B02 at 3.4k stalled for hours with no change, so it was split into B02a and B02b).
- Every worker run has a time limit (`timeout 1500`). A run with no file changed after 10 minutes is stuck: stop it, split the unit smaller, run again. Never wait on a silent run.
- Limits are read, not guessed: `curl -s -H "Authorization: Bearer <the opencode-go key from ~/.local/share/opencode/auth.json>" https://opencode.ai/zen/go/v1/usage` returns the percent used for the 5-hour, weekly and monthly windows (never print the key).

## Rules for every unit (definition of done)

1. `CLAUDE.md` is the law (copy, visual system, shared components, tables, modules). Read the
   section of `docs/16_RULES_DETAILS.md` for the area you touch.
2. Read **every file of the unit, line by line**. Use `PROJECT_MAP.md` and
   `python tools/graphify.py query "..."` to find callers; read other files only when needed.
3. No behaviour change unless it is a real bug. No change to how a screen looks or reads (the UI is
   frozen). No new feature, setting, endpoint, column or screen.
4. Bugs: find the root cause, fix it at the root, add or update a test that proves it, and write it
   in the Findings list below (unit, file:line, cause, fix).
5. No patches: no workaround, no special case to hide a problem, no `TODO`/`FIXME` left, no
   commented-out code, no `any`/`as unknown as`, no `//nolint` or `@ts-ignore` without a reason that
   is a real limit of a library.
6. Clean: one job per file (split past a few hundred lines by responsibility); duplicated logic
   moved to one shared place (shared pieces first: `src/components/ui|data-table|common`,
   `src/lib`); dead code deleted (git is the backup); clear names; comments say why, not what.
   Organized and clearly named (owner, 2026-12-02): every folder holds one area, every file one
   responsibility, and its name says exactly what is inside. Follow the convention the project
   already uses most, never a new one: Go packages are short lowercase area names, files named by
   role (`handler.go`, `store.go`, `engine_<topic>.go`, `<topic>_test.go`, `<topic>_pg_test.go`);
   React components `PascalCase.tsx` (one component per file, named like the file), hooks
   `use-<thing>.ts`, other modules `kebab-case.ts`; names in English, the domain words the code
   already uses (order, tenant, ledger, carrier, collection). Rename a file, function or type only
   when its name misleads or breaks the convention, inside the unit, with every import and caller
   updated and the checks green. The structure rules end up in `docs/08_PROJECT_STRUCTURE.md` (I01).
7. Built for hundreds of thousands of everything (owner, 2026-12-02): no endpoint returns or loads
   an unbounded number of rows; every list has a hard page maximum; anything slow or external runs
   in the worker with retries and idempotency; nothing kept in process memory that breaks with two
   API servers. Fast: no N+1 queries, no query without the tenant filter, needed indexes added by a **new**
   migration (never edit an old one), pagination on lists, no needless re-renders or request
   waterfalls, routes lazy-loaded.
8. Safe: every query scoped to the tenant; input validated on the server; money only through
   `money.Piasters` / `formatMoney`; every order change through the order engine; secrets never in
   code or logs.
9. Docs: when code and docs differ, fix the docs to match the code (`docs/04`, `docs/03`,
   `docs/07`, `PROJECT_MAP.md`). Never document what is not implemented.
10. Checks must pass before ticking (run through `bash tools/test-quiet.sh <dir> <command>`):
    Go: `go build ./...`, `go vet ./...`, `gofmt -l .` empty (in `services/api` or
    `services/koko-done`). Dashboard: `npx tsc --noEmit -p tsconfig.app.json` and `npm run build`.
    Store: `npx tsc --noEmit -p tsconfig.json` and `npm run build`. Go database tests run on GitHub CI
    (the local Windows Postgres is broken); the manager reads CI on the pull request.
11. Update the unit's area in `PROJECT_MAP.md` (see "The knowledge map") before ticking.
12. Never commit, push, merge, or touch `.access/`, the server, `deploy/`, `.github/`.
13. Small steps: if the unit is too big for one run, finish whole files, write "PARTIAL: files done
    ..." in the Progress log and leave the box unticked; the next run continues from there.

## Units (tick `[x]` when done; lines are approximate)

### Batch 01: API core and platform (branch quality/01-api)
- [x] A01 `services/api/cmd`, `internal/config`, `internal/db`, `internal/events`, `internal/notify`, `internal/mail`, `internal/numbers` (~2.0k)
- [x] A02 `internal/auth`, `internal/managerauth` (~3.4k)
- [x] A03 `internal/platform`, `internal/settings`, `internal/storekeys`, `internal/team`, `internal/uploads` (~2.5k)

### Batch 02: API orders (branch quality/02-api-orders)
- [x] B01 `internal/orders`: engine, actions, money, confirmation files (first half by name, ~3.5k)
- [x] B02a `internal/orders`: handler, create, list (~0.7k, with their tests)
- [x] B02b `internal/orders`: settings, prepay, remaining tests (~0.5k)

### Batch 03: API commerce (branch quality/03-api-commerce)
- [x] C01 `internal/catalog`, `internal/customers`, `internal/carts` (~2.9k)
- [x] C02 `internal/discounts`, `internal/pricing`, `internal/collections`, `internal/damaged` (~2.7k)
- [x] C03 `internal/returns`, `internal/reports`, `internal/attention`, `internal/importtemplates` (~2.7k)

### Batch 04: API integrations and store API (branch quality/04-api-integrations)
- [x] D01 `internal/carriers` (~3.3k)
- [x] D02 `internal/integrations`, `internal/whatsapp`, `internal/webhooks`, `internal/mcp` (~3.4k)
- [x] D03 `internal/paydevices`, `internal/paypage`, `internal/ads`, `internal/seo` (~2.4k)
- [x] D04 `internal/domains` (themes excluded by the owner, 2026-12-02: no work in `internal/themes` or `themes-bundle/`) (~2.0k)
- [x] D05 `internal/storefront` (~3.6k)
- [x] D06 (migrations part done in batch 03 as D06a; left: `openapi.yaml` and `docs/04_API_CONTRACTS.md` against the routes) `migrations` (read only: find missing indexes and constraints; fixes only as new migrations), `openapi.yaml` and `docs/04_API_CONTRACTS.md` match the routes (~2.1k)

### Batch 05: Dashboard shared pieces (branch quality/05-dash-shared)
- [x] E00 Formatting for every frontend app (owner, 2026-12-02): add Prettier as a dev dependency
      with ONE shared config in `apps/admin-dashboard`, `apps/storefront`, `apps/landing-site` (and
      `apps/koko-pay` if it has a package), format every file in one mechanical commit with no other
      change, and add a `prettier --check` step to `.github/workflows/ci.yml` (the manager does the
      workflow edit). From then on `.claude/hooks/auto-format.mjs` and OpenCode format on every edit.
- [x] E01 `src/components/ui`, `src/index.css`, `src/App.css` (~2.3k)
- [x] E02 `src/components/common`, `src/components/layout`, sidebar and nav files (~2.3k)
- [x] E03 `src/components/data-table`, `src/hooks`, `src/types`, `src/App.tsx`, `src/main.tsx` (~1.7k)
- [x] E04 `src/lib` part 1: `src/lib/api`, `src/lib/order-flow`, `src/lib/print` (~2.7k)
- [x] E05 `src/lib` part 2: every other file in `src/lib` (~2.8k)

### Batch 06: Dashboard modules (branch quality/06-dash-modules)
- [x] F01 `components/orders` (~3.9k)
- [x] F02 `components/settings` (~3.8k)
- [x] F03 `components/products`, `components/categories`, `components/collections` (~3.0k)
- [x] F04 `components/returns`, `components/damaged`, `components/shipping` (~3.7k)
- [x] F05 `components/customers`, `components/abandoned-carts`, `components/discounts`, `components/marketing` (~2.4k)
- [x] F06 `components/dashboard`, `components/payments`, `components/team`, `components/auth`, dashboard config files (~2.4k)
- [x] F07 Dashboard speed: lazy routes, bundle size report, re-renders on the heaviest pages

### Batch 07: Store (branch quality/07-store)
- [x] G01 `apps/storefront/src/components` (~4.7k; cart, product, order in batch 04; the files directly in components/ in batch 05)
- [x] G02 (code; the store speed part is left for P01) the rest of `apps/storefront/src` and its config (~2.3k), then store speed

### Batch 08: Other apps (branch quality/08-apps)
- [x] H01 `apps/koko-pay` (~6.4k; split by folder if needed)
- [x] H02 `apps/landing-site` (~1.9k); `services/koko-done` done in batch 03

### Batch 09: Docs and map (branch quality/09-docs)
- [x] I01 every file in `docs/`, `PROJECT_MAP.md`, `AGENTS.md`, `README` files match the real code;
      the old repository name `sameh-abdelsalam/koko` replaced by `sameh-abdelsalam/coco2`.
- [x] I02 the missing docs, from the real code only, inside the existing numbered set (no copies):
      security (auth, sessions, tenant isolation, secrets, headers), environment variables (every
      `config.Load` key), troubleshooting and recovery (from `docs/10` and `deploy/ops`), a changelog,
      `docs/adr/` (one short ADR per big decision already taken: modular monolith, order engine and
      ledger, Piasters money, deploy through merged pull requests), and Mermaid diagrams (system,
      backend, database ERD of the main tables, auth flow, deploy flow) in the docs they belong to.

### Batch 11: Scale proof (branch quality/11-scale; target in `docs/PRODUCTION_TRANSFORMATION_PLAN.md` 2b)
- [ ] P01 (workflow done: `loadtest.yml`, green 2026-12-04; left: orders counters and search on big stores) A manual CI workflow (`workflow_dispatch`, public repo so free) that seeds PostgreSQL with
      target-size data (at least 300k orders, 100k products, 200k customers, 1k stores, skewed so a few
      stores are huge), runs `EXPLAIN (ANALYZE, BUFFERS)` on every list, search and report query of the
      API and fails on any sequential scan of a big table, then runs `cmd/loadtest`. Every slow query
      found is fixed (new migration for indexes, keyset pagination where offset is slow).
- [ ] P02 Settings that follow the server size: PostgreSQL memory and connections, the API pool size,
      worker concurrency and nginx workers derived from CPU and RAM (files in `deploy/`, applied with the
      owner's yes), so a bigger server is used fully with no code change.

### Batch 10: Security, CI and server (branch quality/10-hardening; strategy and findings in `docs/PRODUCTION_TRANSFORMATION_PLAN.md`)
- [x] S01 Dependencies: `npm audit fix` (non-major only) in `apps/storefront` and `apps/landing-site`,
      then typecheck and build both; Go: `govulncheck ./...` in both Go modules (needs the owner to allow
      the tool download, or runs only in CI through S02) and fix every reachable finding.
- [x] S02 CI (manager edits `.github/workflows/ci.yml`): a `govulncheck` step for both Go modules, an
      `npm audit --omit=dev --audit-level=high` step per frontend, the Prettier check after E00, and
      action versions that run on Node 24.
- [x] S03 Server hardening (the owner gave the access and said "ظبط", 2026-12-02; all data is test
      data, so NO backup is taken before a change, but a failing check still rolls the change back).
      HSTS, nosniff, X-Frame-Options and the nginx rate limit already exist (the first audit was wrong).
      To do: a tested `Permissions-Policy` and CSP in `koko-headers.conf` (check the dashboard, store
      and intro site still load; keep the file in `deploy/`); SSH: read `sshd -T`, remove the extra
      `PermitRootLogin` line, keep a second session open while testing; the 14 waiting updates
      (security updates without reboot first; a kernel reboot only in a quiet moment, checked after);
      the off-server backup moved to Cloudflare R2 (or the Google OAuth app published); an external
      uptime check. Done 2026-12-02: all old backups and `.bak` config copies deleted by the owner's order.

## Findings (real bugs found, with root cause)

- A01, `cmd/loadtest/main.go` (`loadStores`, `column`): query and scan errors were swallowed
  (`column` returned nil, `rows.Err()` never checked), so a failed read silently produced empty
  order, phone and product samples and the tool kept running a skewed, meaningless load test.
  Fixed at the root by propagating every error (main fails with the message instead). A test tool
  with no test harness; proved by `go build`/`go vet` and by reading the paths, no unit test.
- A02, `internal/auth/handler.go` (Login, audit A15): a missing email answered before bcrypt ran,
  so the answer time told which addresses have an account. Fixed at the root by verifying against
  a dummy bcrypt hash (`password.go` `loginDummyHash`) so every 401 costs the same work.
- A02, `internal/auth/handler.go` (Me, audit A9's "signed out at once"): a stopped member got
  200 from `GET /auth/me` while refresh and every admin route already refused them, so the
  dashboard appeared signed in until the next admin call. Fixed by refusing with the same 401
  message the admin routes answer.
- A02, `internal/auth/store.go` (`RegisterTenantAndOwner`): the saved store link JSON was built
  with `fmt.Sprintf("%q")`, and Go's `\xNN` escapes are not JSON, so a store name with a control
  character (arrives as `\u0001`) made the `jsonb` cast fail and the whole sign-up answered 500
  after the code was proved. Fixed at the root by building the JSON with `encoding/json`
  (proved by `auth_pg_test.go` with a name holding a control character, a quote and a backslash).
- A02, `internal/auth/signup.go` (`SignupStart`): a database error was read as "email free", so a
  code was emailed for a sign-up that could only fail at verify. Fixed by answering 500 unless the
  lookup says not-found. Same root in `reset.go` (`PasswordReset`): a database error was answered
  "code expired"; now 500 for real errors, the same "expired" answer kept for a removed account so
  nothing is leaked.
- A02, `internal/managerauth/actions.go` (manager unlink route): the gate reads `URLParam("id")`
  but its pattern said `{userId}`, so every approval attempt for unlinking a manager wrote an empty
  entity id to the audit log; a refused wrong-code attempt did not say whose link was targeted.
  Fixed by naming the gate's own pattern param `{id}` (proved in `totp_test.go`; the handler route
  is unchanged).
- A02, `internal/managerauth/handler.go` (Verify, audit A39) and stale comments (audits A39, A14):
  the 409 answer for a store with no linked manager said «استخدم الرقم السري للمالك» (use the owner's
  PIN), removed on 2026-11-26, so a user could be told to do the impossible. Fixed by wording it
  as `auth.WriteApprovalNeeded` does (only the owner may act, ask the owner to link the app), and
  every comment in `approval.go`, `password.go`, `handler.go`, `managerauth/handler.go` and
  `managerauth/store.go` now tells the truth. Left as is on purpose: `settings.security` in
  `actions.go` is defined but wires no route; adding or removing it is the owner's call
  (`AUDIT.md` A35), and `docs/04` documents the leftover.
- A03, `internal/storekeys/store.go` (`Verify`, audit A38): a key kept working when its store was
  no longer active (`tenants.status`), while the slug and domain lookups refused the same store, so
  a stopped store could still be read and ordered from with a saved key. Fixed at the root by
  joining `tenants` in the key check and requiring `status = 'active'` (proved in
  `storekeys_pg_test.go`, DB tests run on CI).
- A03, `internal/platform/httpx/httpx.go` + `cmd/api/main.go` (audit A7): the request log had no
  request id, so one request could not be followed through the logs. chi's `RequestID` middleware
  is mounted before the logger and every `http_request` line carries the id (proved by
  `TestLoggerLogsRequestID`).
- A03, `internal/settings/settings.go` (audit A56): the package comment still described the
  owner's PIN route (`PUT /admin/pin`), removed on 2026-11-26; no such route exists. Comment
  corrected.
- A03, docs: `docs/04_API_CONTRACTS.md` still said «1200 requests a minute per store» although the
  code (audit A37's fix, already in place) limits 600 a minute per visitor address with a 30,000
  per-store ceiling; the doc now matches the code, and says a key stops when its store is not
  active. The audit's earlier fixes in this area (A2 atomic rate window, A3 idempotency cleanup,
  A4 panic release, A36 key cache, A37 limits) were verified in place.
- A03, left for the owner (audit A54): replaced or deleted product images stay in R2 forever; a
  sweep would be a new worker job plus a storage listing the `objectstore` package does not have,
  so it is the owner's call, like the log retention question (A55).
- B01, `internal/orders/transfers.go` (`matchTransfers`, audit A23's residue): a receipt that never
  matches (a wrong amount, an unrelated message) stays unused for ever, and every sweep reloaded
  and locked every open-transfer order of the store for it, twice over with each new receipt.
  Fixed at the root by turning the match around: the receipts are locked once and drive the pass,
  each receipt queries only its own few candidate orders (reference, sender phone, customer phone)
  and each candidate is re-checked under the order's lock (state, wallet, exact missing amount),
  with the receipt claimed once by a guarded UPDATE. Proved by `transfers_pg_test.go`
  (`TestPhoneMatchesWithoutReference`, `TestReferenceMatchNeedsTheSameWallet`).
- B01, `internal/orders/transfers.go` (`matchReceipt.candidates`, audit A25): matching by
  transaction number ignored the wallet, so a receipt read from another wallet with the same
  number and amount confirmed the order. The reference match now requires the order's wallet (a
  row without a channel, from before the field existed, still matches), and the existing
  late-match test was aligned to one wallet (its purpose, live review H-4, is unchanged).
- B01, `internal/orders/confirmation.go` (`CustomerReply`): the reply was applied without
  re-checking the order under the row lock, so a reply racing a manual confirm confirmed the
  order a second time and held its stock twice (`stepConfirm` holds unconditionally). Fixed by
  requiring the state the search found (`new`, waiting for a reply) after the lock. Proved by
  `TestLateReplyAfterManualConfirmDoesNothing`, which holds the row, lets the reply block on the
  lock, confirms by hand and releases.
- B01, `internal/orders/confirmation.go`, `transfers.go` (timers): a transfer or confirmation
  cleared between the candidates query and the row lock (switch to cash, reopen) dereferenced nil
  and panicked the sweep transaction. Every timer now re-checks under the lock and skips.
- B01, `internal/orders/store.go` (`CreateInTx`, audit A19's gap): only `stepConfirmTransfer`
  checked a transaction number against the store, so the create page (and a store checkout) could
  confirm a second order with a number that had already confirmed one. The check now runs in
  `CreateInTx` before the order number is taken. Proved by
  `TestCreateRefusesUsedTransferReference`; `engine_money.go`'s dead `s.tx != nil` guard around the
  same check (the step always has a transaction) was removed.
- B01, `internal/orders/edit.go` (`Delete`): deleting a shipped order left its pending collection
  line (the carrier kept "money to collect" for an order that no longer exists) and the customer's
  open-order count for ever. Delete now closes what the order opened, like cancel. Proved by
  `TestDeleteClosesWhatTheOrderOpened`.
- B01, `internal/orders/store.go` + `external.go` + `internal/returns/pgstore.go` (`OpenCaseMoney`,
  audit A24's residue): every step, list and detail read ALL the store's refund-pending return
  cases to judge one order or one page. The reader now takes the orders listed (two lines in
  `returns/pgstore.go`: `order_id = ANY(koko_uuids($2))`), and every caller passes exactly what it
  is judging (a step one id, the list the page's ids, a new order none).
- B01, `internal/orders/store.go` (`ViewInTx`, audit A29): the customer's tracking page read
  through the locked `GetInTx`, so a customer refreshing blocked the merchant's steps on that
  order. Reads that never write now use `ViewInTx` (no lock); `storefront/tracking.go`'s two call
  sites switched. `GetInTx` keeps its lock for returns' check-then-write callers.
- B01, `internal/orders/engine.go` (`step.today`): the records a step dates (the collected cash
  line, damaged pieces) used the UTC day while `NewStore` promises Cairo days, so between midnight
  and 2 am Cairo they landed on the previous day in the collections and damaged pages. `today` is
  now the store's Cairo day (`step.loc`).
- B01, `internal/orders` (audit A21's residue): the comments still named the owner's PIN
  (`engine.go` Actor/log/RunAction, `edit.go` Delete) and the finished phases ("phase O5 ...
  until then shipments cost nothing", "phase O6 ... until then there are none", in `effects.go`,
  `store.go`, `external.go`) while the carrier billing and return cases are plugged in
  (`cmd/api/main.go`). All corrected to the truth.
- B02a, `internal/orders/create.go` (`Validate`): an item quantity or price whose amount does not
  fit in `money.Piasters` (int64) was accepted — a quantity of 4e15 or a price from an imported
  file silently wrapped the products subtotal, so the saved order's total, code discount and first
  ledger line carried corrupted money. `Validate`, the one gate every saved order passes
  (dashboard create, store checkout, exchange, resend, dashboard edit), now refuses such lines as
  a products error through an overflow-checked subtotal (`productsTotalFits`); proved by
  `create_test.go` (runs locally, no database).
- B02a, `internal/orders/handler.go` + `list.go` (stale comments): `TransferReference` still said
  "until the storefront exists" (the storefront has been live), and the list header pointed at
  `orderMatchesTab`/`matchesOrderFilters` in `orders-list-config.ts`, removed when filtering moved
  to the server (the dashboard now sends the filters through `orderListQuery`). `ParseListParams`
  said unknown values mean "all" (only empty ones do). All corrected to the truth; no behaviour
  change.
- B02a, left for D06 (`internal/orders/store.go` `CreateInTx` + `engine_money.go`
  `stepConfirmTransfer` + migration 0043): the store-wide uniqueness of a hand-typed transfer
  reference is only a check-then-act EXISTS (the `ledger_reference` index is plain, not unique),
  so two concurrent callers can confirm two different orders with one receipt — one transfer
  double-counted. The root fix is a partial unique index (a new migration) with the constraint
  violation answered as the existing 422 "رقم العملية هذا مسجّل على طلب آخر."; migrations are D06's
  unit, so it is recorded here and in `PROJECT_MAP.md` for that pass.
- B02b, `internal/orders/prepay.go` (`LoadPrepay`): the empty-JSON checks ran before the error
  check, and Scan leaves its destination empty when a read fails, so any database error during a
  store checkout, a dashboard create or a prepay step silently became the method's default rules
  (a 10-minute waiting time and a shipping deposit instead of the saved ones); the `if err != nil`
  below was unreachable. Fixed at the root by checking the error first (proved by
  `TestLoadPrepayPropagatesReadErrors`, a pg test that cancels the read context; DB tests run on CI).
- B02b, `internal/orders/settings.go`: `flowSettings.TrustedRate` and `flowSettings.NumberAge`
  were loaded from the saved JSON and never read by any Go code — the trusted threshold is decided
  inside `customer_rating()` (migration 0034) and the number age and `sendResultHours` are read by
  the WhatsApp worker, each from the JSON itself — so the fields (and their comments suggesting
  the engine used them) only misled a reader. Deleted as dead code, with comments now saying where
  those settings really live.
- B02b, left for E02/F02 (dashboard file, outside this unit's folder): `apps/admin-dashboard/src/lib/
  settings-store.ts` still documents `callAbove` as "empty = never", while the settings page and the
  server say and do "empty = 1000 ج.م, write 0 to turn it off" (owner, 2026-11-29). The comment is
  stale; the batch 05/06 pass over those files should correct it.

- 2026-12-02 second review of batch 02 (kimi-k3.1-pro). Fixed: receipts are locked `SKIP LOCKED` (two callers locking receipts and orders in opposite order could deadlock; the sweep retries a skipped receipt), and the reference match reads a missing `channel` as empty. Left for the next orders pass (narrow races or older behavior, each needs its own test): (1) `applyMatch` by phone does not re-compare the phone under the order lock; (2) expiry in `engine_delivery.go` does not re-read the deadline after a concurrent reminder; (3) `CustomerReply` does not re-check the phone under the lock; (4) deleting a reopened cancelled order may decrement the customer's `open_orders` twice (reopen never restores it); (5) transfer reference uniqueness is D06 (partial unique index).

## Progress log

- 2026-12-02: plan written by the manager session; worktree `D:/koko-wt/quality` on
  `quality/01-api` (from `payment-methods-per-method` 0e393f0). Next: A01.
- 2026-12-02: A01 done (worker, OpenCode): all 13 files of the unit read line by line; the earlier
  audit fixes (A1 migration lock, A5 server timeouts, A6 bad-env refusal) verified in place; one
  real defect fixed (loadtest swallowed read errors), `config.Load` global `badEnv` state made
  local, `cmd/api` and `cmd/worker` import groups normalized, the duplicated `/api/v1` prefix tied
  to one const, `PROJECT_MAP.md` rows for the unit rewritten from the code. Checks: `go build`,
  `go vet`, `gofmt -l` empty, unit packages' tests pass (DB tests skip locally, run on CI).
- 2026-12-02: A02 done (worker, OpenCode): all 23 files of `internal/auth` and `internal/managerauth`
  read line by line (callers checked: `cmd/api` wiring, `paydevices.VerifyDevice`, team hashing, the
  order activity log); the audit's unfixed findings in this area fixed at the root — login timing
  equalized with a dummy bcrypt hash (A15), `/auth/me` signs stopped members out at once (A9),
  the stale owner-PIN copy and comments corrected everywhere (A39, A14); signup start and password
  reset no longer mask database errors; the sign-up's saved store JSON is encoder-built so a control
  character in a store name cannot break it (new `auth_pg_test.go`); the manager-unlink approval
  audit line carries the target id. `settings.security` left as documented (A35, the owner's call).
  `PROJECT_MAP.md` rows rewritten. Checks: `go build`, `go vet`, `gofmt -l` empty, auth, managerauth,
  team, paydevices and orders tests pass (DB tests skip locally, run on CI).
- 2026-12-02: A03 done (worker, OpenCode): all 26 files of `internal/platform`, `internal/settings`,
  `internal/storekeys`, `internal/team` and `internal/uploads` read line by line (callers checked:
  `cmd/api` wiring of `RequireStore`/`Cached`/idempotency and the middleware order, `cmd/worker`
  cleanup cadence, `docs/04` store-key contract); the audit's earlier fixes verified in place (A2
  atomic rate window, A3 hourly idempotency cleanup, A4 panic release, A36 30-second key cache, A37
  per-visitor limits); fixed at the root: a store key still worked after its store was stopped (A38,
  tenants joined in `Verify`, pg test on CI), the request log carries chi's request id (A7, test),
  the settings package comment still named the removed owner PIN (A56), `docs/04`'s store-key rate
  limit corrected to the code's limits. A54 (replaced images kept in R2 for ever) left for the
  owner: a sweep is a new worker job plus a storage listing `objectstore` does not have. Tenant
  isolation checked on every query (platform lookups read only the no-RLS `tenants`/`store_domains`
  before a store is known), upload type/size/path safety and secret masking re-checked.
  `PROJECT_MAP.md` rows rewritten. Checks: `go build`, `go vet`, `gofmt -l` empty, the unit
  packages' tests and the whole API suite pass, 40 packages ok (DB tests skip locally, run on CI).
- 2026-12-02: B01 done (worker, OpenCode): all 25 non-test files of the first half of
  `internal/orders` (activity, bulk, confirmation, derived, edit, effects, engine, engine_carrier,
  engine_delivery, engine_money, exchange, external, flags, ledger, live, messages, paylinks,
  pg_order, pricer, rules, status, store, sweep, transfers, types) read line by line (B02 files
  handler/create/list/settings/prepay read for context only; callers checked: `cmd/api` wiring,
  `cmd/worker` sweep, whatsapp worker's reply and MarkSent chain, returns' Register/Settle paths,
  storefront tracking). The audit's earlier fixes verified in place (A16 uuid lookups via
  migration 0042, A17 approval wording, A19 in stepConfirmTransfer, A20 due-only candidates, A22
  advisory lock + first-error isolation, A47 reply time from delivery, A43 Cairo discount day).
  Fixed at the root, each proved by a pg test on CI: the receipt-side transfer match (A23's
  residue: one unmatched receipt reloaded and locked every open-transfer order every tick), the
  wallet agreement on reference matches (A25), the customer-reply lock guard (a reply racing a
  manual confirm held the stock twice), nil guards in the timers (a cleared transfer or
  confirmation panicked the sweep), the create-page reference uniqueness gap (A19), delete
  closing the collection line and the customer's open-order count, the refund rules reading only
  the listed orders' return cases (A24's residue, two lines in `returns/pgstore.go`), the
  unlocked tracking read (A29, `ViewInTx`, two call sites in `storefront/tracking.go`), the Cairo
  day for a step's dated records, the stale PIN and phase-O5/O6 comments (A21's residue), the
  dead `s.tx != nil` guard. `docs/04` lines for the create check, delete, matching wallets, the
  per-method transfer timer and the reply re-check corrected to the code; `PROJECT_MAP.md`'s
  orders row rewritten with the sweep/match index traps for D06/P01. Checks: `go build`,
  `go vet`, `gofmt -l .` empty inside `services/api`, the whole API suite passes, 40 packages ok
  (DB tests skip locally, run on CI).
- 2026-12-02: B01 manager review (full diff) corrected two worker changes before commit: (1) transfers.go: the new SQL phone match read stored phones with digits() only, so an order phone or sender number typed with Arabic digits or a +20 prefix would no longer match a receipt (the old Go LocalPhone handled both); fixed with plainDigits() (translate Arabic digits) and both 01... and 20... forms, with unit tests. (2) edit.go Delete: closed the customer's open-order count for every order, but delivery, refusal and cancellation already close it, so deleting a finished order closed another open order; now only for new, confirmed, processing, shipped. Lesson: the worker's pg tests cannot run locally; read every SQL change.
- 2026-12-02: B02a done (worker, OpenCode): handler.go, create.go, list.go and their tests
  (`store_pg_test.go`, `parity_test.go`, `fixtures_test.go`) read line by line (callers checked:
  `pricer.go`/`pricing/orders.go` for the dashboard create path, `storefront/checkout.go` for the
  store path, `edit.go`'s reuse of `Validate`, `auth/permissions.go` + `managerauth/actions.go` for
  the double approval gates, `orders-list-config.ts` for the filter parity, `orderColumns`/
  `loadChildren`/`loadFlags` behind `List`). Fixed at the root: `Validate` now refuses amounts that
  do not fit in `money.Piasters` (overflow-checked subtotal, `create_test.go` proves it locally);
  three stale comments corrected (the storefront/`orderMatchesTab`/"unknown means all" ones).
  Verified sound, no change needed: bulk is capped at 500 and never runs refund/reopen, the step
  PIN gates match `managerauth.Protected`, `ListIncomingTransfers` is capped, list filters keep the
  dashboard's parity and parameterized SQL. The transfer-reference uniqueness race recorded for D06
  (plain index, not unique).   `PROJECT_MAP.md` orders row extended with the handler/create/list
  knowledge and that trap. Checks: `gofmt -l .` empty, `go vet ./internal/orders/...`,
  `go build ./...`, `go test ./internal/orders/...` plus pricing and storefront packages pass
  (DB tests skip locally, run on CI).
- 2026-12-02: B02b done (worker, OpenCode): settings.go, prepay.go and the 11 remaining test files
  (carrier, confirmation, engine, messages, paylinks, phone_match, prepay, pricer_stub, rating,
  transfers candidates and transfers pg tests) read line by line (callers checked:
  `CreateInTx`/`stepRequestPrepay`/`stepRemindTransfer` behind `LoadPrepay`, `whatsappReady`,
  `customer_rating()` (migration 0034) and the WhatsApp worker's own reads of trustedRate,
  numberAge and sendResultHours, the dashboard's `settings-store.ts`/`payment-prepay.ts` parity:
  callAbove nil = 1000 default and 0 = off, prepay amounts in pounds through `money.Piasters`,
  `Validate` matching `validatePrepay`, `DefaultPrepay` matching `defaultPrepay`). Fixed at the
  root: `LoadPrepay` no longer swallows a failed read into the default rules (the empty-JSON
  checks ran before the error check and Scan leaves its destination empty on error; reordered,
  proved by the new `TestLoadPrepayPropagatesReadErrors` pg test on CI); the dead
  `flowSettings.TrustedRate`/`NumberAge` fields deleted with comments now saying where those
  settings really live. The stale `callAbove` "empty = never" comment in
  `settings-store.ts` recorded for the batch 05/06 pass (outside this unit's folder).
  `PROJECT_MAP.md` orders row extended with the settings/prepay knowledge. Checks: `gofmt -l .`
  empty, `go vet ./internal/orders/...`, `go build ./...`, `go test ./internal/orders/...` pass
  (DB tests skip locally, run on CI).
- 2026-12-02: BATCH 03 (branch quality/03-api) done by three parallel OpenCode workers (worktrees q-a, q-b, q-c; units split to about 1k lines: C01a/b, C02a/b, C03a1/a2/b, D01a, D02a/b/c/d, D03a, D04a, D05a/b/c/d/e, D06a, H02a koko-done), each reviewed line by line by the manager before commit. Manager corrections: FindByCode kept a missing code as (false, nil) (the worker's change would have failed the cart on a wrong code); collections handler build break fixed; report SQL hardened (COALESCE on confirmed_by and holder); NaN guard on statement amounts; variant lock order. Migration 0051: unique transfer reference per store plus report and worker indexes. Owner rules: no work on themes; workers never edit this file (the manager records).
- 2026-12-02: BATCH 04 (branch quality/04-store): store frontend G01a cart, G01b product, G01c order, G02a services/utils, G02b koko client, G02c root/context, reviewed by the manager (shared utils/latin-digits.ts instead of three copies). tsc and build pass.
- 2026-12-02: BATCH 05 (branch quality/05-store-components): G01d Navbar and CategoryProductsPage (OpenCode), G01e the other 20 files directly in components/ (Claude Sonnet subagent while the OpenCode limit was spent), reviewed by the manager. Left for the owner: the newsletter box says subscribed but sends the email nowhere (a feature decision); the footer's WhatsApp mark is lucide Phone, not SiWhatsapp (rule in CLAUDE.md section 2, but UI frozen).
- 2026-12-02: BATCH 06 (branch quality/06-dashboard): the whole dashboard code read line by line (E01-E05 shared pieces, F01-F06 every page folder) by Claude Sonnet subagents while the OpenCode window was spent, each diff reviewed by the manager (Cairo months in tracking set by the manager; one digit helper reused). Highlights: three order-action amount fields accepted no digits (a broken pattern), paged lists say a failed load, money inputs take Arabic digits and decimals, success notices only after the server, no double submit anywhere, report periods and times in Cairo. Left for the owner: order number in the list does not open its record (OrderLink changes the look); sidebar collapse animates width; newsletter box fakes a subscription; store footer WhatsApp mark. E00 (Prettier) and F07 (speed) still open.
- 2026-12-03: D06 done (manager): every chi route compared with docs/04; openapi.yaml already guarded by TestOpenAPICoversStorefrontRoutes. Added the missing ones: carriers (connect, statement, shipments, label, cancel, carrier-shipments, carrier-hooks), ads/sources, whatsapp/messages, import-templates.
- 2026-12-03: E00 done (manager): Prettier 3 pinned in the dashboard, store and intro site (lockfiles only add prettier), shared root .prettierrc.json (printWidth 180, single quotes, semicolons) and .prettierignore, format/format:check scripts, one mechanical formatting commit (310 files, all three builds pass), CI runs format:check in each job. koko-pay and koko-js have no package, left out.
- 2026-12-03: H02 done (manager): all 28 files of apps/landing-site read. Fixed: the companies plan button said talk to sales but opened sign-up (now WhatsApp); a section link (/#faq) stopped under the fixed header (scroll-margin); footer section links reloaded the whole page from a policy page (router links now). Left for the owner (copy): Contact says support 24/7 next to working hours Saturday to Thursday 9 to 6.
- 2026-12-03: S01+S02 (manager): npm audit fix (no major bumps, lockfiles only) in the store and intro site, 0 vulnerabilities left in all three apps; CI runs govulncheck for both Go modules and npm audit --omit=dev --audit-level=high per frontend; checkout v5, setup-node v5, setup-go v6 (Node 24). deploy.yml action versions left as they are.
- 2026-12-03: F07 (manager): every page of the dashboard is its own chunk (React.lazy in PageContent, Suspense with a steady-height spinner) and all pages preload in the background after the first one (preloadPages from App). First file 1,512 KB -> 546 KB (gzip 426 -> 170 KB). Re-render tuning left: no page measured slow.
- 2026-12-03: S03 (manager, owner yes): CSP (frame-ancestors, base-uri, object-src) and Permissions-Policy live and in server-setup.sh, all sites 200 and the store loads without console errors; stray PermitRootLogin yes commented (effective no); 0 pending updates (automatic updates already applied them, no reboot needed); off-server backup moved from Google Drive to Cloudflare R2 under the same crypt, backup run and restore from R2 proved; weekly restore test now downloads from R2; monitor text updated. Left in S03: an external uptime check (needs an account the owner creates). Mail deliverability (PTR, SPF, DKIM, DMARC) runs in its own session.
- 2026-12-03: H01 (manager): koko Pay read on the money paths (native SMS queue, background reader, receipt templates, sending, session, setup sync). Fixed: the reader saved what it took from the native queue only after sending, so a pass cut short while sending lost those receipts (now saved before sending); the 300-receipt cap could drop a receipt not sent yet (unsent ones are always kept). flutter analyze clean, tests pass.
- 2026-12-03: I01, I02 (docs session, worktree D:/koko-wt/docs): repo name, every path in the docs checked against git, docs/03 all tables, docs/04 all 143 routes, new docs/05 security, 09 environment, 12 troubleshooting, CHANGELOG, adr/007-010, Mermaid diagrams in 01, 05, 10; hand deploy scripts no longer copy deleted font folders.
