# Graph Report - koko  (2026-11-24)

## Corpus Check
- 210 files · ~139,324 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 4, .css 2, .mdc 1)

## Summary
- 1350 nodes · 3640 edges · 90 communities (82 shown, 8 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 74 edges (avg confidence: 0.93)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- dropdown-menu.tsx
- src/components/collections/CollectionsManagementPage.tsx
- react-router-dom
- package.json
- src/components/returns/ReturnsManagementPage.tsx
- sidebar.tsx
- src/components/customers/CustomersManagementPage.tsx
- src/components/abandoned-carts/AbandonedCartsPage.tsx
- TrackingSettings.tsx
- cn
- phase4/CustomersManagementPage.tsx
- Stage 3: Reader Testing
- src/components/abandoned-carts/AbandonedCartsPage.tsx
- Switch
- orders-list-config.ts
- compilerOptions
- Session Handoff
- components.json
- 2026-11-24-refactor/products/CreateProductPage.tsx
- compilerOptions
- 07. Current state
- floating-range-calendar.tsx
- collection.ts
- 2. Core Functional Requirements
- use-product-form.ts
- react-icons
- If the user says YES (or "yes"):
- 2. Core Architectural Decisions (ADRs)
- src/components/shipping/ShippingAppSettingsPage.tsx
- app-sidebar.tsx
- 03. Database Schema & Data Integrity Architecture
- tabs.tsx
- Deep and Chunked Mining Protocols
- Handoff Self-Validation Checklist
- 04. API Contracts & Real-Time Specifications
- .oxlintrc.json
- Handoff Plan
- tsconfig.json
- 00. Working method
- 06. Quality Engineering, Testing & Verification Standards
- koko: e-commerce platform for merchants
- ref_components
- output-template.md
- types/index.ts
- phase4/components/abandoned-carts/AbandonedCartsPage.tsx
- graphify-update.mjs
- form.tsx
- tatweel.ts
- button-group.tsx
- orders/ModulePage.tsx
- Instructions for every AI model and tool working on koko
- GEMINI.md
- ref_lib
- ref_lib
- Project rules (koko)
- phase4/components/orders/CreateOrderPage.tsx
- src/components/orders/CreateOrderPage.tsx
- phase4/components/returns/CreateReturnPage.tsx
- phase4/components/discounts/CreateDiscountPage.tsx
- native-select.tsx
- DiscountsManagementPage.mid.tsx
- 2026-11-24-refactor/orders/OrdersManagementPage.tsx
- phase4/components/settings/SettingsPage.tsx
- SettingsPage.before-chips.tsx
- phase4/components/shipping/ShippingPricing.tsx
- Code craft (koko)
- 1. Folder map
- PageContent.tsx
- phase4/components/categories/CategoriesManagementPage.tsx
- phase4/components/collections/CollectionsManagementPage.tsx
- phase4/components/settings/StoreSettings.tsx
- phase4/components/damaged/DamagedManagementPage.tsx
- src/components/categories/CreateCategoryPage.tsx
- phase4/components/discounts/DiscountsManagementPage.tsx
- phase4/components/customers/CustomersManagementPage.tsx
- phase4/components/shipping/ShippingPolicies.tsx
- phase4/components/products/ProductsManagementPage.tsx
- ConfirmationSettings.after-step-removal.tsx
- sheet.tsx
- phase4/components/payments/PaymentAppSettingsPage.tsx
- FloatingRangeCalendar
- 2026-11-24-refactor/settings/TrackingSettings.tsx
- phase4/components/customers/CreateCustomerPage.tsx
- phase4/components/returns/ReturnsManagementPage.tsx
- مركز الإعلانات: ما يتبقى بعد واجهة لوحة الإدارة

## God Nodes (most connected - your core abstractions)
1. `react` - 118 edges
2. `lucide-react` - 100 edges
3. `cn` - 97 edges
4. `react-router-dom` - 48 edges
5. `useCollection()` - 42 edges
6. `Switch()` - 34 edges
7. `SettingsCard()` - 33 edges
8. `formatMoney()` - 31 edges
9. `Field()` - 29 edges
10. `CustomersManagementPage()` - 28 edges

## Surprising Connections (you probably didn't know these)
- `3. How a page is shown` --references--> `useActivePage()`  [INFERRED]
  docs/08_PROJECT_STRUCTURE.md → apps/admin-dashboard/src/hooks/use-active-page.ts
- `Motion` --references--> `usePresence()`  [INFERRED]
  CLAUDE.md → apps/admin-dashboard/src/hooks/use-presence.ts
- `2. While writing` --references--> `useCollection()`  [INFERRED]
  .claude/skills/code-craft/SKILL.md → apps/admin-dashboard/src/lib/collection.ts
- `2. How a module is organised` --references--> `trackingIssues()`  [INFERRED]
  docs/08_PROJECT_STRUCTURE.md → apps/admin-dashboard/src/components/settings/tracking/tracking-config.tsx
- `12. Data and shared building blocks` --references--> `useRowAccordion()`  [INFERRED]
  docs/07_CURRENT_STATE.md → apps/admin-dashboard/src/components/data-table/use-row-accordion.ts

## Import Cycles
- None detected.

## Communities (90 total, 8 thin omitted)

### Community 0 - "dropdown-menu.tsx"
Cohesion: 0.17
Nodes (16): NavUser(), TeamSwitcher(), Avatar(), AvatarFallback(), AvatarImage(), DropdownMenu(), DropdownMenuContent(), DropdownMenuGroup() (+8 more)

### Community 1 - "src/components/collections/CollectionsManagementPage.tsx"
Cohesion: 0.11
Nodes (11): dateLabel(), Panel, statusOf(), today(), COLLECTION_STATUSES, CollectionItem, collectionsStore, CollectionStatus (+3 more)

### Community 2 - "react-router-dom"
Cohesion: 0.18
Nodes (13): App(), ScrollToTop(), AppHeader(), Separator(), SidebarInset(), SidebarProvider(), SidebarSeparator(), SidebarTrigger() (+5 more)

### Community 3 - "package.json"
Cohesion: 0.05
Nodes (47): dependencies, clsx@^2.1.1, cn@^0.5.2, date-fns@^4.4.0, lucide-react@^1.78.0, react@^19.3.1, react-day-picker@^10.0.2, react-dom@^19.3.1 (+39 more)

### Community 4 - "src/components/returns/ReturnsManagementPage.tsx"
Cohesion: 0.11
Nodes (29): Chips(), CreateReturnPage(), LineDraft, linesFromOrder(), money(), DAMAGE_SOURCES, DAMAGE_STATUSES, DamagedItem (+21 more)

### Community 5 - "sidebar.tsx"
Cohesion: 0.12
Nodes (13): Input(), SidebarContext, SidebarContextProps, SidebarInput(), SidebarMenuButton(), sidebarMenuButtonVariants, SidebarMenuSkeleton(), Skeleton() (+5 more)

### Community 6 - "src/components/customers/CustomersManagementPage.tsx"
Cohesion: 0.05
Nodes (116): CategoriesManagementPage(), getCategoryId(), priceLabel(), STATUSES, statusOf(), Thumb(), CollectionsManagementPage(), renderRateCircle() (+108 more)

### Community 7 - "src/components/abandoned-carts/AbandonedCartsPage.tsx"
Cohesion: 0.31
Nodes (10): AbandonedCartsPage(), activityLabel(), getCartId(), PeriodId, PERIODS, Stat(), statusOf(), waLink() (+2 more)

### Community 8 - "TrackingSettings.tsx"
Cohesion: 0.08
Nodes (55): CopyField(), StatusPill(), SettingsCard(), AdReturnsCard(), money(), AudiencesCard(), downloadAudience(), CampaignLinkCard() (+47 more)

### Community 9 - "cn"
Cohesion: 0.13
Nodes (19): Box(), Bubble(), Bullets(), Confirmation, ConfirmationSettings(), waLink(), isMobile(), SETTINGS_TABS (+11 more)

### Community 10 - "phase4/CustomersManagementPage.tsx"
Cohesion: 0.33
Nodes (8): CustomersManagementPage(), getCustomerId(), Panel, telLink(), Tier, tierOf(), TIERS, waLink()

### Community 11 - "Stage 3: Reader Testing"
Cohesion: 0.07
Nodes (27): Doc Co-Authoring Workflow, Exit Condition (Both Approaches), Final Review, Info Dumping, Initial Questions, Near Completion, Quality Checking, Stage 1: Context Gathering (+19 more)

### Community 12 - "src/components/abandoned-carts/AbandonedCartsPage.tsx"
Cohesion: 0.17
Nodes (11): CartLine, AbandonedCart, abandonedCartsStore, CART_STATUSES, CartStatus, INITIAL_CARTS, RecoveryMessage, RecoverySettings (+3 more)

### Community 13 - "Switch"
Cohesion: 0.26
Nodes (22): CreateCategoryPage(), Field(), FormActions(), FormErrors(), RecordNotFound(), Step(), CreateCustomerPage(), isEgyptMobile() (+14 more)

### Community 14 - "orders-list-config.ts"
Cohesion: 0.23
Nodes (13): ASSIGNEE_BUTTON_LABELS, ASSIGNEE_FILTER_OPTIONS, CUSTOMER_STATUS_BUTTON_LABELS, CUSTOMER_STATUS_FILTER_OPTIONS, Option, ORDER_CSV_COLUMNS, OrderFilterValues, ORDERS_PAGE_SIZE (+5 more)

### Community 15 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+12 more)

### Community 16 - "Session Handoff"
Cohesion: 0.11
Nodes (18): 1A: External State (parallel Bash — never agents), 1B-3/4: Context Agents (parallel, inline Bash unless parent is huge), 1B: Chain Detection, 1C: Conversation Mining, Agent Strategy, Cleanup: Archiving Completed Chains, Compact mode, Line Budget (+10 more)

### Community 17 - "components.json"
Cohesion: 0.11
Nodes (17): aliases, components, hooks, lib, ui, utils, iconLibrary, rsc (+9 more)

### Community 18 - "2026-11-24-refactor/products/CreateProductPage.tsx"
Cohesion: 0.20
Nodes (18): CreateProductPage(), digits(), FEATURE_ICONS, Field(), IMAGE_TYPES, ImagePicker(), intDigits(), key() (+10 more)

### Community 19 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 20 - "07. Current state"
Cohesion: 0.13
Nodes (14): 07. Current state, 10. Returns, damaged goods and collections, 11. Settings (`src/components/settings/SettingsPage.tsx`), 13. Known gaps, 14. Next steps, 1. What exists, 2. Pages, 3. Orders (`src/components/orders/`) (+6 more)

### Community 21 - "floating-range-calendar.tsx"
Cohesion: 0.28
Nodes (11): Calendar(), CalendarProps, DateRangePicker(), DateRangePickerProps, FloatingRangeCalendarProps, Popover(), PopoverContent(), PopoverTrigger() (+3 more)

### Community 22 - "collection.ts"
Cohesion: 0.25
Nodes (8): Discount, DISCOUNT_STATES, discountsStore, DiscountState, discountStateOf(), DiscountType, INITIAL_DISCOUNTS, today()

### Community 23 - "2. Core Functional Requirements"
Cohesion: 0.17
Nodes (11): 02. Functional & Non-Functional Requirements Specification, 1. Business Vision, 2.1 Multi-Tenancy & Store Isolation, 2.2 Orders & State Machine, 2.3 WhatsApp Order Confirmation System, 2.4 Multi-Carrier Shipping Integrations (Adapter Pattern), 2.5 Advertising Tracking & Conversions API (Server-Side Tracking), 2.6 Products & Inventory Management (+3 more)

### Community 24 - "use-product-form.ts"
Cohesion: 0.09
Nodes (35): buildProduct(), FaqDraft, FeatureDraft, mainsFromProduct(), MainVariantDraft, newMain(), newSub(), optionalNumber() (+27 more)

### Community 25 - "react-icons"
Cohesion: 0.22
Nodes (6): react-icons@^5.7.0, BUILT_PAGES, INITIAL_METRICS, INITIAL_ORDERS, PAGE_METADATA, react-icons

### Community 26 - "If the user says YES (or "yes"):"
Cohesion: 0.22
Nodes (8): 1. Append to the handoff file, 2. Commit all session work (default — don't ask again), 3. Output the paste prompt, 4. Tell the user, Close Session Flow, If the user says "close without commit":, If the user says NO:, If the user says YES (or "yes"):

### Community 27 - "2. Core Architectural Decisions (ADRs)"
Cohesion: 0.18
Nodes (10): 01. System Architecture & Technical Decisions, 1. High-Level Architecture Overview, 2. Core Architectural Decisions (ADRs), ADR-001: Backend Technology Selection, ADR-002: Frontend Architecture for Merchant Dashboard, ADR-003: Storefront Isolation (Pure Headless Strategy), ADR-004: Financial Ledger & Accounting System, ADR-005: Concurrency & Overselling Prevention (+2 more)

### Community 28 - "src/components/shipping/ShippingAppSettingsPage.tsx"
Cohesion: 0.15
Nodes (24): isMobile(), ShippingAppSettingsPage(), MoneyInput(), num(), PolicyChoice(), RULES, ShippingPoliciesSection(), emptyRate() (+16 more)

### Community 29 - "app-sidebar.tsx"
Cohesion: 0.22
Nodes (13): AppSidebar(), AppSidebarProps, ecommerceData, navSections, NavItem, NavMain(), NavSection, SidebarContent() (+5 more)

### Community 30 - "03. Database Schema & Data Integrity Architecture"
Cohesion: 0.25
Nodes (7): 03. Database Schema & Data Integrity Architecture, 1. PostgreSQL Relational Schema Architecture, 2.1 Multi-Tenant Isolation (Row-Level Security), 2.2 Financial Ledger (Double-Entry Bookkeeping), 2.3 Orders & Finite State Machine, 2. Core Entities & Table Specifications, 3. Redis In-Memory Key Architecture

### Community 32 - "tabs.tsx"
Cohesion: 0.13
Nodes (10): class-variance-authority@^0.7.1, radix-ui@^1.8.1, Badge(), badgeVariants, Button(), buttonVariants, TabsList(), tabsListVariants (+2 more)

### Community 33 - "Deep and Chunked Mining Protocols"
Cohesion: 0.29
Nodes (6): Anti-Skimming Rule, Chunked Pass (500K+ tokens, or 1M context + 50+ tool calls), Deep and Chunked Mining Protocols, Deep Pass (100K-500K tokens), Evidence Density Requirements, Line Targets

### Community 34 - "Handoff Self-Validation Checklist"
Cohesion: 0.29
Nodes (6): 1. Line Count Check, 2. Data Completeness Check, 3. Chain Check, 4. Split Check, 5. If any check fails, Handoff Self-Validation Checklist

### Community 35 - "04. API Contracts & Real-Time Specifications"
Cohesion: 0.29
Nodes (6): 04. API Contracts & Real-Time Specifications, 1. API Architecture Overview, 2. Storefront API Contract (Selected Endpoints), 3. Real-Time SSE Stream Contract (`/api/v1/realtime/stream`), `GET /api/v1/storefront/products`, `POST /api/v1/storefront/checkout`

### Community 36 - ".oxlintrc.json"
Cohesion: 0.33
Nodes (5): plugins, rules, react/only-export-components, react/rules-of-hooks, $schema

### Community 37 - "Handoff Plan"
Cohesion: 0.33
Nodes (5): Handoff Plan, Line budget: 120-250 lines, Plan Structure, Rules, What makes a good plan

### Community 38 - "tsconfig.json"
Cohesion: 0.40
Nodes (4): compilerOptions, paths, files, references

### Community 39 - "00. Working method"
Cohesion: 0.40
Nodes (4): 00. Working method, Engineering principles (for the backend and beyond), How to work, Where things are

### Community 40 - "06. Quality Engineering, Testing & Verification Standards"
Cohesion: 0.40
Nodes (4): 06. Quality Engineering, Testing & Verification Standards, 1. Quality Gates (Mandatory Before Production), 2. Load & Concurrency Benchmark Standards, 3. Current verification

### Community 41 - "koko: e-commerce platform for merchants"
Cohesion: 0.40
Nodes (4): koko: e-commerce platform for merchants, Layout, Run the dashboard, Start here

### Community 42 - "ref_components"
Cohesion: 0.32
Nodes (3): Field(), isMobile(), ShippingAppSettingsPage()

### Community 44 - "types/index.ts"
Cohesion: 0.06
Nodes (37): getDeliveryAdvice(), INITIAL_METRICS, INITIAL_ORDERS, HomePage(), HomeSubTab, LiveOrdersFeed(), LiveOrdersFeedProps, OverviewMetrics() (+29 more)

### Community 45 - "phase4/components/abandoned-carts/AbandonedCartsPage.tsx"
Cohesion: 0.33
Nodes (9): AbandonedCartsPage(), activityLabel(), getCartId(), money(), PeriodId, PERIODS, Stat(), statusOf() (+1 more)

### Community 46 - "graphify-update.mjs"
Cohesion: 0.20
Nodes (5): changedSince(), graphify, src, stamp, lines

### Community 48 - "form.tsx"
Cohesion: 0.21
Nodes (16): addRowBtnCls, decimalDigits(), integerDigits(), smallInputCls, textareaCls, UnitInput(), ImagePicker(), PriceFields() (+8 more)

### Community 49 - "tatweel.ts"
Cohesion: 0.39
Nodes (7): applyTatweel(), NON_JOINING, processed, processTextNode(), processTree(), startTatweel(), stretchWord()

### Community 50 - "button-group.tsx"
Cohesion: 0.33
Nodes (4): ButtonGroup(), ButtonGroupProps, ButtonGroupTextProps, buttonGroupVariants

### Community 53 - "Instructions for every AI model and tool working on koko"
Cohesion: 0.40
Nodes (4): 1. Rules, 2. Skills, 3. What Claude Code hooks do automatically (do it yourself), Instructions for every AI model and tool working on koko

### Community 55 - "ref_lib"
Cohesion: 0.38
Nodes (4): GovernorateSelect(), money(), Chips(), CreateDamagedPage()

### Community 56 - "ref_lib"
Cohesion: 0.60
Nodes (4): CreateCategoryPage(), Field(), IMAGE_TYPES, Step()

### Community 57 - "Project rules (koko)"
Cohesion: 0.22
Nodes (8): 1. Working method, 2. Language and copy, 3. Visual system, 6. Modules and data, Motion, Orders, Project rules (koko), Radius

### Community 58 - "phase4/components/orders/CreateOrderPage.tsx"
Cohesion: 0.33
Nodes (8): CartLine, chipCls(), CreateOrderPage(), Field(), money(), PAYMENT_OPTIONS, START_STATUSES, Step()

### Community 60 - "src/components/orders/CreateOrderPage.tsx"
Cohesion: 0.19
Nodes (16): GovernorateSelect(), chipCls(), CreateOrderPage(), money(), PAYMENT_OPTIONS, START_STATUSES, CatalogProduct, findKnownCustomer() (+8 more)

### Community 61 - "phase4/components/returns/CreateReturnPage.tsx"
Cohesion: 0.48
Nodes (6): Chips(), CreateReturnPage(), LineDraft, linesFromOrder(), money(), Step()

### Community 62 - "phase4/components/discounts/CreateDiscountPage.tsx"
Cohesion: 0.52
Nodes (6): CreateDiscountPage(), Field(), fromIso(), Step(), toIso(), UnitInput()

### Community 63 - "native-select.tsx"
Cohesion: 0.29
Nodes (5): NativeSelect(), NativeSelectOptGroupProps, NativeSelectOptionProps, NativeSelectProps, nativeSelectVariants

### Community 64 - "DiscountsManagementPage.mid.tsx"
Cohesion: 0.52
Nodes (6): dateLabel(), DiscountsManagementPage(), getDiscountId(), periodLabel(), stateOf(), typeLabel()

### Community 65 - "2026-11-24-refactor/orders/OrdersManagementPage.tsx"
Cohesion: 0.17
Nodes (14): DELIVERY_STATUS_BADGES, DELIVERY_STATUS_SOLID, DELIVERY_STATUSES, getDeliveryTextColor(), getOrderId(), labelIneligibleReason(), ORDER_CSV_COLUMNS, ORDER_STATUS_DEFINITIONS (+6 more)

### Community 66 - "phase4/components/settings/SettingsPage.tsx"
Cohesion: 0.39
Nodes (7): Card(), Chips(), isMobile(), SETTINGS_TABS, SettingsPage(), StyleTab(), TRACKING_NAMES

### Community 67 - "SettingsPage.before-chips.tsx"
Cohesion: 0.39
Nodes (7): Card(), Chips(), isMobile(), SETTINGS_TABS, SettingsPage(), StyleTab(), TRACKING_NAMES

### Community 68 - "phase4/components/shipping/ShippingPricing.tsx"
Cohesion: 0.39
Nodes (7): emptyRate(), money(), PRICE_FIELDS, PriceInputs(), Rates, ShippingPricingSection(), withAllGovernorates()

### Community 69 - "Code craft (koko)"
Cohesion: 0.18
Nodes (9): Collection, createCollection(), 1. Before writing anything, 2. While writing, 3. Comments, 4. Cleanup and refactor mode, 5. Definition of done (in this order), 6. When unsure (+1 more)

### Community 70 - "1. Folder map"
Cohesion: 0.29
Nodes (6): 08. Project structure, 1.1 `hooks/`, 1.5 `components/ui/`, 1. Folder map, 2. How a module is organised, 3. How a page is shown

### Community 71 - "PageContent.tsx"
Cohesion: 0.18
Nodes (19): CreateDamagedPage(), NotBuiltPage(), ActivePage, PageContent(), PaymentAppSettingsPage(), toNum(), toStr(), AppCard() (+11 more)

### Community 72 - "phase4/components/categories/CategoriesManagementPage.tsx"
Cohesion: 0.39
Nodes (6): CategoriesManagementPage(), getCategoryId(), priceLabel(), STATUSES, statusOf(), Thumb()

### Community 73 - "phase4/components/collections/CollectionsManagementPage.tsx"
Cohesion: 0.48
Nodes (6): CollectionsManagementPage(), dateLabel(), money(), Panel, statusOf(), today()

### Community 74 - "phase4/components/settings/StoreSettings.tsx"
Cohesion: 0.23
Nodes (11): Field(), ltr, Section(), Status(), StoreData, StoreSettings(), textareaCls, isMobile() (+3 more)

### Community 75 - "phase4/components/damaged/DamagedManagementPage.tsx"
Cohesion: 0.48
Nodes (6): DamagedManagementPage(), dateLabel(), money(), Panel, sourceLabel(), statusOf()

### Community 76 - "src/components/categories/CreateCategoryPage.tsx"
Cohesion: 0.32
Nodes (8): inputCls, renameCategory(), slugify(), IMAGE_ACCEPT, IMAGE_TYPES, isAcceptedImage(), MAX_IMAGE_MB, cn

### Community 77 - "phase4/components/discounts/DiscountsManagementPage.tsx"
Cohesion: 0.52
Nodes (6): dateLabel(), DiscountsManagementPage(), getDiscountId(), periodLabel(), stateOf(), typeLabel()

### Community 78 - "phase4/components/customers/CustomersManagementPage.tsx"
Cohesion: 0.31
Nodes (9): CustomersManagementPage(), getCustomerId(), money(), Panel, telLink(), Tier, tierOf(), TIERS (+1 more)

### Community 79 - "phase4/components/shipping/ShippingPolicies.tsx"
Cohesion: 0.48
Nodes (5): MoneyInput(), num(), PolicyChoice(), RULES, ShippingPoliciesSection()

### Community 80 - "phase4/components/products/ProductsManagementPage.tsx"
Cohesion: 0.43
Nodes (7): FilterTab, getProductId(), money(), priceLabel(), PRODUCT_CSV_COLUMNS, ProductsManagementPage(), ProductThumb()

### Community 81 - "ConfirmationSettings.after-step-removal.tsx"
Cohesion: 0.48
Nodes (6): Box(), Bubble(), Bullets(), Confirmation, ConfirmationSettings(), waLink()

### Community 82 - "sheet.tsx"
Cohesion: 0.26
Nodes (8): Sheet(), SheetContent(), SheetDescription(), SheetHeader(), SheetOverlay(), SheetPortal(), SheetTitle(), Sidebar()

### Community 83 - "phase4/components/payments/PaymentAppSettingsPage.tsx"
Cohesion: 0.60
Nodes (5): Field(), PaymentAppSettingsPage(), toNum(), toStr(), UnitInput()

### Community 84 - "FloatingRangeCalendar"
Cohesion: 0.67
Nodes (5): chipClass(), OrderPeriodPanel(), useOrderFilters(), FloatingRangeCalendar(), formatDateRange()

### Community 85 - "2026-11-24-refactor/settings/TrackingSettings.tsx"
Cohesion: 0.29
Nodes (10): Card(), CopyBox(), Field(), isConnected(), ltr, money(), Pill(), PLATFORMS (+2 more)

### Community 86 - "phase4/components/customers/CreateCustomerPage.tsx"
Cohesion: 0.70
Nodes (4): CreateCustomerPage(), Field(), isEgyptMobile(), Step()

### Community 89 - "phase4/components/returns/ReturnsManagementPage.tsx"
Cohesion: 0.42
Nodes (8): balanceLabel(), dateLabel(), money(), moneyOf(), Panel, ReturnsManagementPage(), statusOf(), typeLabel()

### Community 90 - "مركز الإعلانات: ما يتبقى بعد واجهة لوحة الإدارة"
Cohesion: 0.33
Nodes (5): ترتيب التنفيذ بعد بناء المتجر, قواعد لا نتنازل عنها, ما أصبح جاهزًا في الواجهة, ما ينتظر المتجر والخلفية, مركز الإعلانات: ما يتبقى بعد واجهة لوحة الإدارة

## Knowledge Gaps
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `floating-range-calendar.tsx` to `dropdown-menu.tsx`, `src/components/collections/CollectionsManagementPage.tsx`, `react-router-dom`, `package.json`, `src/components/returns/ReturnsManagementPage.tsx`, `sidebar.tsx`, `src/components/customers/CustomersManagementPage.tsx`, `src/components/abandoned-carts/AbandonedCartsPage.tsx`, `TrackingSettings.tsx`, `cn`, `phase4/CustomersManagementPage.tsx`, `Switch`, `orders-list-config.ts`, `2026-11-24-refactor/products/CreateProductPage.tsx`, `use-product-form.ts`, `react-icons`, `src/components/shipping/ShippingAppSettingsPage.tsx`, `app-sidebar.tsx`, `breadcrumb.tsx`, `tabs.tsx`, `ref_components`, `types/index.ts`, `phase4/components/abandoned-carts/AbandonedCartsPage.tsx`, `card.tsx`, `form.tsx`, `button-group.tsx`, `table.tsx`, `orders/ModulePage.tsx`, `ref_lib`, `ref_lib`, `phase4/components/orders/CreateOrderPage.tsx`, `src/components/orders/CreateOrderPage.tsx`, `phase4/components/returns/CreateReturnPage.tsx`, `phase4/components/discounts/CreateDiscountPage.tsx`, `native-select.tsx`, `DiscountsManagementPage.mid.tsx`, `2026-11-24-refactor/orders/OrdersManagementPage.tsx`, `phase4/components/settings/SettingsPage.tsx`, `SettingsPage.before-chips.tsx`, `phase4/components/shipping/ShippingPricing.tsx`, `Code craft (koko)`, `PageContent.tsx`, `phase4/components/categories/CategoriesManagementPage.tsx`, `phase4/components/collections/CollectionsManagementPage.tsx`, `phase4/components/settings/StoreSettings.tsx`, `phase4/components/damaged/DamagedManagementPage.tsx`, `src/components/categories/CreateCategoryPage.tsx`, `phase4/components/discounts/DiscountsManagementPage.tsx`, `phase4/components/customers/CustomersManagementPage.tsx`, `phase4/components/shipping/ShippingPolicies.tsx`, `phase4/components/products/ProductsManagementPage.tsx`, `ConfirmationSettings.after-step-removal.tsx`, `sheet.tsx`, `phase4/components/payments/PaymentAppSettingsPage.tsx`, `2026-11-24-refactor/settings/TrackingSettings.tsx`, `phase4/components/customers/CreateCustomerPage.tsx`, `phase4/components/returns/ReturnsManagementPage.tsx`?**
  _High betweenness centrality (0.216) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `useCollection()` (e.g. with `6. Modules and data` and `1. Before writing anything`) actually correct?**
  _`useCollection()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `src/components/collections/CollectionsManagementPage.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.1067193675889328 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `TrackingSettings.tsx` to `dropdown-menu.tsx`, `src/components/collections/CollectionsManagementPage.tsx`, `react-router-dom`, `package.json`, `src/components/returns/ReturnsManagementPage.tsx`, `sidebar.tsx`, `src/components/customers/CustomersManagementPage.tsx`, `src/components/abandoned-carts/AbandonedCartsPage.tsx`, `cn`, `phase4/CustomersManagementPage.tsx`, `Switch`, `orders-list-config.ts`, `2026-11-24-refactor/products/CreateProductPage.tsx`, `floating-range-calendar.tsx`, `react-icons`, `src/components/shipping/ShippingAppSettingsPage.tsx`, `app-sidebar.tsx`, `breadcrumb.tsx`, `ref_components`, `types/index.ts`, `phase4/components/abandoned-carts/AbandonedCartsPage.tsx`, `form.tsx`, `orders/ModulePage.tsx`, `ref_lib`, `ref_lib`, `phase4/components/orders/CreateOrderPage.tsx`, `src/components/orders/CreateOrderPage.tsx`, `phase4/components/returns/CreateReturnPage.tsx`, `phase4/components/discounts/CreateDiscountPage.tsx`, `native-select.tsx`, `DiscountsManagementPage.mid.tsx`, `2026-11-24-refactor/orders/OrdersManagementPage.tsx`, `phase4/components/settings/SettingsPage.tsx`, `SettingsPage.before-chips.tsx`, `phase4/components/shipping/ShippingPricing.tsx`, `PageContent.tsx`, `phase4/components/categories/CategoriesManagementPage.tsx`, `phase4/components/collections/CollectionsManagementPage.tsx`, `phase4/components/settings/StoreSettings.tsx`, `phase4/components/damaged/DamagedManagementPage.tsx`, `src/components/categories/CreateCategoryPage.tsx`, `phase4/components/discounts/DiscountsManagementPage.tsx`, `phase4/components/customers/CustomersManagementPage.tsx`, `phase4/components/products/ProductsManagementPage.tsx`, `ConfirmationSettings.after-step-removal.tsx`, `sheet.tsx`, `phase4/components/payments/PaymentAppSettingsPage.tsx`, `FloatingRangeCalendar`, `2026-11-24-refactor/settings/TrackingSettings.tsx`, `phase4/components/returns/ReturnsManagementPage.tsx`?**
  _High betweenness centrality (0.147) - this node is a cross-community bridge._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.05203619909502263 - nodes in this community are weakly interconnected._
- **Why does `cn` connect `src/components/categories/CreateCategoryPage.tsx` to `dropdown-menu.tsx`, `src/components/collections/CollectionsManagementPage.tsx`, `react-router-dom`, `package.json`, `src/components/returns/ReturnsManagementPage.tsx`, `sidebar.tsx`, `src/components/customers/CustomersManagementPage.tsx`, `src/components/abandoned-carts/AbandonedCartsPage.tsx`, `TrackingSettings.tsx`, `cn`, `phase4/CustomersManagementPage.tsx`, `Switch`, `2026-11-24-refactor/products/CreateProductPage.tsx`, `floating-range-calendar.tsx`, `src/components/shipping/ShippingAppSettingsPage.tsx`, `breadcrumb.tsx`, `tabs.tsx`, `ref_components`, `types/index.ts`, `phase4/components/abandoned-carts/AbandonedCartsPage.tsx`, `card.tsx`, `form.tsx`, `button-group.tsx`, `table.tsx`, `orders/ModulePage.tsx`, `ref_lib`, `ref_lib`, `phase4/components/orders/CreateOrderPage.tsx`, `src/components/orders/CreateOrderPage.tsx`, `phase4/components/returns/CreateReturnPage.tsx`, `phase4/components/discounts/CreateDiscountPage.tsx`, `native-select.tsx`, `DiscountsManagementPage.mid.tsx`, `2026-11-24-refactor/orders/OrdersManagementPage.tsx`, `phase4/components/settings/SettingsPage.tsx`, `SettingsPage.before-chips.tsx`, `phase4/components/shipping/ShippingPricing.tsx`, `PageContent.tsx`, `phase4/components/categories/CategoriesManagementPage.tsx`, `phase4/components/collections/CollectionsManagementPage.tsx`, `phase4/components/settings/StoreSettings.tsx`, `phase4/components/damaged/DamagedManagementPage.tsx`, `phase4/components/discounts/DiscountsManagementPage.tsx`, `phase4/components/customers/CustomersManagementPage.tsx`, `phase4/components/shipping/ShippingPolicies.tsx`, `phase4/components/products/ProductsManagementPage.tsx`, `ConfirmationSettings.after-step-removal.tsx`, `sheet.tsx`, `phase4/components/payments/PaymentAppSettingsPage.tsx`, `FloatingRangeCalendar`, `2026-11-24-refactor/settings/TrackingSettings.tsx`, `phase4/components/customers/CreateCustomerPage.tsx`, `phase4/components/returns/ReturnsManagementPage.tsx`?**
  _High betweenness centrality (0.122) - this node is a cross-community bridge._
- **Should `src/components/returns/ReturnsManagementPage.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10588235294117647 - nodes in this community are weakly interconnected._