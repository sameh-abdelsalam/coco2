# 06. Testing and quality

What is checked, where, and when (checked against `.github/workflows/` 2026-12-07). A red check blocks
the merge; merging into `main` deploys.

## 1. On every pull request (`ci.yml`, only the parts a change touches)

| Part | Checks |
| --- | --- |
| `services/api` | `go build`, `go vet`, `staticcheck` (v0.8.2; `staticcheck.conf`), `gofmt`, `go test -count=1 -p 1 ./...` on real PostgreSQL 18 and Redis 8, `govulncheck` |
| `services/koko-done` | `go build`, `go vet`, `staticcheck`, `gofmt`, `go test`, `govulncheck` |
| `apps/admin-dashboard` | Prettier, `npm audit` (high, shipped packages), `tsc --noEmit -p tsconfig.app.json`, unit tests (Vitest), copy rules (`tools/copy-rules.mjs`: forbidden words, digits, emoji, name, tatweel), `npm run build` |
| `apps/storefront`, `apps/landing-site` | Prettier, `npm audit`, `tsc --noEmit`, `npm run build` |

`e2e.yml` (every pull request): Playwright on the real API, worker, PostgreSQL, Redis and dashboard:
accounts, orders, returns, reports equal real orders to the piaster, parallel deliveries keep stock and
amounts exact, store isolation, wrong input and double submit never a server error (`e2e/`).

## 2. Other runs

- `loadtest.yml` (run on demand): many stores with big and small catalogs and order counts, requests in
  flight at once, every query slower than a set time logged with its plan (`cmd/loadtest`).
- After every deploy, `deploy.yml` job `live-check` runs `tools/live-smoke.sh`, a read-only check of the
  live site.
- CoCo Pay: `flutter analyze` and `flutter test` in `apps/coco-pay` (not in CI; Flutter is not on the
  work machine).

## 3. Locally

Every check runs through `bash tools/test-quiet.sh <dir> <command>` (failures and one `DONE` line).
Database tests need `TEST_DATABASE_URL=postgres://koko@localhost:5433/koko_test?sslmode=disable`
after `bash tools/testdb.sh start`; without it they are skipped.

## 4. Not in place yet

- No linter for the frontend (no ESLint) and no coverage report; Go has `staticcheck` since 2026-12-07. `/code-review` reviews a change only when run (before every merge); a linter would check every change by itself.
- CoCo Pay and `apps/coco-js` have no CI job.
