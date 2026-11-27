# Handoff: koko live on the server (2026-11-26)

> **Status (checked 2026-11-27):** History. Replaced by `HANDOFF_storefront-s3-rewire_2026-11-26.md` and then by `docs/07_CURRENT_STATE.md`.

The owner is switching to another account. This file is the starting point for the next session.
Read `CLAUDE.md`, `AGENTS.md`, `docs/14_WORK_BOARD.md` and `docs/07_CURRENT_STATE.md` first.
Reply to the owner in Arabic.

## Where things stand

- Branch `local/backend`, pushed to GitHub, pull request #7 open into `main` (not merged; GitHub shows
  no CI checks on it). Last commit at the time of writing: `97196d5`.
- Production server runs release `b643818` (the running commit is in `/opt/koko/RELEASE`):
  - Dashboard: https://dashboard.kokoorders.online (API mode, `VITE_API_URL=/api/v1`).
  - API behind nginx at `/api/v1`, health at `/healthz`. Migrations ran up to `0014_whatsapp_poll`.
  - `koko-api`, `koko-worker` and `koko-done` run as systemd services.
- Deploy: `bash deploy/deploy-api.sh [commit]` from `D:/koko` in Git Bash. It builds the API, worker
  and dashboard from one commit in a clean copy (uncommitted work is never shipped; font files are
  copied in because git ignores them), uploads, keeps the previous release as `.old` / `dashboard.old`,
  restarts and runs a health check. The API runs migrations itself on start.
- The owner approved deploying to production on 2026-11-26. Every later server change still needs
  the owner's yes (`docs/10_SERVER_ACCESS.md`).

## Done this session

1. First production release and the deploy script (`deploy/deploy-api.sh`).
2. Fixed: Git Bash turned `VITE_API_URL=/api/v1` into `C:/Program Files/Git/api/v1`; the script now
   writes it to `.env.production.local` and stops if a Windows path ends up in the build.
3. Sign-up by email code (`internal/auth/signup.go`, `internal/mail`, `code_email.go`,
   `SignUpPage.tsx`): `POST /auth/signup/start` and `/verify`, 6 digits, 10 minutes, 5 tries, limits
   per client and per email, sent through the server's Postfix with DKIM. The old open
   `/auth/register` is removed (404). The email layout follows the Yalla Orders email (owner-approved
   exception, recorded in `CLAUDE.md`). `middleware.RealIP` added so limits count per client.
4. O8 part 2: every page now loads and saves through the API in API mode (categories, products,
   customers, discount codes, damaged goods, returns, collections, abandoned carts, payment and
   shipping apps, settings). New routes `/admin/settings` (save is owner only) and `/admin/carts`.
   After every order step or live event the other lists are read again (`src/lib/api/sync.ts`).
   Sample-data mode (no `VITE_API_URL`) is unchanged.
5. Manager approval by authenticator codes (built by a side session): `internal/managerauth`,
   migrations `0012` and `0013`, wired in `cmd/api/main.go`, and the dashboard screens (shared
   approval window `ApprovalPrompt`, Settings > موافقة المدير with QR linking and audit log). Live in `7ea31d9`.

## Open work, in order

0. WhatsApp: the link screen is live (Settings > تأكيد الطلبات: live QR from Koko Done, status with the
   number and queued messages, unlink). Next: the owner scans with a real number, then send a test order and
   check the confirmation message, the poll, and the answer after a vote or a typed 1/2/3. Messages are
   templates (Settings > تأكيد الطلبات, defaults in `orders/messages.go` and `order-flow/messages.ts`, keep
   both and Koko Done's `defaultPollOptions` in step). Real buttons need the official Cloud API (later). Cart recovery messages are not sent by the
   server yet (no store front writes carts).

1. Manager approval dashboard screens: done by the side session (commit `7ea31d9`) and live. Not tried in a browser yet: check linking with a QR code, the code window for an employee delete, and the audit log in Settings > موافقة المدير.
2. Order page: the carrier picked before shipping and the "label printed" log line are still local
   only.
3. Cart recovery message settings (`recoverySettingsStore`) are still local only (lost on refresh).
4. Off-server backups with a tested restore, and monitoring with alerts. The owner deferred them;
   remind them before real orders start.
5. The owner's deferred items: repo private, instinct read-only, automatic deploy from the repo.
6. Merge PR #7 into `main` when the owner agrees.

## Checks to run before saying "done"

- In `services/api`: `gofmt -l .` prints nothing, `go build ./...`, `go vet ./...`, and
  `TEST_DATABASE_URL="postgres://koko@localhost:5433/koko_test?sslmode=disable" go test -count=1 -p 1 ./...`
  (start the database with `bash tools/testdb.sh start`; if tests fail with connection errors, stop and
  start it again).
- In `apps/admin-dashboard`: `npx tsc --noEmit -p tsconfig.app.json` and `npm run build`.
- Last full run on 2026-11-26 (commit `7ea31d9`): all Go packages pass, tsc and build pass.

## Notes

- `python` on this machine opens the Microsoft Store; use `node` for small file edits in scripts.
- Two sessions share `D:/koko`. Commit only your own files (`git add <paths>`), never `git add -A`.
- Untracked `themes-bundle/`, `themes-bundle.zip` and `backups/` are not from this session; leave them.
