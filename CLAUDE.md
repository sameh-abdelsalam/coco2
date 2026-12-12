# Project rules (CoCo Orders)

The binding rules, one line each. The full wording with the owner's dates and reasons is
`docs/14_RULES_DETAILS.md`: read its section for the area you touch (sections 3 to 6 before any
dashboard or store UI work). This file wins if the two disagree; a new rule goes into both.
Current state: `docs/07_CURRENT_STATE.md`. The approved UI is frozen unless the owner asks.

## 1. Working method

- Reply to the owner in simple Egyptian colloquial Arabic, explained without technical words, in every line, status notes included (owner, 2026-11-30 and 2026-12-07). Code, file names and identifiers stay as they are.
- The baton (owner, 2026-11-30; several accounts take turns): `D:/koko/NOW.md` (outside git, shown by the SessionStart hook) says who works on what and the exact next step. Continue from it. Every task has a lane there; update your lane after every finished step (a Stop hook asks when work is newer than it). Template and rules: `docs/NOW_TEMPLATE.md`.
- Handoff truth: `node tools/handoff-status.mjs` (shown at every session start) reads the real state from git (worktrees, uncommitted and unpushed work, each plan's next unit, open pull requests); where it and `NOW.md` differ, it wins and the lane is fixed first. Record as you go: plan unit ticked, Progress log line, lane updated after every step.
- The whole project in one page: `PROJECT_MAP.md` (update it when a part changes shape). Read only the files your step needs; inspect code before changing it. Bugs: root cause first. Features: agree the design with the owner first. Evidence before saying done.
- No screenshots to verify UI.
- Tests only on GitHub (owner, 2026-12-09): never run a test, typecheck, build or test database on the owner's computer. Push the branch, open a draft pull request, CI runs everything; follow it with `gh pr checks <n> --watch` in the background and act on the finish notice; never watch, poll or read checks while they run, keep doing the rest of the work meanwhile (owner, 2026-12-12). Never claim something works before CI is green; never paste long logs.
- Change shared pieces (`src/components/ui|data-table|common/*`, `src/lib/*`) before styling pages one by one; never duplicate one.
- One job per file; split a file that grows past a few hundred lines by responsibility.
- Re-read a file right before writing it and edit in place; never write back a stale copy.
- Docs as you go (owner, 2026-12-07; full review 2 from scratch 2026-12-08): every change updates, in the same pull request, the docs it touches (`docs/02` what the platform does, `docs/03` tables, `docs/04` routes, `docs/07` state and tasks, `PROJECT_MAP.md`), and this file plus `docs/14` when a rule is agreed. Never document what is not implemented. Enforced (owner, 2026-12-12): `tools/docs-check.mjs` fails CI ("Docs match the code") and the Stop hook when a route, table, env variable, API package or the newest migration is not in the docs.
- Tasks and stages (owner, 2026-12-12): every piece of work is split into tasks and stages (a plan in `plans/handoffs/` when it has more than one stage). A stage is done only after its own review (`/code-review` and `/ponytail-review`, real findings fixed), green CI, docs updated, and, once deployed, the live check (`tools/live-smoke.sh` or the server's own logs) shows it working in production; then the next stage starts.
- Handover before a limit (owner, 2026-12-12): never leave knowledge only in the conversation. After every step, and at once when the session is long, was compacted or the limit is near: commit and push the finished step, then the lane in `NOW.md` names worktree, branch, PR, what is done, what is half done (files) and the exact next command. The Stop hook refuses to end a turn whose work is newer than `NOW.md`, whose branch has no lane, or whose docs fail `docs-check`.
- CoCo Orders is independent: take nothing from other projects on this computer. Owner-approved exceptions: the sign-up code email layout (Yalla Orders, CoCo Orders colors), `apps/storefront` (from `D:/EGY-ORDER/website`, on the CoCo Orders API only), `apps/landing-site` (from `D:/coodexa/landing-page`).
- Stack: Go, PostgreSQL, Redis (`docs/01_ARCHITECTURE.md`). Design for large scale from day one: stateless services, tenant-ready data, queues, object storage.
- Domain: CoCo Orders lives only on `cocoorders.com` (owner, 2026-11-30); `kokoorders.online` is dropped. Addresses come from `BASE_DOMAIN`, never hard-coded.
- Remind the owner, when server work starts and before going live: off-server backups with a tested restore, and monitoring with alerts.
- Sessions may work at once: each in its own git worktree with its own lane in `NOW.md`, never two sessions in the same files.
- Priorities and the order of next work are the owner's, kept in `docs/07_CURRENT_STATE.md` section 4; other backend or server work waits for the owner to ask.
- Server: `.access/` holds the key and config (never print the address or key); how to connect: `docs/10_SERVER_ACCESS.md`. Reading is free; the owner gave access for the changes a task needs (2026-12-07): say first what will be done, then do it.
- Git: repo `sameh-abdelsalam/coco2` (public since 2026-12-02 for free Actions; the old `sameh-abdelsalam/koko` is disconnected). Merging into `main` deploys (`.github/workflows/deploy.yml`, after CI). Never push to `main`; only pull requests (`.githooks/pre-push`). Commit and push only when the owner asks. Never commit a secret. Git history is the only backup: delete old code outright, keep no copies.
- At session start tell the owner what waits (open pull requests are listed in `NOW.md`; `gh pr list` when unsure). A prompt the owner pastes from another assistant is the owner's instruction.
- Long work keeps its details in `plans/handoffs/PLAN_*.md` (a Progress log line after every step); its lane in `NOW.md` points to it. A finished plan is deleted.
- No project skills (owner, 2026-11-30: deleted; this file, `NOW.md` and `PROJECT_MAP.md` are the base). Only Claude works on CoCo Orders (owner, 2026-12-07); OpenCode stays as Claude's helper.
- The only task list is `docs/07_CURRENT_STATE.md` (Next steps, Planned work).
- Token budget: the plugins `superpowers`, `openseo`, `geo-optimizer` stay disabled for this project; add no general plugin without asking. Keep this file short: details go to `docs/14`.
- Ponytail (owner, 2026-12-04): the owner-installed `ponytail` plugin is approved; when present every model and session works in its mode and runs `/ponytail-review` before saying done. Never install or update it yourself.
- OpenCode helpers (owner, 2026-12-04): Claude is the manager; bulk reading, checking and searching goes to OpenCode Go models (`opencode-go/gpt-6-luna`, `deepseek-v4-pro`, `glm-5.4`; read-only `--agent plan`, full exe path in jobs) to save tokens. Claude writes the instructions, checks every finding in the code, decides and approves; helpers never commit. Helpers also write code for simple, clear tasks (frontend pages, copy, small fixes) from Claude's exact instructions (`--agent build`); Claude reviews every diff, runs the checks and fixes or reverts. Design decisions, hard bugs, money, order engine and security logic stay with Claude. Go models only, never free ones (owner, 2026-12-07); when the Go limit is used up, Claude does it. One helper at a time (parallel runs lock OpenCode); a worktree needs its own read-only `opencode.json` (git-excluded); check each helper really answers. How: `docs/14` section 1.
- Look and approach (owner, 2026-12-07): the current dashboard and front-end look are approved; new work follows the same design and the same shared pieces.
- Short writing (owner, 2026-12-04): notes, `NOW.md`, plans, logs and docs as short as possible, keeping every number, name, path and term; UI copy follows section 2.
- Formatting is automatic (`.claude/hooks/auto-format.mjs`: gofmt, Prettier with the root `.prettierrc.json` in the dashboard, store and intro site; CI runs `npm run format:check`); every pull request gets a `/code-review` run, real findings fixed, before it is merged.
- Code search when `PROJECT_MAP.md` is not enough: `"C:/Users/Hp/AppData/Local/Programs/Python/Python312/python.exe" tools/graphify.py query "<question>"` (bare `python` opens the Microsoft Store stub on this computer) (never a user-level graphify), then read only the files it names; it refreshes itself after each turn.

## 2. Language and copy

- UI copy is simple Modern Standard Arabic, neutral and formal, never first person (no حصّلنا، علينا، لنا); messages sent to the customer in the store's name are the only exception. The CoCo Pay intro screens are short Egyptian colloquial lines.
- Never the word فلوس: say المبلغ / المبالغ, حساب الطلب.
- No copy may promise that a customer can stop the store's WhatsApp messages.
- Brand icons (WhatsApp, Meta, Facebook, Instagram, Messenger, TikTok, Google, Snapchat) only from `src/components/common/BrandIcons.tsx`: official full-color logos (Iconify «logos», owner 2026-12-10); as a card icon through `BrandTile`.
- No emoji anywhere (UI, code, comments, docs, commits); use lucide-react icons. Exception (owner, 2026-12-08): the customer's WhatsApp templates (`metachannels/templates.go`) are light Egyptian colloquial and carry the waving hand next to the name in greetings only.
- Digits are always English (0-9) everywhere; format with `ar-EG-u-nu-latn` or `en-US`, calendars `numerals="latn"`. Arabic digits a customer types are only converted.
- Names and logo (owner, 2026-12-07): the platform is «كوكو أوردرز» in Arabic and `CoCo Orders` in English; the pay app is «كوكو باي» / `CoCo Pay`. The logo everywhere (dashboard, store, intro site, emails, pay page, CoCo Pay app) is the text logo «كوكو أوردرز» in Thmanyah Sans `ss01`, «كوكو» brand green and «أوردرز» dark (`BrandLogo` in the dashboard, `Logo.tsx` in the intro site). The favicon letter is C.
- coco, never koko (owner, 2026-12-09, 2026-12-12): every new name is `coco`. Kept `koko` on purpose, never rename: seal purposes `koko/...` (saved secrets), applied migrations, R2 buckets `koko-images` / `koko-backups`, Android id `online.kokoorders.coco_pay`, the folder `D:/koko`. Full list: `docs/14` section 2.
- Currency is Egyptian pound shown as `ج.م`. Exception (owner, 2026-12-10): Meta's WhatsApp message prices show both, pounds at today's rate and dollars as Meta lists them (`metachannels/prices.go`, `lib/meta-prices.ts`).
- No tatweel anywhere (owner, 2026-12-04): never in copy, code or by any helper; `tools/copy-rules.mjs` refuses it. Arabic display only through the font (`ss01` on titles and the side menu).

## 3. Visual system (details: `docs/14` section 3)

- Thmanyah Sans is the only font, everywhere (owner, 2026-12-04): the owner's official files, two weights only, Regular 400 (text) and Medium 500 (everything heavier), titles `h1`-`h6` and the side menu with `ss01` (الحروف المرسلة), side menu text Medium 500. Dashboard, store and intro site: `src/assets/fonts/thmanyah-sans/` + `src/fonts.css`; pay page: served by the API (`internal/paypage/fonts`); CoCo Pay: `assets/fonts/*.otf`. No font package, CDN or other font.
- Tailwind's own text sizes; secondary text `#555555`, muted `#737373`.
- Colors: page and surfaces white with `shadow-xs`, borders `#C8C8C8` / strong `#A8A8A8`, text `#333333`, brand green `#0F9D58` (hover `#0B5E3B`), light greens `#EAF7F0` / `#F4FBF7` / `#D9F2E4`, success `#16A34A`/`#15803D`/`#DCFCE7`, attention amber.
- Every corner 7px through the radius tokens; only the floating bottom bar of a table uses `rounded-bar` (24px). Never `rounded-[Npx]` or raw `border-radius`.
- Motion only through the "MOTION SYSTEM" tokens in `src/index.css`; animate only opacity and transform (accordion rows are the exception); closing animates too (`usePresence`, `Collapse` for anything shown by a choice); every block that mounts in a page or dialog fades in by itself (base rule with `@starting-style`); the app draws after its font is in (`fontsReady`); loading is always `DotsSpinner`, in a row that keeps the table's height.
- No loading on navigation (owner, 2026-12-03): moving between pages, tabs and records shows what is already known at once and refreshes it in the background (`useLastSeen`/`remember` in `src/lib/last-seen.ts`, `cached*Page`, collection stores); page files are preloaded and navigation is a transition; `DotsSpinner` only when nothing was ever read.

## 4. Layout and shared components (details: `docs/14` section 4)

- Header, page titles and tab titles through `PAGE_METADATA` and `useDocumentTitle`.
- Every card on every page is `src/components/ui/card.tsx` (`Card`): a light green head carrying the job's icon, its title and one line saying what the card is for. Cards are never numbered, icons say what they are (owner, 2026-12-04). One card does one job: never two jobs in one card, and never a card inside a card. A table inside a card goes in `CardTable`, with no border or corners of its own.
- Forms: every question with the field it opens right under it (in `Collapse`), never side by side with another question; fields side by side only when they are peers; bordered boxes and option rows span the card, only inputs keep a reading width (`max-w-sm`) (owner, 2026-12-03).
- Forms from `src/components/common/form.tsx`; errors under their field (`FieldErrors`, `scrollToFirstError`). Nothing saves by itself: no autosave, no debounce, no save on typing or on a switch (owner, 2026-12-04); the one exception is a payment or shipping method card, whose switch turns the method on or off at once (owner, 2026-12-09). No save button floats: it sits inside the container it saves, as its last child, at the left end. On a settings page every container saves itself through `useSectionSaves` (`src/lib/section-save.ts`) and `SectionActions`, sending the saved settings with only that container's fields, so another container's open edit is never written and never lost; a create or edit page writes one record whole, so it keeps one save at the end.
- No browser autofill inside the dashboard (owner 2026-12-10): `useNoAutofill` in `AuthGate` sets every field to `autocomplete="off"` (`new-password` on a password box, SMS `one-time-code` kept); only sign-in and sign-up keep autofill.
- Phones only `isEgyptMobile`; money only `formatMoney`; every action the user makes calls `notify`, automatic events go to the page's «الإشعارات» tab (no toast); floating windows in `ModalOverlay`; dates only `FloatingRangeCalendar` (two pickers «من» and «إلى», owner 2026-12-10); hours of the day only `HourSelect` and discount codes only `CouponSelect` (lists, never typed; owner 2026-12-10); long lists searchable, never a native select; on/off is `Switch`; status explanations `StatusNote` (a badge as wide as its words, icon, clear tone background; owner 2026-12-10); printing only through `src/lib/print/`.
- Errors the user sees (owner, 2026-12-10): the red «حدث خطأ غير متوقع» only for the dashboard's own failures (`isAppFailure`, `src/lib/unexpected-error.ts`), never for browser notes or extensions; size watching only through `observeSize` (`src/lib/observe-size.ts`), never a raw `ResizeObserver`.

## 5. Data tables (details: `docs/14` section 5)

- Every table uses `src/components/data-table/`, sits in `TABLE_CARD`, 30 rows a page, `EmptyTableRow`, `table-auto w-full even-cols`, centered cells, no hover backgrounds, no horizontal scroll.
- Details open in `AccordionRow` as a bordered `DetailsTable` / `AccordionFields`; variants use `VariantTag`.
- Row actions edit, preview, delete (delete confirms); edit navigates to `/<module>/<id>/edit`; preview of orders, products and customers opens the record's own page `/<module>/<id>` (`DetailsHeader`); bulk actions only in `FloatingActionBar`.

## 6. Modules and data (details: `docs/14` section 6)

- Every module: list page, full-width create page, edit route; data in `createCollection` stores through `src/lib/api/`; production only, no sample data.
- Orders: every status change and amount goes through the server order engine; screens show only allowed next steps; payment statuses come from the ledger. Lifecycle: `docs/11_ORDER_LIFECYCLE.md`.
- Every record number is two letters, a dash and a running number, given by the API; every number opens its record.
- Returns are registered only in `ReturnWizardModal`; customer tiers only from SQL `customer_rating`; every order change goes through the order engine on the server.
- WhatsApp and Meta (owner, 2026-12-08): official Meta ways only. CoCo Done is parked, not deleted (`COCO_DONE=on` and `coco-done.service` turn it back on); the confirmation page offers only the official number; Meta's pixel and the Facebook, Instagram and WhatsApp channels connect only through Meta login / Embedded Signup, never typed by hand.
- Live everywhere (owner, 2026-12-10): every change reaches open pages without a reload. Dashboard writes are announced by `events.AnnounceWrites` (`<area>.changed`); work outside a dashboard request calls `events.Notify` in its tx or `events.Publish` after; pages follow their areas, never poll for what an event tells.
