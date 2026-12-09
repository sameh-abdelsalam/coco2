# Prompt: bring CoCo Orders to international engineering standards

Paste this to a fresh session (or a review session). It follows `CLAUDE.md`; where they differ, `CLAUDE.md` wins.

---

Review the whole CoCo Orders project from the real code, line by line, and bring every part to the standard of a
mature product company. Work in your own worktree with a lane in `NOW.md` and a plan in
`plans/handoffs/PLAN_standards.md` (one unit per area below, a Progress log line after each). Show the owner
the plan and every large deletion or restructure before doing it. Commit and push only when the owner asks.

## Done means, per area

1. **Nothing old or unused.** Unused files, components, exports, routes, env vars, scripts, migrations paths
   for data that never existed, dependencies (`npm` and `go.mod`), dead docs and finished plans are deleted
   (git history is the only backup). Tools: `knip`/`ts-prune` style checks for the apps, `go vet`,
   `staticcheck`, `deadcode` for Go, `npm ls`/`depcheck`.
2. **Structure.** Modular monolith: clear package boundaries in Go (`internal/<domain>`, handlers thin,
   logic in services, SQL in one layer), one job per file, files split past a few hundred lines. Frontend:
   shared pieces first (`components/ui|data-table|common`, `lib`), no duplicated component, consistent
   folder per module. Same names for the same thing across API, DB and UI.
3. **Code quality enforced by tools, not by memory.** `golangci-lint` (errcheck, govet, staticcheck,
   gosec, revive) and ESLint + TypeScript `strict` in every app, Prettier/gofmt (already in hooks and CI).
   No `any`, no ignored errors, errors wrapped with `%w`, `context` with timeouts on every outside call.
   All of it runs in CI and fails the build.
4. **Tests.** Unit tests for money, order engine, ledger, auth and permissions; integration tests on a real
   PostgreSQL; end-to-end for the main flows (sign-up, order, payment, return). Coverage reported in CI,
   critical packages held to a floor. Every fixed bug gets a test.
5. **Security** (OWASP ASVS level 2 as the checklist). Tenant isolation checked on every query, input
   validated at every boundary, rate limits, secure headers, CORS allow-list, secrets only from env, no
   secret in git, dependency and image scanning in CI (`govulncheck`, `npm audit`), audit log for sensitive
   actions, least-privilege DB user.
6. **Reliability and operations.** Twelve-factor config, stateless services, health and readiness
   endpoints, structured logs with request ids, metrics and alerts, timeouts and retries with backoff on
   queues and outside APIs, idempotent payment and webhook handlers, tested backup restore, zero-downtime
   deploy and rollback steps written down.
7. **Performance.** Indexes for every list and search query (checked with `EXPLAIN`), pagination
   everywhere, no N+1 queries, bundle size and code splitting checked for each app, images optimized.
8. **API.** One versioned contract (`/api/v1`) described in OpenAPI, consistent error shape and status
   codes, record numbers from the API only.
9. **Frontend product quality.** Accessibility (labels, keyboard, focus, contrast, WCAG 2.2 AA), RTL
   correct, English digits, loading and empty and error states on every screen, the visual and copy rules
   of `CLAUDE.md` sections 2 to 6.
10. **Git and delivery.** Small pull requests with clear titles, Conventional Commits style messages, CI
    green before merge, `/code-review` on every pull request, `main` protected.
11. **Documentation** (organized as tutorials, how-to, reference and explanation). `README` that starts the
    project in minutes, `PROJECT_MAP.md`, architecture and decisions (short ADRs in `docs/adr/`), API
    reference, runbooks for deploy, rollback, restore and incidents, `docs/07_CURRENT_STATE.md` true to the
    code. Nothing documented that is not implemented; short writing.

## How to work

- Read only what each unit needs; `python tools/graphify.py query` before wide reads.
- Root cause first; evidence before saying done: `bash tools/test-quiet.sh <dir> <command>` for every
  typecheck, test and build; full suite once before a pull request.
- Bulk reading and simple edits may go to OpenCode helpers (`PROMPT_OPENCODE.md`); review every finding
  and diff yourself.
- At the end: update `PROJECT_MAP.md`, `docs/07_CURRENT_STATE.md`, `NOW.md`, and report to the owner in
  simple Egyptian Arabic what changed, what was deleted, and what is left.
