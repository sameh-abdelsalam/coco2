# koko project map

Phase 1 of `plans/handoffs/PLAN_master_quality_2026-11-30.md`. Counted from the code on 2026-11-30
(branch `main` at `e1fccf5`). This file is a map: the detailed truth stays in the docs it points to.

| Question | Where the full answer lives |
| --- | --- |
| Rules for working and for the UI | `CLAUDE.md` |
| What is live now, next steps | `docs/07_CURRENT_STATE.md` |
| Architecture and decisions (ADRs) | `docs/01_ARCHITECTURE.md` |
| Database tables | `docs/03_DATABASE_SCHEMA.md`, `services/api/migrations/` |
| API contracts | `docs/04_API_CONTRACTS.md` |
| Tests and quality | `docs/06_TESTING_AND_QUALITY.md` |
| Every dashboard file | `docs/08_PROJECT_STRUCTURE.md` |
| Server, deploy, backups | `docs/10_SERVER_ACCESS.md`, `deploy/` |
| Order lifecycle | `docs/11_ORDER_LIFECYCLE.md` |
| Developer guide (public API, webhooks, MCP) | `docs/15_DEVELOPER_GUIDE.md` |

## 1. Tree (code files, lines, test files)

| Part | Stack | Files | Lines | Test files | One line |
| --- | --- | --- | --- | --- | --- |
| `services/api` | Go 1.27, chi 5.5, pgx 5.13, go-redis 9.24, liquid 1.6, otp 1.5 | 244 | 33,241 | 70 | The API (`cmd/api`) and the background worker (`cmd/worker`), 37 internal packages, 41 migrations |
| `services/koko-done` | Go, whatsmeow | 10 | 1,013 | 1 | The WhatsApp service: sends messages, reads poll answers |
| `apps/admin-dashboard` | React 19.3, TypeScript 7.0, Vite 8.3, Tailwind 4, shadcn/Radix | 317 | 29,230 | 0 | The merchant dashboard |
| `apps/storefront` | React 19.0, TypeScript 5.8, Vite 6.2 | 63 | 6,541 | 0 | One store build for every merchant (from the owner's EGY-ORDER site) |
| `apps/landing-site` | React 19.0, Vite 6.2 | 19 | 1,084 | 0 | koko intro site (from the owner's Coodexa site) |
| `apps/koko-pay` | Flutter (Dart) | 29 | 3,639 | 5 | Android app that reads wallet SMS and confirms transfers |
| `apps/koko-js` | plain JS | 1 | 134 | 0 | `koko.js`: connects any website to a koko store with one line |
| `deploy/` | bash, systemd, nginx | 9 | | | Server setup, deploy per service, `ops/` backup, restore test, monitor |
| `tools/` | bash, python | 4 | | | Local test DB, local API, quiet test runner, code map launcher |
| `themes-bundle/` | Liquid/HTML | 144 themes | | | Bought themes, source for koko themes |
| `docs/`, `plans/` | Markdown | | | | Rules, state, plans and handoffs |

### API packages by size (Go lines)

orders 6,349 · storefront 3,533 · carriers 3,282 · auth 1,779 · ads 1,585 · managerauth 1,485 ·
integrations 1,426 · catalog 1,396 · domains 1,150 · returns 1,095 · storekeys 867 · themes 775 ·
platform 677 · customers 661 · webhooks 632 · whatsapp 605 · reports 577 · discounts 568 · carts 545 ·
mcp 408 · db 334 · team 318 · damaged 294 · collections 271 · paydevices 264 · events 260 · uploads 202 ·
settings 221 · config 186 · attention 123 · mail 124 · shipping 115 · notify 109 · paypage 106 ·
numbers 88 · importtemplates 75 · seo 301. No Go file is over 420 lines; the largest dashboard file is
`components/ui/sidebar.tsx` (723, shadcn primitive).

## 2. Entry points

| Entry | Start | Build / deploy |
| --- | --- | --- |
| API | `services/api/cmd/api/main.go` (chi router, about 250 routes, `/api/v1`) | `deploy/deploy-api.sh`, CI `deploy.yml` |
| Worker | `services/api/cmd/worker/main.go` (one loop on a ticker, see section 3) | same |
| WhatsApp | `services/koko-done` | `deploy/deploy-koko-done.sh` (manual) |
| Dashboard | `apps/admin-dashboard/src/main.tsx`, `npm run dev` | `npm run build`, CI |
| Store | `apps/storefront/src/main.tsx` | `deploy/deploy-storefront.sh`, CI |
| Intro site | `apps/landing-site` | CI |
| Local dev | `tools/testdb.sh`, `tools/dev-api.sh` | |
| CI | `.github/workflows/ci.yml` (Go API on PostgreSQL+Redis, koko-done, three web builds) | `deploy.yml` on merged PRs to `main` |

## 3. Request flow

Read line by line from `cmd/api/main.go` (lines 184-295):

```
Browser / store / phone --HTTPS--> nginx --> koko-api on 127.0.0.1 (chi)
  every request: RealIP -> Recoverer -> RequestLogger (no global CORS, no global rate limit)
  /healthz                      database and Redis ping
  pay page, ACME challenge, old-address 301 gate, robots/sitemaps   (no login)
  /api/v1 public: pay page, ad links and feed, theme spec, MCP, signup/password/login/logout,
                  carrier status pushes, store lookup by slug
  /api/v1/storefront/*          storekeys.CORS -> RequireStore (X-Store-Key + rate limit)
  /api/v1 signed in             RequireAuthWith: "Bearer <JWT>" or "Device <key>" (koko Pay phone)
     /auth/me, /auth/refresh, /events (live stream, Postgres LISTEN through events.Hub)
     /admin/*                   idempotency -> manager approval gate -> team permissions -> handlers
        owner-only group        employees, settings save, theme save, WhatsApp, message log, team,
                                store keys, domains, carriers, webhooks, AI tokens
  handler (internal/<area>) -> store (pgx SQL) -> PostgreSQL
```

Rate limits are called inside the handlers that need them (login 20 a minute per address, signup,
pay page, store lookup, storefront). Shutdown cancels every request context so live streams close.

Worker (`cmd/worker/main.go`), every `orders.SweepEvery` tick: order timers (transfers, reminders,
confirmation), ad events, webhooks, carrier status polling, WhatsApp delivery; once a minute:
abandoned carts and custom domains (DNS, Let's Encrypt). It also reads koko-done events continuously.

The dashboard never moves an order itself: every step goes to `internal/orders` (`CLAUDE.md`, Order flow).

## 4. Data, outside services, settings

- Database: PostgreSQL, 41 numbered migrations (`services/api/migrations`, embedded); numbering trigger
  `assign_number`; tables in `docs/03_DATABASE_SCHEMA.md`. Redis (in code: `platform/ratelimit`, `auth/signup.go`,
  `whatsapp/worker.go`): rate limits, sign-up codes, WhatsApp worker.
- Outside services: WhatsApp (koko-done), shipping companies (`internal/carriers`, Bosta adapter),
  ad platforms Meta/TikTok/Snap/GA4 (`internal/ads`), Cloudflare R2 images, SMTP mail, ACME
  certificates for merchant domains (`internal/domains`). Backups: `deploy/ops/koko-backup.sh` runs
  `pg_dump` and copies with rclone to the remote `koko-offsite` (set up on the server, kept 30 days);
  which cloud that remote points to is not in the repo.
- Environment (names only, values never in the repo): `APP_ENV APP_ADDR APP_SECRET DATABASE_URL
  REDIS_URL JWT_TTL PUBLIC_URL STORE_HOST PAY_URL SMTP_HOST SMTP_PORT MAIL_FROM MAIL_FROM_NAME
  R2_ENDPOINT R2_IMAGES_BUCKET R2_IMAGES_PUBLIC_URL R2_IMAGES_ACCESS_KEY_ID R2_IMAGES_SECRET_ACCESS_KEY
  WA_ADDR WA_TOKEN ACME_DIRECTORY ACME_EMAIL CERT_DIR`, read in `internal/config/config.go`.
- Sign-in and access (`internal/auth/handler.go`, `middleware.go`): sign-in is email and password,
  answered with a signed JWT (`JWT_TTL`) and renewed through `/auth/refresh`; a new store signs up
  with a code sent by email; password reset by code. koko Pay phones use a device key. Team
  permissions per area (`auth.RequirePermissions`), owner-only routes (`RequireRole("owner")`),
  manager approval by authenticator codes (`internal/managerauth`), stores by `X-Store-Key`.

## 5. Tests today

- Go: 70 test files in the API, most against a real local PostgreSQL (`tools/testdb.sh`), run in CI.
- Dashboard, store, intro site: typecheck and build only, no unit or end-to-end tests.
- koko Pay: `flutter analyze` and its own tests.
- Not measured yet: coverage percentage (phase 5).

## 6. Questions for the owner (found while mapping)

1. `README.md` still lists `apps/landing/` (static HTML) and misses `apps/landing-site` and `apps/koko-js`;
   it will be corrected in phase 4.
2. Answered (owner, 2026-11-30): add an automatic test tool to the dashboard (phase 5).
3. Answered (owner, 2026-11-30): no load test at all, local or live; phase 6 makes the code itself ready for heavy load, checked by reading it.
4. `فيديوهات/` (videos) sits in the repo root untracked; it should stay out of git.
