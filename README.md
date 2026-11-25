# koko: e-commerce platform for merchants

Admin dashboard for merchants selling in Egypt (Arabic, right-to-left, prices in ج.م).
Today only the dashboard exists, with sample data; the backend is planned.

## Start here

- `CLAUDE.md`: binding rules for working on the project and for the UI.
- `docs/07_CURRENT_STATE.md`: what is built, known gaps, next steps.
- `docs/00_WORKING_METHOD.md`: how to work and where each document fits.

## Layout

```
koko/
├── apps/
│   └── admin-dashboard/   Merchant dashboard (React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui)
├── docs/                  Working method, current state, architecture, requirements, schema, API, roadmap, quality
├── CLAUDE.md
└── README.md
```

## Run the dashboard

```
cd apps/admin-dashboard
npm install
npm run dev
```

Typecheck: `npx tsc --noEmit -p tsconfig.app.json`. Production build: `npm run build`.
