# koko: e-commerce platform for merchants in Egypt

Multi-tenant platform (Arabic, right-to-left, prices in ج.م): a merchant dashboard, one store for every
merchant, an order engine with WhatsApp confirmation and automatic wallet payment confirmation. Live at
`dashboard.kokoorders.online` and `kokoorders.online/store/<slug>`.

## Start here

- `CLAUDE.md`: binding rules for working on the project and for the UI (`AGENTS.md` for other tools).
- `docs/07_CURRENT_STATE.md`: what is live and built now, known gaps, next steps.
- `docs/00_WORKING_METHOD.md`: how to work and which document holds what.

## Layout

```
koko/
├── apps/
│   ├── admin-dashboard/   Merchant dashboard (React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui)
│   ├── storefront/        The platform store, one build for every merchant (React 19, Vite)
│   ├── landing/           koko intro page (static HTML)
│   └── koko-pay/          Android app that confirms wallet payments (Flutter)
├── services/
│   ├── api/               Go API (koko-api) and background worker (koko-worker), migrations
│   └── koko-done/         WhatsApp service (Go, whatsmeow)
├── deploy/                Server setup and deploy scripts
├── tools/                 Local test database, local API, code map launcher
├── docs/                  Rules, state, architecture, contracts, server, lifecycle
├── plans/handoffs/        Phase plans and session handoffs (history)
├── themes-bundle/         The bought store themes (source material for koko themes)
└── backups/               Copies of files before larger changes
```

## Run locally

```
bash tools/testdb.sh start          # PostgreSQL on 5433, Redis on 6380
bash tools/dev-api.sh               # API on 8080 (or the koko-api launch config)
npm --prefix apps/admin-dashboard run dev   # sample mode; set VITE_API_URL=/api/v1 for the API
```

Checks: dashboard `npx tsc --noEmit -p tsconfig.app.json` and `npm run build`; store
`npx tsc --noEmit` and `npm run build`; API `go vet ./...` and `go test -p 1 ./...` with
`TEST_DATABASE_URL` set. Details in `docs/07_CURRENT_STATE.md` section 7.

## GitHub

The repository `sameh-abdelsalam/koko` is public so other assistants can read it. `.gitignore` keeps
out `.access/`, env files, `node_modules`, builds, `.tools/`, the generated graph (except
`GRAPH_REPORT.md`) and the font files. `main` is protected; changes enter through pull requests
(`docs/12_AI_COLLABORATION.md`).
