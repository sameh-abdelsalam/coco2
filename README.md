# coco: e-commerce platform for merchants in Egypt

Multi-tenant platform (Arabic, right-to-left, prices in ج.م): a merchant dashboard, one store for every
merchant, an order engine with WhatsApp confirmation and automatic wallet payment confirmation. Live at
`dashboard.cocoorders.com`; each store lives on `<slug>.cocoorders.com` or its own domain.

## Start here

- `CLAUDE.md`: binding rules for working on the project and for the UI.
- `docs/07_CURRENT_STATE.md`: what is live and built now, known gaps, next steps.
- `PROJECT_MAP.md`: the whole project in one page, and which document holds what.
- `docs/18_USER_JOURNEYS.md`: what the customer, the merchant, a team member and the platform admin do, start to end.

## Layout

```
coco/
├── apps/
│   ├── admin-dashboard/   Merchant dashboard (React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui)
│   ├── storefront/        The platform store, one build for every merchant (React 19, Vite)
│   ├── landing-site/      Intro site at cocoorders.com (React, Vite)
│   ├── coco-pay/          Phone app that confirms wallet payments (Flutter, Android and iOS)
│   └── coco-js/           coco.js: connects any website to a CoCo Orders store
├── services/
│   ├── api/               Go API (coco-api) and background worker (coco-worker), migrations
│   └── coco-done/         WhatsApp service (Go, whatsmeow)
├── deploy/                Server setup and deploy scripts
├── tools/                 Local test database, local API, code map launcher
├── docs/                  Rules, state, architecture, contracts, server, lifecycle
├── e2e/                  End-to-end tests (Playwright) run on every pull request
├── plans/handoffs/        Long plans with a progress log (deleted when finished)
```

## Run locally

```
bash tools/testdb.sh start          # PostgreSQL on 5433, Redis on 6380
bash tools/dev-api.sh               # API on 8080 (or the coco-api launch config)
npm --prefix apps/admin-dashboard run dev   # dashboard on the local API (proxied /api/v1)
```

Checks: dashboard `npx tsc --noEmit -p tsconfig.app.json` and `npm run build`; store
`npx tsc --noEmit` and `npm run build`; API `go vet ./...` and `go test -p 1 ./...` with
`TEST_DATABASE_URL` set. Details in `docs/07_CURRENT_STATE.md` section 2.

## GitHub

The repository is `sameh-abdelsalam/coco2`, public since 2026-12-02 so CI minutes are free (the old
private `sameh-abdelsalam/koko` is disconnected). `.gitignore` keeps
out `.access/`, env files, `node_modules`, builds, `.tools/`, the generated graph (except
`GRAPH_REPORT.md`). Everything else is in git, the font files too: Thmanyah Sans in each web app's `src/assets/fonts/`,
the pay page's in `services/api/internal/paypage/fonts`, CoCo Pay's in `apps/coco-pay/assets/fonts`. Changes enter `main` only through pull requests (`.githooks/pre-push`).
