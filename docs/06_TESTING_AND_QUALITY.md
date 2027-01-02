# 06. Testing and quality

What is checked, where, and when (checked against `.github/workflows/` 2026-12-25). Tests run on
GitHub, never on the owner's computer (owner, 2026-12-09): push the branch, open a draft pull
request, and CI runs the jobs below. Whether a red check blocks the merge is a GitHub branch
setting, not something in this repo; merging into `main` deploys.

## 1. On every pull request (`ci.yml`, only the parts a change touches)

| Part | Checks |
| --- | --- |
| `services/api` | `go build`, `go vet`, `staticcheck` (v0.8.2; `staticcheck.conf`), `gofmt`, `go test -count=1 -p 1 ./...` on real PostgreSQL 18 and Redis 8 (no `-race` job), `govulncheck` (unpinned, `@latest`) |
| `services/coco-done` | `go build`, `go vet`, `staticcheck`, `gofmt`, `go test`, `govulncheck` |
| `apps/admin-dashboard` | Prettier, `npm audit` (high, shipped packages), `tsc --noEmit -p tsconfig.app.json`, unit tests (Vitest), copy rules (`tools/copy-rules.mjs`: forbidden words, digits, emoji, name, tatweel), `npm run build` |
| `apps/storefront` | Prettier, `npm audit`, `tsc --noEmit` (strict, React types on since 2026-12-25), unit tests (Vitest), copy rules, `npm run build` |
| `apps/landing-site` | Prettier, `npm audit`, `tsc --noEmit`, copy rules, `npm run build` (no unit tests) |
| docs (every pull request) | `node tools/docs-check.mjs` only; copy rules run in the three web jobs, not on docs |
| `deploy/`, `tools/`, hooks, `apps/coco-js`, `e2e/` | shell scripts parse (`bash -n`), node scripts parse (`node --check`, including `apps/coco-js/coco.js`) |

`e2e.yml` (every pull request): Playwright on the real API, worker, PostgreSQL, Redis, dashboard and store (`e2e/`):
sign-up, sign-in and sign-out in two tabs; an ended plan closes the dashboard and a renewal opens it; a team member sees
only what they may; orders, returns and 300 random steps keep every amount exact; parallel deliveries, refunds and
returns count once; reports equal real orders to the piaster; stores never reach each other; wrong input is never a
server error; the store checkout with a discount code, the back button and the picture check; every settings step saves;
live lists; every dashboard and store page on a phone, a tablet and a computer sticks out nowhere and has no serious
accessibility fault by axe.

## 2. Other runs

- `no-downtime.yml`: steady requests, saves and a live stream while two APIs and nginx restart; any failed request fails it.
- `uptime.yml`: every 15 minutes, the live site from outside; mails the owner on a failure.
- On the real server (owner, 2027-01-02): `tools/loadtest/on-server.sh` on a separate copy there: `run` (raw requests), `life`
  (people, with or without faults), `attack` (break-in tries). Its numbers are the ones that count; the GitHub runs below
  only tell whether a change broke something, and `loadtest.yml` builds the test program it needs.
- `loadtest.yml` (run on demand): many stores with big and small catalogs and order counts, requests in
  flight at once, every query slower than a set time logged with its plan (`cmd/loadtest`).
- `real-life.yml` (by hand; crowd and faults also when the test changes; owner, 2026-12-26: tests like the real thing):
  a copy of the live server (`.github/actions/live-copy`: PostgreSQL with the live settings, two APIs, two workers, the
  live nginx rules, https) used by people who behave like people (`loadtest -life`): buyers from their own addresses look,
  think, order, tap twice, lose the connection; merchants move those orders. `crowd` adds people until it is too much,
  then few again; `faults` breaks each part in turn (`tools/loadtest/faults.sh`); `long` runs for hours and watches memory
  (`watch.sh`). Any error a person sees outside a fault fails it, and so do the accounts at the end (`lifecheck.go`): no
  order lost or doubled, stock, money, cash lines, messages, tab numbers. Meta is a stand-in; the machine has 4 CPUs, the live server 6.
- After every deploy, `deploy.yml` job `live-check` runs `tools/live-smoke.sh`, a read-only check of the
  live site.
- CoCo Pay: its app and server are tested in their own repository (analyze, tests, APK, load). Here `e2e.yml` runs the real server at the
  commit of `deploy/coco-pay.version`: `e2e/tests/coco-pay.spec.ts` goes from linking a phone to a paid order.
- `deep-checks.yml` (weekly, by hand, and when that file changes): the Go suites under the race
  detector, and `gosec` (high severity) on both services.
- `attack.yml` (weekly, by hand, and when it or `tools/attack/` changes; 2026-12-20): starts a throwaway
  copy like the load test, then break-in tries (`tools/attack/tries.sh`: no or forged token, another
  store's orders, customers and products, odd search input, broken JSON, a 20 MB body, cart amounts,
  40 wrong logins must hit the limit) and an OWASP ZAP active scan of the public store API
  (`openapi.yaml`, with a real store key; report in the run summary). Fails on a failed try or a
  crash. `loadtest -creds <file>` gives it a store's token and key.

## 3. Locally

The owner's rule is GitHub-only testing (above). In a sandbox or CI-like machine the same checks
run through `bash tools/test-quiet.sh <dir> <command>` (failures and one `DONE` line).
Database tests need `TEST_DATABASE_URL=postgres://coco@localhost:5433/coco_test?sslmode=disable`
after `bash tools/testdb.sh start`; without it they are skipped.

## 4. Not in place yet

- No test coverage report. (`oxlint` runs on the three web apps, `staticcheck` on Go.)
- `apps/coco-js` has no test or build job; CI only parses `coco.js` (`node --check`) in the infra job.
- No Dependabot or CodeQL workflow in the repo (GitHub's own secret scanning and push protection are on); actions and `govulncheck` are
  not pinned to a commit.
