# Project rules (koko)

This file is the single source of truth for how to work in this repository and how the
admin dashboard must look and behave. The current state of the product is described in
`docs/07_CURRENT_STATE.md`. The approved UI is frozen: do not change the look or behavior of
existing screens unless the user asks for it.

## 1. Working method

- Always reply to the user in Arabic. Code, file names and identifiers stay as they are.
- Read this file and `docs/07_CURRENT_STATE.md` before working. Inspect the code before changing it. Where every file lives and how to add a page or module: `docs/08_PROJECT_STRUCTURE.md`.
- Do not take screenshots to verify UI work (saves tokens). Implement, run the typecheck, and let the user check visually.
- Verify with `npx tsc --noEmit -p tsconfig.app.json` inside `apps/admin-dashboard` (and `npm run build` for larger changes). Never claim something works without running it.
- Change shared components (`src/components/ui/*`, `src/components/data-table/*`, `src/components/common/*`, `src/lib/*`) before styling pages one by one. Never duplicate an existing shared component.
- One job per file: split a file that grows past a few hundred lines by responsibility (statuses and options in a `*-config`/`*-statuses` file or the store, pure logic in `.ts` functions, state in a `use-*` hook, markup in small components), as the orders, products and tracking folders do.
- Re-read a file right before writing it, and edit in place. Never write back a stale copy of a whole file (other sessions may have changed it).
- After a meaningful change, update `docs/07_CURRENT_STATE.md` and, when a new rule is agreed with the user, this file. Never document something that is not implemented.
- koko is independent: never take code, decisions or conventions from any other project on this computer (for example `D:Yalla Orders`). One exception approved by the owner (2026-11-26): the layout and wording of the sign-up code email (`services/api/internal/auth/code_email.go`) follow the Yalla Orders email, in koko colors. A second exception (owner, 2026-11-26): the owner's own store `D:/EGY-ORDER/website` was copied into `apps/storefront` and is koko's main store; it is rewired to the koko storefront API (`plans/handoffs/PLAN_storefront_2026-11-26.md`, S3), never to its old PocketBase backend. A third exception (owner, 2026-11-26): the 144 themes in `themes-bundle/` were bought with permission to use them as koko store themes; they are built as themes on the koko storefront API. The stack is the one recorded in `docs/01_ARCHITECTURE.md` (backend Go, PostgreSQL, Redis).
- Scale principle: everything is designed for large scale from day one, so growth only needs more servers, never a rewrite (stateless services, tenant-ready data, background queues, object storage, clear module boundaries). See "Scale principle" in `docs/01_ARCHITECTURE.md`.
- Remind the owner, as soon as backend or server work starts and again before going live: off-server backups with a tested restore, and basic monitoring with alerts. These are required even on a single server (see "Starting on one server" in `docs/01_ARCHITECTURE.md`).
- Two sessions may work here at once (Claude Code and another model). `docs/14_WORK_BOARD.md` says who does what and which files are claimed: read it first, claim before editing, update it when a task starts or ends. Until the owner says otherwise, work locally (branch `local/backend`) and push to GitHub only at the end.
- Priorities: order management (frontend and backend) is done and live since 2026-11-26; the stores follow `plans/handoffs/PLAN_storefront_2026-11-26.md`. The next priority is the owner's call; other backend or server work waits for the owner to ask.
- Server access: `.access/` holds the SSH key and config (private, never print the address or key). How to connect and the rules: `docs/10_SERVER_ACCESS.md`. Any change on the server needs the owner's yes.
- The project is a git repository pushed to GitHub (`sameh-abdelsalam/koko`, private since 2026-11-27 by the owner's choice; no other assistant has access). Merging into `main` ships it: `.github/workflows/deploy.yml` deploys after CI passes on `main` (Koko Done stays a manual deploy). The free plan has no branch protection on a private repository, so `main` is guarded two ways (owner, 2026-11-27): the `.githooks/pre-push` hook refuses a direct push to `main` (enable per clone with `git config core.hooksPath .githooks`), and the deploy ships only commits that came from a merged pull request. `.gitignore` keeps out `.access/`, env files and builds; never commit a secret. Commit and push only when the owner asks. Git history is the only backup (owner, 2026-11-27): there is no `backups/` folder and no copies of old files are kept in the tree; delete old code outright once it is committed.
- instinct (the owner's assistant) no longer reads the repository since it became private (owner, 2026-11-27); a prompt the owner pastes into the Claude Code chat is still the owner's instruction. Claude Code builds, pushes and merges through pull requests (never a direct push to `main`). At session start, check `gh pr list` and tell the owner what is waiting. Workflow: `docs/12_AI_COLLABORATION.md`.
- Skills run automatically: a SessionStart hook (`.claude/hooks/session-start.mjs`) tells every session when to use each skill, and reminds it to run `handoff` after a compaction.
- Task list: `docs/07_CURRENT_STATE.md` (Next steps and Planned work) is the only task list. When backend work starts, update `02_REQUIREMENTS.md`, `03_DATABASE_SCHEMA.md` and `04_API_CONTRACTS.md` from the real dashboard modules with the `doc-coauthoring` skill, then write the phased backend plan with `handoffplan`.
- Other AI tools: `AGENTS.md` makes every other model or tool (Codex, Gemini, Cursor, Copilot, Windsurf) follow this file and the same skills. `GEMINI.md`, `.cursor/rules/koko.mdc`, `.github/copilot-instructions.md` and `.windsurfrules` only point to it. New rules go here, never into those files.
- Project skills live in `.claude/skills/`: `code-craft` (the working procedure for any code change; use it), `handoff` and `handoffplan` (save a session handoff or a phased plan in `plans/handoffs/` when a session gets long), and `doc-coauthoring` (writing specs, proposals and other documents with the owner).
- Token budget: the general plugins `superpowers`, `openseo` and `geo-optimizer` are disabled for this project in `.claude/settings.json` (they load many skills into every session). Their useful parts (root cause first for bugs, agree on a design before a feature, evidence before "done") are part of `code-craft`. Do not re-enable them or add other general plugins without asking the owner.
- Code map: Graphify is installed locally in `.tools/graphify/python` and must always run through `python tools/graphify.py`, never through a user-level executable. Before searching for where something lives, run `python tools/graphify.py query "<question>"` or `python tools/graphify.py explain "<name>"` and read only the files it names. The map refreshes itself after every turn that changed code (Stop hook in `.claude/settings.json`); run `python tools/graphify.py update .` by hand only if needed. The launcher does not change Graphify skills installed for other tools. Output is preserved in `graphify-out/` (`GRAPH_REPORT.md`, `graph.html`); `.graphifyignore` keeps dependencies, builds, fonts and images out.

## 2. Language and copy

- UI copy is simple, clear Modern Standard Arabic (not colloquial, not complicated).
- Customers cannot stop the store's WhatsApp messages (owner, 2026-11-27): there is no «إيقاف»/stop reply, and no copy may promise one.
- Statuses, labels and messages use neutral formal Arabic, never the first person (no حصّلنا، رددنا، علينا، لنا، بيننا، إلينا): write تم التحصيل من العميل، تم رد المبلغ للعميل، مبلغ مستحق للعميل. Messages sent to the customer in the store's name are the only exception.
- One exception (owner, 2026-11-26): the koko Pay app's intro screens (`apps/koko-pay/lib/onboarding/`) are short marketing lines in Egyptian colloquial.
- Never use the word فلوس in the UI. Say المبلغ / المبالغ (for example: رد المبلغ للعميل، حالة المبالغ), and حساب الطلب for an order's money record.
- WhatsApp is always shown with the official icon `SiWhatsapp` from `react-icons/si` (brand green `#25D366` on light backgrounds), never a generic chat icon.
- Never use emoji anywhere: UI text, labels, code, comments, docs, or commit messages. Use lucide-react icons in the UI instead.
- Digits are always English (0-9), never Arabic-Indic (٠-٩), anywhere and forever (owner, 2026-11-28): dashboard, store, pages, emails, WhatsApp messages, koko Pay. Format dates and numbers with `ar-EG-u-nu-latn` (Arabic month names, English digits) or `en-US`, never plain `ar-EG` or a call with no locale; calendars use `numerals="latn"`. Arabic digits a customer types are only read and turned into English ones (`lib/phone.ts`, `customers.NormalizePhone`, WhatsApp replies), never shown.
- Currency is Egyptian pound, displayed as `ج.م` (never SAR or other currencies).
- No tatweel (ـ) anywhere (owner, 2026-11-27): not in the dashboard, the store, the intro page, emails, messages or the koko Pay app, and never typed by hand (write بمبلغ، بأحد الأرقام instead of بـ). The automatic tatweel (`src/lib/tatweel.ts`, `data-tatweel`, `data-no-tatweel`) was removed. In the koko Pay app `tatweel()` and `KText` stay as names but show text as is.

## 3. Visual system

All paths below are inside `apps/admin-dashboard/`.

- Font (owner, 2026-11-27, licence confirmed): Vodafone is the only font of koko, for Arabic, English and digits, everywhere: dashboard (`--app-font` in `src/index.css`), store, intro and privacy pages, payment page, sign-up code email and the koko Pay app (plain TTF in `apps/koko-pay/assets/fonts/`). The files are git-ignored (`public/fonts/vodafone/` in the dashboard, `public/fonts/` in the store; the Arabic file for Arabic letters, the English file for Latin letters and digits). Nothing is ever bold (owner, 2026-11-27): one regular weight, `font-weight: 400` and `font-synthesis: none` set globally, so `font-bold` and similar classes have no effect; hierarchy comes from size and color. No other font may be added (Thmanyah and the rest were deleted).
- Text sizes are Tailwind's own (the owner tried bigger ones on 2026-11-28 and asked for the original sizes back). Secondary text `#555555`, muted text `#737373` (never lighter on white).
- Colors (owner, 2026-11-28, the colors of web.vodafone.com.eg: neutral greys, Vodafone red): page background (behind the cards) white `#FFFFFF` (owner, 2026-11-28), surfaces `#FFFFFF` set apart by a clear shadow (`shadow-xs`, defined once in `index.css`), secondary surface `#F2F2F2`, subtle surface `#F8F8F8`, borders `#C8C8C8` (clearly visible on white, owner 2026-11-28; white buttons use the strong border `#A8A8A8` so they read as buttons, delete buttons `border-rose-300 text-rose-700`), strong borders `#A8A8A8`, text `#333333`, secondary text `#555555`, muted text `#737373`, brand red `#E60000` (hover and red text `#BD0000`). Red is only for accents: primary buttons, the chosen item, the red line of an open row, important icons and red text. Light backgrounds are never red (owner, 2026-11-28: content reads badly on them): chosen and highlighted backgrounds use `#F2F2F2`, open accordion rows `#F8F8F8` with the red line, light hovers `#EBEBEB`. Success statuses (paid, delivered, active, in stock, recovered...) keep their own green: `#16A34A` solid, `#15803D` text, `#DCFCE7` background; never use the brand red for success.
- Scrolling: no page bounce and no visible scrollbars (set in `src/index.css`).
- Page spacing: the content wrapper in `App.tsx` uses `px-1.5 sm:px-2 py-3 space-y-3`.

### Radius

Radius tokens are defined once in the `@theme` block (RADIUS SYSTEM) of `src/index.css`. Use only these utilities; never write `rounded-[Npx]` or raw `border-radius` values (the only exception is the orders table container, see section 5).

| Utility | Value | Use for |
| --- | --- | --- |
| `rounded-surface` | 22px | Large surfaces: primary cards, main sections, filter bars, dialogs and modals, the floating table action bar |
| `rounded-container` | 14px | Search fields, dropdown and popover content, tooltips, panels nested inside a surface |
| `rounded-control` | 12px | Standard buttons, filter chips, inputs, selects, tabs, compact controls |
| `rounded-icon` | 10px | Small icon containers and icon-only buttons (about 24-40px), calendar day cells, menu items |
| `rounded-badge` | 8px | Badges, status pills, counters, checkboxes |

- Pick by size and hierarchy: never put `rounded-surface` on a small element. Nested elements step down from the parent.
- `rounded-full` is only for true circles (avatars, dots, switches).

### Motion

All motion tokens and utilities live in the "MOTION SYSTEM" section of `src/index.css`. Never hand-write durations, easings or keyframes in components, and never add an animation library without a clear reason.

- Animate only `opacity` and `transform`. Color/shadow transitions are allowed only through `motion-micro`. One exception (owner, 2026-11-28): every table accordion row opens and closes smoothly and fast through `AccordionRow` (`src/components/data-table/accordion-row.tsx`, `motion-accordion`: height and opacity together, 180 ms open, 140 ms close, the last content kept while closing). Never render a details row with `{open && <tr>}`.
- Utilities: `motion-page` (route wrapper in `App.tsx`, keyed by page; do not add another page-level entrance), `motion-enter` / `motion-stagger` (one per section or block, never on every element), `motion-overlay` (Radix popover, dropdown, tooltip, dialog content), `motion-backdrop` and `motion-dialog` (non-Radix modals), `motion-sheet` (sheets and drawers), `motion-micro` and `motion-press` (buttons, links, inputs, row hover), `motion-row` (table rows).
- Closing must animate too: non-Radix dialogs use `usePresence` from `src/hooks/use-presence.ts`. Never use `if (!open) return null` directly on a dialog.
- Content must never change while a dialog closes. Pass the data itself to `usePresence` (`usePresence(item)` or `usePresence(open ? content : null)`) and render from `presence.value`, which keeps the last open content during the fade. Buttons are disabled while closing. `ConfirmDialog` already does this for every confirmation.
- The `animate-in`, `fade-in-*`, `zoom-in-*`, `slide-in-from-*` classes have no plugin behind them. Do not use them.
- Every button loading state uses `DotsSpinner` (`src/components/ui/dots-spinner.tsx`: dots on a circle lighting up in turn, `motion-dot` in the motion system). Never use `Loader2`, `animate-spin` or a spinning icon.
- `prefers-reduced-motion` is handled centrally; new motion must go through the tokens.

## 4. Layout and shared components

- Global header (`src/components/layout/AppHeader.tsx`): page title and description on the right; the global search box is always shown next to the notifications button on the left. Sub-pages (for example `orders/new`) set `backTo` in `PAGE_METADATA` (`src/lib/page-metadata.ts`), which shows a back button at the start of the header. Pages are rendered by `src/components/layout/PageContent.tsx`; `App.tsx` is only the shell.
- Forms (create and edit pages, settings) are built from `src/components/common/form.tsx`: `Step`, `Field`, `UnitInput`, `Chips`, `FieldError`, `FormActions`, `RecordNotFound` and the classes `inputCls`, `textareaCls`, `smallInputCls`, `addRowBtnCls`. Never define a local copy. Settings cards use `SettingsCard`; status labels with an icon use `StatusPill`; copy buttons use `CopyField` or `useCopyToClipboard`.
- Form errors are shown under their own field, never as a list at the top: validation returns `FieldErrors` (one message per field key), fields take `error={errors.key}`, and anything that is not a `Field` (lists, pickers, rows) renders `<FieldError message={...} />` right under it. A failed save calls `scrollToFirstError()`.
- Phone numbers are checked only with `isEgyptMobile` from `src/lib/phone.ts` (11 digits starting with 010, 011, 012 or 015) and every wrong number shows `PHONE_ERROR`.
- Money is formatted only with `formatMoney` and `CURRENCY` from `src/lib/money.ts`; image limits come from `src/lib/images.ts`.
- Every event tells the user with a notification from `notify` (`src/lib/notify.ts`), shown by the one `Toaster` (bottom left, brand red, white content). A new action, save, status change, error or automatic event must call `notify` (or go through a shared piece that already does: `scrollToFirstError`, `ConfirmDialog`, `exportToCsv`, `useCopyToClipboard`). Never build another toast or alert banner, never use `alert()`. Field errors still show under their field; the notification only summarizes them.
- Floating windows (modal, dialog, confirm) are always wrapped in `ModalOverlay` (`src/components/ui/modal-overlay.tsx`): rendered into `document.body`, centered on the screen, blur over the whole screen, page scrolling locked while open. Mount it only while the window is shown.
- Date pickers always use the shared floating calendar `FloatingRangeCalendar` (`src/components/ui/floating-range-calendar.tsx`); preset chips (today, last 7 days) sit next to it as in the abandoned carts summary. Never render `<Calendar>` inline in a page and never use native `<input type="date">`. The selected range is solid red at its ends and light grey in between.
- Choosing from a long list (governorate, product) uses a searchable input with a floating list below it, not a native `<select>`. A card that holds an open list sits above the cards after it (`relative z-*` on the card), so the list is never hidden.
- Pages use the full content width; do not center them in a narrow `max-w-*` column.
- On/off choices (variants, publishing) use the shared `Switch` (`src/components/ui/switch.tsx`).
- Filter panels start closed every time a page opens, and close on an outside click unless one of their filters is applied.

## 5. Data tables

- Every data table uses the shared smart-table system in `src/components/data-table/`: `useRowSelection` (row and page select-all with indeterminate state), `useActiveFilters` (defaults such as the "today" period never count), `useRowAccordion` (the one open details panel), `DataTableToolbar` (first card after the page heading: search on the right, primary create button on the left), `FloatingActionBar`, `ConfirmDialog`, `ActionResultDialog` and `exportToCsv`.
- Container: regular white card, `bg-white border border-[#C8C8C8] shadow-xs overflow-hidden` with a 5px radius (`rounded-[5px]`, a user-requested exception to the radius tokens). Grey header row (`bg-[#F2F2F2]`) with a bottom border, rows divided by `divide-y`.
- Columns are content-sized with `table-auto w-full` and no fixed widths (`w-[Npx]`, `table-fixed`, `min-w-*`). No horizontal scrolling: the whole table must fit on screen, so headers and long status texts may wrap to two lines. All cell content is centered.
- No hover background anywhere inside a table body (rows, cells, accordion toggles, row buttons, accordion contents): hovering never paints a background.
- Status cells (payment, delivery) show colored text without a badge and reserve the width of the longest possible status (`StableBadge`), so changing a status never resizes the table. Payment and delivery status texts never wrap to a second line (owner, 2026-11-28): they use `StableBadge singleLine`, one line in smaller text.
- Accordions: clicking a cell with a chevron (customer, delivery rate, products, payment status, delivery status) opens one details row under the order. Only one accordion per order is open at a time. The open order and its details row are highlighted light grey with a red line on the right. Details content is centered and wrapped in `<div className="w-0 min-w-full">` so opening it never changes column widths. Details are laid out as labels on top and values below, without an inner table.
- A product variant shown in any accordion or preview uses `VariantTag` (`src/components/data-table/variant-tag.tsx`): the main variant as a red pill and each sub variant as a white pill, so a variant is always recognizable.
- Label/value details inside an accordion always use `AccordionFields` (`src/components/data-table/accordion-fields.tsx`): all labels in one row, one straight divider across the full width under them (`border-b border-[#E60000]/30` with even spacing), then the values in the same columns. List accordions (products, variants) put the same divider under their header row, and separate rows with `border-b border-[#E60000]/15 last:border-b-0`.
- Status change accordions list every status as a button; the selected one is filled with the status color and white text, without colored borders.
- Status and next-step bars inside table accordions are inline: the text on the right and the buttons beside it (`StatusChanger inline`, `OrderActionsBar inline`).
- Row actions are edit, preview and delete (preview may be skipped when the accordion already shows everything, as in discount codes). Delete always asks for confirmation.
- Edit never opens a dialog: it navigates to `/<module>/<id>/edit`, which is the same component as the create page with an `editId` prop, filled with the record's data. The one exception is return cases, which are edited in their floating window (see Returns below).
- No permanent bulk-action buttons in toolbars. Bulk actions are `TableAction` entries passed to `FloatingActionBar`. The bar has one style in every state (rows selected or only filters active): solid brand red with a 2px dark border (`#333333`) and a dark drop shadow (never a colored glow), and every button and counter is white with dark text (`#333333`). The buttons sit side by side at the start (right); one close button at the end (left) clears both the selection and the filters. Its buttons and counters use `rounded-surface`, the same radius as the bar (an owner-requested exception to the radius rule). Bulk delete always goes through `ConfirmDialog` showing the count. Export labels say whether they cover the selected rows or all filtered results.

## 6. Modules and data

- Every module has a list page, a separate full-width create page and the edit route above, built as copies of the existing modules (orders, products, categories, customers, discount codes). New modules follow the same structure.
- Data is held in stores made with `createCollection` (`src/lib/collection.ts`) and read with `useCollection`; in API mode they are filled and saved through `src/lib/api/` (`sync.ts`), otherwise they hold the sample data. Pages never keep their own copy of the data in `useState`.
- Payment and shipping methods are not tables: they are app-store cards (shared `AppStorePage`) with install, settings and uninstall, built on `integrationsStore`. Progress animations use `transform` only.
- List pages build on `src/components/common/ModulePage.tsx` (`FiltersCard`, `StatusTabs`, `TablePagination`, `AccordionCell`, `rowClass`, `DETAILS_ROW`, `Stat`) and `StatusChanger`, never on copied markup. `FiltersCard` filters accept `defaultValue`, `valueLabel`, `panelLabel`, `renderPanel` and `className` for special cases such as the orders period filter.
- Categories come only from `categoriesStore`; renaming or deleting a category updates its products.

### Orders

- Payment statuses are defined only in `src/lib/payment-status.ts` (8 statuses: الدفع عند الاستلام (id `unpaid`: nothing paid yet)، في انتظار التحويل من المتجر، جارٍ التحقق من تحويل المتجر، مدفوع جزئيًا، مدفوع بالكامل، تم التحصيل عبر المندوب، فشل الدفع من المتجر، تم استرداد المبلغ للعميل). They are never picked by hand: `withDerived` (`src/lib/order-flow/derive.ts`) computes them from the order's money ledger.
- Delivery statuses are `DeliveryStatusId` in `src/types/index.ts`, labelled and colored in `src/components/orders/order-statuses.ts`. `deliveryStatus` (the id) is the one source; `deliveryStatusLabel` is derived. The tabs "needs action" and "waiting for transfer" and every counter are computed from the orders, never typed by hand.
- The full order lifecycle agreed with the owner (statuses, payment, refusal, return, exchange and loss windows, carrier pricing and billing) is `docs/11_ORDER_LIFECYCLE.md`. The shown status is `orderStatusView` (`order-statuses.ts`): confirmed and cancelled split by `confirmedBy` / `cancelledBy` (manual or auto). There is no postponed and no failed-delivery status. The deposit is always called الدفع الجزئي in the UI.

### Numbering (one system for every record)

- Agreed with the owner (2026-11-26): every record has a number made of two letters, a dash and a running number per store, never "#": OR orders (OR-10401), CU customers, RF refusal / RT return / EX exchange cases, DM damaged goods, CL remittances, TR transfers read by koko Pay, SH shipping companies, PR products, CA categories, DC discount codes, AC abandoned carts, EM employees, DV koko Pay phones. Small lists start at 101, others at 1001.
- The API gives every number (database trigger `assign_number` and `op_counters`, migrations `0020` and `0021`; CL and TR through `internal/numbers`); the dashboard never makes one. A new kind of record gets its own two letters here first.
- Every number shown opens its record: `OrderLink` and `RecordNo` (`src/components/data-table/record-no.tsx`), list pages read `?q=<number>` (`urlSearch`), and the header search opens any number (`src/lib/record-numbers.ts`).

### Order flow (no room for error)

- Every status change and every amount goes through the engine in `src/lib/order-flow/`: `rules.ts` (which action is allowed in which status, what blocks it, which needs a manager's approval, why an order needs action), `engine.ts` (the only code that moves an order; keeps the money ledger, the stock, the collections page and the customer record in step), `ledger.ts` (money summary and payment status), `stock.ts`, `confirmation.ts` (WhatsApp, phone and trusted-customer confirmation), `transfers.ts` (wallet transfers matched by transaction number and exact amount, and their waiting time), `payment-options.ts` (installed payment and shipping apps, prices, fees, deposits).
- Screens never offer a list of statuses to click. They show only the allowed next steps (`OrderActionsBar`), each opening its floating window (`OrderActionDialog`) that asks what the step needs; refusal, return and exchange open the return window. Money is shown from the ledger (`OrderMoneyPanel`) and changed only through money actions.
- Payment is cash on delivery, a full wallet transfer, or a transferred deposit with the rest on delivery. An order waiting for a transfer is not confirmed or prepared; when the waiting time passes it becomes "فشل الدفع" with actions (remind, switch to cash on delivery, confirm by hand, cancel). A screenshot alone never confirms a transfer.
- Working assumption agreed with the owner (2026-11-25): the product launches only once automatic payment confirmation (wallet transfers matched automatically) and automatic WhatsApp confirmation (the customer replies with a number: 1, 2, 3 ... mapped to `customerReply` in `confirmation.ts`) both work. Design every screen and flow as if both already run; manual confirmation is only the fallback, never the main path. Both are built on the API (koko Pay and the WhatsApp poll); they still need a real linked number and a real phone to be tried end to end.
- Refunds are always the full amount owed, in one go. Refunds, reopening a closed order and deletes need a manager's authenticator code when a team member does them (`usePinGate`, `ApprovalPrompt`); with no app linked only the owner may do them. The owner PIN was removed (2026-11-26).
- Rules the merchant can change live in Settings > الطلبات والدفع (`orderFlow` and `security` in `settings-store.ts`) and Settings > تأكيد الطلبات (`confirmation`).
- Governorates, shipping prices per governorate, the product catalog, payment channels (كاش، فودافون كاش، اتصالات كاش، أورانج موني، انستا باي) and known customers live in `src/lib/order-catalog.ts`.
- Orders created from the create-order page are kept in `src/lib/orders-store.ts` until a backend exists.
- Change an existing order only through `changeOrder` (`src/lib/order-history.ts`), so its activity log stays complete.

### Returns

- Registering or editing a refusal, return or exchange is always the floating step-by-step window `ReturnWizardModal` (`src/components/returns/wizard/`): one clear question per step, a step indicator, back and next buttons, and a review step before saving. It is never a full page or route; every place that registers a case opens this window.
- Returned pieces go back to the stock (and damaged ones to damaged goods) only when they arrive, through the inspection window (`receiveReturnCase`). A case's money is settled from the returns page itself (`CaseMoneyDialog`), and still lands in the order's ledger.
- Saving goes through `registerReturnCase` (`src/lib/return-registration.ts`): every new case writes a line in the original order's activity log, and a new exchange also creates a replacement order linked to the original in both orders' logs.
