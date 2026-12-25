# 08. Project structure

Last checked against the code: 2026-12-14. Sections 1 to 4 describe the dashboard (`apps/admin-dashboard/src`); the other apps and the Go services are in `PROJECT_MAP.md`.
Rules for the UI and for working are in `CLAUDE.md`; what each screen does is in `07_CURRENT_STATE.md`.

## 1. Folder map

```
src/
  main.tsx                 Entry: router, renders App
  App.tsx                  App shell only: sidebar, header, current page
  index.css                Radius, motion, font, scrolling tokens
  theme.css                The two looks: `--c-*` color variables, dark (default) and light
  types/index.ts           Shared types (FullOrder, LiveOrder, MetricCard, ...)
  hooks/                   Generic React hooks (no module knowledge)
  lib/                     Data stores (filled from the API) and pure helpers (no JSX)
  components/
    layout/                App shell pieces: AppHeader, PageFrame (the page entrance), PageContent (page switch), NotBuiltPage
    app-sidebar.tsx        The side menu; nav-main.tsx (its sections), nav-user.tsx (account and sign-out),
                           platform-brand.tsx (platform name and the open/close button)
    ui/                    Low-level primitives (shadcn/Radix based, plus our own)
    data-table/            The smart-table system used by every list page
    common/                Shared building blocks for pages (forms, list-page pieces, small widgets)
    <module>/              One folder per module (orders, products, categories, ...)
    ads/                   The «الإعلانات» section pages (AdsPage)
    confirmation/          The «تأكيد الطلبات التلقائي» page (ConfirmationPage)
    settings/tracking/     The ads cards, one file per card
    channels/              «ربط القنوات» (`/channels`): WhatsApp, Facebook, Instagram, ad platforms
    messages/              Customer chats, comment and post replies (the inbox)
    dashboard/             The home page and its report cards
  platform-admin/          The platform admin panel, its own bundle (`platform.html`)
```

### 1.1 `hooks/`

| File | What it is for |
| --- | --- |
| `use-active-page.ts` | Reads the URL into a page id (`orders`, `orders/new`, `orders/edit`, `payments/app`, `settings`) plus `editId`, `appId`, `settingsTab` |
| `use-presence.ts` | Keeps a non-Radix dialog mounted while it fades out, and keeps its last content |
| `use-copy-to-clipboard.ts` | Copy text and show a check mark for a moment; supports a key per row |
| `use-document-title.ts` | Names the browser tab after the page shown |
| `use-server-quote.ts` | Asks the server for a price quote after the page stops changing |
| `use-rows.ts` | Editable list of form rows with add, remove and update |
| `use-mobile.ts` | Small-screen detection used by the sidebar |
| `use-pending-counts.ts` | Red sidebar counters computed from the stores |
| `use-image-upload.ts` | Uploads a picked image to the API in two WebP sizes |
| `use-server-page.ts` | One page of a server-paged list (orders, customers, carts, returns, collections, damaged), with its live areas |

### 1.2 `lib/`

| File | What it holds |
| --- | --- |
| `collection.ts` | `createCollection` and `useCollection`: the store every module uses (filled from the API in API mode) |
| `api/` | API client and one file per area (`client.ts`, `session.ts`, `sync.ts`, `orders-api.ts`, `records.ts`, `live.ts`, ...) |
| `order-flow/` | `steps` (every order step sent to the server, `Actor`, `StepInputs`), and the checks the screens show: `rules`, `ledger`, `stock`, `confirmation`, `payment-options`, `messages`, `derive` |
| `order-history.ts`, `order-sources.ts`, `return-registration.ts` | The activity log lines of an order, order channels and ad sources, pieces already returned and the replacement item type |
| `<module>-store.ts` | One store per module (orders, products, categories, customers, discounts, returns, damaged, collections, abandoned carts, integrations, settings) with its statuses and labels |
| `products-data.ts` | Product types and helpers (stock, price range, codes) |
| `order-dates.ts` | The order date format of the API ("YYYY/MM/DD HH:mm"), formatted and parsed for the period filter |
| `csv.ts` | Reading uploaded CSV files (BOM, quotes, comma/semicolon/tab, Arabic digits) and the template download |
| `order-catalog.ts` | Governorates and the product catalog helpers (no prices: prices are the merchant's own) |
| `payment-status.ts` | The 8 order payment statuses (labels and colors) |
| `page-metadata.ts` | `PAGE_METADATA` (header title, description, back target per page id) and `BUILT_PAGES` |
| `money.ts` | `CURRENCY` (`ج.م`) and `formatMoney` |
| `images.ts` | Image upload limits: JPG, PNG, WebP up to 8 MB |
| `names.ts` | `formatTwoPartName` for short names in tables |
| `phone.ts` | `isEgyptMobile`, `PHONE_ERROR`, `telLink` and `whatsappLink` (the one wa.me link builder) |
| `notify.ts` | The one notification system (shown by `ui/toaster.tsx`) |
| `record-numbers.ts` | Opens any record from its number (OR-, CU-, ...) |
| `carrier-billing.ts` | How a store pays a shipping company: the modes and their wording |
| `coco-pay.ts` | CoCo Pay, the one optional payment gateway (Vodafone Cash and InstaPay through it) |
| `customer-tier.ts` | Labels of the customer's delivery rating and tier (the rules are on the server) |
| `fonts-ready.ts` | Waits for the first screen's font weights before the app draws |
| `last-seen.ts` | The last answer of every screen's read, shown at once on navigation |
| `meta-prices.ts` | Meta's WhatsApp prices for Egypt, in US dollars as Meta lists them |
| `payment-prepay.ts` | A transfer method's advance-payment rules |
| `section-save.ts` | `useSectionSaves`: one save per settings container, only its own fields |
| `shipping-coverage.ts` | One shipping method per governorate |
| `signal.ts` | A change signal: a write or a live event tells screens to read again |
| `utils.ts` | `cn` (class names merge) |
| `live-areas.ts` | The live areas, their versions and the record a signal named (`announceArea`, `followAreas`) |
| `color-mode.ts` | Dark/light look choice, saved per browser |
| `notices.ts` | Page notifications: unread counts per page from the server list |
| `attention.ts` | «تحتاج تدخّلك» reasons shown under list rows |
| `settings-draft.ts` | The settings draft the ads and confirmation pages save through |
| `no-autofill.ts`, `observe-size.ts`, `unexpected-error.ts`, `site.ts` | No browser autofill in the dashboard; size watching; the red unexpected-error rule; site addresses |
| `print/`, `sheets/` | Printing (waybills, courier sheet, subscription invoice); Excel and CSV reading and writing |

### 1.3 `components/data-table/` (import from `@/components/data-table`)

One file per piece: `selection-checkbox.tsx`, `data-table-toolbar.tsx`, `dialogs.tsx` (confirm and
result dialogs), `floating-action-bar.tsx`, plus the hooks and cells below; `index.ts` exports them all.
Also `accordion-row.tsx` (`AccordionRow`, every table details row, opens and closes smoothly) and
`attention-strip.tsx` (`AttentionStrip`, the amber reason under a row in a "تحتاج تدخّلك" tab). In-place
panels outside tables use `src/components/ui/collapse.tsx` (`Collapse`). Reasons a record waits for
the merchant: `src/lib/attention.ts`.

| Export | Use |
| --- | --- |
| `useRowSelection` | Row and page select-all with indeterminate state |
| `useActiveFilters` | Counts active filters; defaults (such as the "today" period) never count |
| `useRowAccordion` | One open details panel per table: `isOpen(id, panel?)`, `toggle(id, panel)`, `open` |
| `DataTableToolbar` | First card of a list page: search and the primary create button |
| `FloatingActionBar`, `TableAction` | Bulk actions for selected rows and filtered results |
| `ConfirmDialog`, `ActionResultDialog` | Confirmation (every delete) and per-row result of a bulk action |
| `SelectionCheckbox`, `selectedRowClass` | Row checkbox and the selected row style |
| `AccordionFields` | Label/value details as one bordered `DetailsTable` |
| `DetailsTable`, `NotAvailable` | Every details block: bordered table, green header row, lines between columns and rows |
| `TABLE_CARD`, `TABLE_PAGE_SIZE` | The card of every data table and its 30 rows a page |
| `StatusChanger` | Status buttons inside an accordion (selected one filled with its color) |
| `StableBadge`, `textColorOf` | Status text that keeps the width of the longest status |
| `exportToCsv` | CSV download |
| `EmptyTableRow`, `VariantTag`, `RecordNo`, `StatusNote` | The empty row; variant tags; a record number that opens its record; a status explanation badge |

### 1.4 `components/common/`

| File | Exports |
| --- | --- |
| `ModulePage.tsx` | `AccordionCell`, `rowClass`, `DETAILS_ROW`, `Stat`; re-exports the three files below, so pages import everything from `ModulePage` |
| `RecordGate.tsx` | Reads a missing record (order, customer) before its page or edit page renders |
| `filters-card.tsx`, `status-tabs.tsx`, `table-pagination.tsx` | `FiltersCard` (filters card with in-card option panels), `StatusTabs`, `TablePagination` |
| `form.tsx` | `Step`, `Field`, `UnitInput`, `Chips`, `FieldError`, `FormActions`, `RecordNotFound`, and the classes `inputCls`, `textareaCls`, `smallInputCls`, `addRowBtnCls` |
| `StatusPill.tsx` | Green or grey status label with an icon ("مربوط" / "غير مربوط") |
| `CopyField.tsx` | Read-only value with a copy button |
| `GovernorateSelect.tsx` | Searchable governorate input with a floating list |
| `ScrollToTop.tsx` | Scrolls to the top on every route change |
| `ApprovalPrompt.tsx`, `PinGate.tsx` | The one approval window (manager's authenticator code) and `usePinGate` for protected steps |
| `ImportDialog.tsx` | `ImportDialog` and `ImportButton`: import from a CSV file (template, review by line, save one by one); specs in `products/product-import.ts` and `orders/order-import.ts` |
| `BrandIcons.tsx`, `BrandLogo.tsx` | Official brand logos (`BrandTile` as a card icon); the text logo |
| `SearchSelect.tsx`, `CouponSelect.tsx`, `HourSelect.tsx`, `FloatingList.tsx` | The searchable pickers (never a native select); discount codes and hours are lists, never typed |
| `DateLines.tsx`, `details-header.tsx`, `tier-badge.tsx` | Date then time on two lines; a record page head; the customer tier badge |
| `PageTabs.tsx`, `page-notices.tsx`, `NoticesList.tsx`, `SideTabs.tsx` | Page tabs ending in «الإشعارات»; the notices host and list; side tabs |
| `NeedsConnection.tsx`, `ExportColumnsPrompt.tsx`, `PrintPaperPrompt.tsx` | `ConnectFirst` to «ربط القنوات»; export column choice; paper choice for printing |

### 1.5 `components/ui/`

Primitives: `card` (every card), `switch`, `modal-overlay` (every floating window), `floating-range-calendar` (every date choice), `collapse`, `dots-spinner`, `floating-bar` (7px), `button`, `input`, `calendar`, `popover`, `tooltip`, `sheet`, `sidebar`, `pagination`, `skeleton`, `toaster`. Unused shadcn files are deleted.
## 2. How a module is organised

Every module folder follows the same shape. The orders module is the reference:

```
components/orders/
  OrdersManagementPage.tsx   List page: composes the pieces below, owns dialogs and bulk actions
  OrdersTableHead.tsx        Header row (select-all, column titles) and COLUMN_COUNT
  order-statuses.ts          Delivery statuses (tabs), their badge and solid colors, changer options
  orders-list-config.ts      Page size, CSV columns, filter options, orderListQuery (filters as the API query), toLiveOrder
  use-orders-page.ts         One page of the list from GET /admin/orders, on the shared `hooks/use-server-page.ts` (also customers and abandoned carts)
  use-order-search.ts, use-orders-matching.ts   Server search, and small whole sets (new orders)
  use-order-filters.tsx      Filter state, FiltersCard definitions, reset and active count
  OrderRow.tsx               One table row (cells, accordion toggles, row actions)
  OrderDetailsRow.tsx        The accordion row under an order (customer, delivery rate, products, payment, delivery)
  OrderProductsPanel.tsx     Products accordion with the order notes (colored StatusNote)
  OrderMoneyPanel.tsx        Payment accordion: money fields and the transfer note
  order-status-notes.ts      The full explanation of every delivery status (deliveryStatusNote)
  OrderCarrierPanel.tsx, order-carriers.ts   Assigning a company or courier (assignCarrier)
  shipping-papers.ts         Prints waybills and the courier sheet and logs each print
  OrderPreviewDialog.tsx     Preview dialog (label printing, register a return, WhatsApp confirmation)
  OrderSourceIcon.tsx        Brand icon of the order source
  OrderPeriodPanel.tsx       Period presets plus the floating calendar inside the filters card
  CreateOrderPage.tsx        Create and edit page (editId): validation and save
  use-order-customer.ts      Customer step state (a known mobile fills the rest)
  OrderCustomerStep.tsx      Step 1: customer, area, amount owed from a return, source
  OrderProductsStep.tsx      Step 2: product search, lines (variant, quantity) and notes
  use-order-payment.ts, OrderPaymentSteps.tsx   Payment and shipping steps
  actions/                 The order action windows (one file per step)
  OrderDetailsPage.tsx     The order's own page (history, pricing, shipments panels)
```

The products create page is split the same way:

```
components/products/
  CreateProductPage.tsx      Composes the steps, save and cancel
  use-product-form.ts        All form state, filled from the product in edit mode; save()
  product-draft.ts           Draft types, generated SKUs, validateProduct, buildProduct (pure functions)
  ProductImagesStep.tsx      Step 2: images
  ProductVariantsStep.tsx    Step 3: single price or main variants with sub-variants
  ProductStorePageStep.tsx   Optional store page content (features, reasons, FAQ, policies)
  ProductCategoryStep.tsx    Step 4: category
  PriceFields.tsx, ImagePicker.tsx, RemoveRowButton.tsx   Small pieces used by the steps
```

The customers and abandoned carts list pages follow the same split: the page keeps the state and
the table, one row component holds a row and its accordions, and a config file holds the filters,
tabs and CSV columns as pure functions.

```
components/customers/
  CustomersManagementPage.tsx  Filters, tabs, table, floating bar, deletes
  CustomerRow.tsx              One customer row and its contact, address and delivery accordions
  CustomerPreviewDialog.tsx    The preview window (orders count, purchases, orders list)
  customers-list-config.ts     Tiers, matchesCustomer, CSV columns
components/abandoned-carts/
  AbandonedCartsPage.tsx       Period, tabs, table, floating bar, deletes
  CartsSummary.tsx             The summary card and the period picker
  CartRow.tsx                  One cart row (step, source, score, messages) and its products accordion
  CartsInsights.tsx            "Why customers leave": step, products, source, governorate
  RecoveryMessagesCard.tsx     Abandoned carts settings as steps, composed of the two below
  RecoveryOptions.tsx          Wait, weekly limit, low delivery rate, low stock line
  QuietHoursCard.tsx           The store's one quiet hours
  FreeTextCard.tsx             Free messages inside the customer's 24 hours
  RecoveryMessageBlock.tsx     One of the 3 messages (switch, delay, text, discount code)
  carts-config.ts              Periods, inPeriod, matchesCart, CSV columns, default texts, labels
```

Products, categories, discounts, returns and collections are split the same way: `<Module>Row.tsx`
(one row and its accordions), `<Module>PreviewDialog.tsx` where the list has a preview
(products, categories), and `<module>-list-config.ts` (page size, labels, `matches<Module>`, CSV
columns). Products also keep `ProductCells.tsx` (price cell and thumbnail).

Settings live in `components/settings/`. `SettingsPage.tsx` holds the inner navigation, the draft,
save and undo. Each tab has its own file: `StoreSettings.tsx`, `StoreDesignOffer.tsx` (style tab). Ads and order
confirmation left Settings on 2026-12-06: `components/ads/AdsPage.tsx` composes the ads cards per page,
and `components/confirmation/ConfirmationPage.tsx` renders `ConfirmationSettings.tsx` (cards in
`settings/confirmation/`: `ChooseWayCard` from `common/`, `LinkNumberCard`, `OfficialConfirmCard`,
`MetaPricesBox`, `ConfirmationMessagesCard`, `HowItWorksCards`, `ConfirmationRulesCards`, shared
`confirmation-parts`, `confirm-ways`). Both use the settings draft and one save per container from
`lib/settings-draft.ts`. Tracking cards are in `settings/tracking/`, plus `tracking-config.tsx` (platforms, purchase moments, Google offline
fields, event switches, `trackingIssues`), `ShortLinks.tsx` (short links and clicks); the API calls
are in `lib/api/ads-api.ts` (event log, test, retry, performance, spend, links, feed URL).

Printing is in `src/lib/print/`: `paper.ts` (paper sizes, remembered per device), `frame.ts`
(print through a hidden frame), `waybill.ts` (JsBarcode Code 128 and QR), `courier-sheet.ts` and
`subscription-invoice.ts`; the
paper window is `components/common/PrintPaperPrompt.tsx` (`choosePaper`), mounted once in `App.tsx`. Every settings tab is `SettingsSteps` with one `SettingsStep` a question (`components/common/SettingsSteps.tsx`).

Rules that keep it this way:
- One job per file. When a file grows past a few hundred lines, split it by responsibility.
- Statuses, labels, colors and options live in one place (a store or a `*-config`/`*-statuses` file), never in JSX.
- Pure logic (filtering, validation, building records) goes in plain `.ts` functions, state in a `use-*` hook, markup in components.
- Before writing a card, field, tab bar, pagination or copy button, use the shared one above.

## 3. How a page is shown

1. `useActivePage` turns the URL into a page id.
2. `App.tsx` looks the id up in `PAGE_METADATA` for the header and renders `PageContent` inside the
   page wrapper (`motion-page`, keyed by the page id).
3. `PageContent` switches on the page id. Ids not in `BUILT_PAGES` show `NotBuiltPage`.
4. Edit pages get `editId` and are keyed by it, so another record remounts a fresh form.

## 4. Adding a new module (list, create and edit)

Example: a "suppliers" module.

1. **Data**: create `src/lib/suppliers-store.ts` with the record type, its statuses (id, label, color, solid)
   and `export const suppliersStore = createCollection<Supplier>([])` (empty: records come only from
   the API, never sample data) plus its API entry `remoteSuppliers = { store, path: '/suppliers' }` and
   a page reader as `damaged-store.ts` does. Pages read it with
   `const [suppliers, setSuppliers] = useCollection(suppliersStore)`; never copy it into `useState`.
2. **List page**: `src/components/suppliers/SuppliersManagementPage.tsx`, in this order:
   `DataTableToolbar` (search and "إضافة مورد" button to `/suppliers/new`), `FiltersCard`, `StatusTabs`
   (counts computed from the records), the table (container and cell rules in `CLAUDE.md` section 5,
   `rowClass`, `AccordionCell`, `DETAILS_ROW`, `useRowAccordion`, `useRowSelection`), `TablePagination`,
   `FloatingActionBar`, and `ConfirmDialog` for deletes. Row actions: edit (navigates to
   `/suppliers/<id>/edit`), preview, delete. Move statuses into the store and long helpers into
   `suppliers-list-config.ts` as the orders module does.
3. **Create and edit page**: `src/components/suppliers/CreateSupplierPage.tsx` taking `editId?: string`.
   Build it from `Step`, `Field`, `inputCls`, `UnitInput`, `Chips` and the shared `Switch`; show
   errors under each field (`Field error=` or `FieldError`), `FormActions` at the bottom, and `RecordNotFound` when `editId` has no record.
   Dates use `FloatingRangeCalendar`; long lists use a searchable input.
4. **Route**: in `src/lib/page-metadata.ts` add `suppliers`, `suppliers/new` and `suppliers/edit`
   (the last two with `backTo: 'suppliers'`) and add the three ids to `BUILT_PAGES`. In
   `src/hooks/use-active-page.ts` add `suppliers` to the `EDIT_ROUTE` pattern. In
   `src/components/layout/PageContent.tsx` add the three cases (the edit one with `key={editId} editId={editId}`).
5. **Menu**: add an entry to the sidebar list in `src/components/app-sidebar.tsx`
   (`{ id: 'suppliers', title: 'إدارة الموردين', url: '/suppliers', icon: ... }`).
6. **Check and document**: tests run on GitHub (owner, 2026-12-09): push the branch and open a
   draft pull request; CI runs the typecheck, tests and build. Describe the module in
   `docs/02_REQUIREMENTS.md` and `docs/07_CURRENT_STATE.md` in the same pull request.

A page that is not a module (for example a report) only needs steps 4 and 5 with a single id.
An app-store style page (like payments and shipping) reuses `AppStorePage` from
`components/payments/PaymentAppsPage.tsx` and its data in `integrations-store.ts`.

