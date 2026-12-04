# Graph Report - koko  (2026-12-04)

## Corpus Check
- 1429 files · ~3,013,298 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 49 file(s) not represented in the graph (top: (none) 10, .xml 7, .otf 5)

## Summary
- 6872 nodes · 28793 edges · 243 communities (200 shown, 43 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 1985 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `e7c0eae8`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- api/main.go
- Store
- react-router-dom
- package.json
- ReturnsManagementPage.tsx
- sidebar.tsx
- DamagedManagementPage.tsx
- Piasters
- ref_lucide_react
- context.Context
- step
- github.com/google/uuid.UUID
- Service
- .Register
- testing.T
- compilerOptions
- time.Time
- components.json
- session.dart
- compilerOptions
- 07. Current state
- formatMoney
- github.com/jackc/pgx/v5/pgxpool.Pool
- 3. Merchant Admin API (`/api/v1/admin/*`)
- ProductsManagementPage.tsx
- Open
- StatelessWidget
- 2. Core Architectural Decisions (ADRs)
- time.Duration
- app-sidebar.tsx
- 3. PostgreSQL Table Specifications
- .runTenant
- transfers_screen.dart
- cartService.ts
- Internal
- landing-site/package.json
- .oxlintrc.json
- productService.ts
- tsconfig.json
- 00. Working method
- 06. Quality Engineering, Testing & Verification Standards
- koko: e-commerce platform for merchants in Egypt
- storefront/package.json
- storefront/src/App.tsx
- data-table/index.ts
- OrderPage.tsx
- graphify-update.mjs
- main.dart
- PGStore
- lib/tatweel.ts
- env
- StoreLoader.tsx
- net/http.ResponseWriter
- Instructions for every AI model and tool working on koko
- GEMINI.md
- PageContent.tsx
- setup_store.dart
- useCollection
- Store
- ImportDialog.tsx
- storeConfig
- env
- TenantID
- main
- net/http.Handler
- .List
- appear.dart
- receipt_template.dart
- Store
- 1. Folder map
- PaymentAppsPage.tsx
- koko_theme.dart
- dependencies
- net/http.Request
- Handler
- ref_react
- waybill.ts
- mark_screen.dart
- NewPGStore
- RequireStore
- device.dart
- senders_screen.dart
- PGStore
- سجل تقدم بناء الباك إند (koko)
- manager
- NewHandler
- intro_screen.dart
- 6. Phases (in this order; finish and check each before the next)
- sim_flow.dart
- offline_banner.dart
- bindings.go
- types.ts
- Credentials
- Shipment
- TestStoredTierFollowsTheRating
- syncStock
- settings_screen.dart
- package:flutter/material.dart
- lib.ts
- PolicyLayout.tsx
- 5. What to test (in this order; nothing is left out)
- storefront/src/main.tsx
- manager.go
- DecodeJSON
- api_client.dart
- permissions_screen.dart
- tatweel.dart
- Handler
- .List
- sender.go
- KokoService.kt
- KokoService
- floating_nav.dart
- In English
- Handler
- koko-done/main.go
- newManager
- MessageTemplates.tsx
- .configureFlutterEngine
- compilerOptions
- compilerOptions
- with
- Adapter
- Adapter
- stub
- .Update
- Handler
- .create
- .application
- ReceiptNotificationService.kt
- mail.go
- Registry
- Production transformation plan
- Handler
- SmsReceiver.kt
- 10. Server access and what runs there
- 2026-11-30: the first load test
- postgres
- net/http.Client
- .ApplyInTx
- Client
- ExportColumnsPrompt.tsx
- landing-site/src/App.tsx
- Faq.tsx
- PaymentBadgesRow
- landing-site/src/main.tsx
- newAPI
- TestCompaniesOneMethodPerGovernorate
- Handler
- koko.js
- dots_spinner.dart
- Capabilities
- Sealer
- outputs
- inputs
- Cache
- Handler
- landing-site/src/components/Footer.tsx
- ShipmentRequest
- adr/README.md
- jobs
- dashboard
- Client
- Adapter
- copy-rules.mjs
- content.ts
- Status
- .Remit
- NOW: the baton between sessions
- koko project map
- .Save
- Handler
- scripts
- landing-site/src/components/Navbar.tsx
- MatchStatement
- Load
- 05. Security
- e2e/package.json
- api
- env
- TestCustomerTiers
- recovery_settings.go
- save.test.ts
- Order lifecycle (agreed with the owner, 2026-11-25)
- 12. Troubleshooting and recovery
- .GateRoute
- Hub
- TestDeliveries
- .prettierrc.json
- dev-api.sh
- card.test.ts
- vite-env.d.ts
- 09. Environment variables
- landing-site
- storefront
- loadtest.yml
- load
- steps
- with
- urlEntry
- spec.go
- handoff-status.mjs
- landing-site/src/components/Hero.tsx
- koko-monitor.sh
- koko-done
- rule
- Changelog
- حزمة الثيمات (144 ثيم)
- deploy-api.sh
- deploy-koko-done.sh
- big_orders
- big_products
- concurrency
- slow_ms
- stores
- ValidationError
- ValidationError
- LaunchImage.imageset/README.md
- koko-pay/README.md
- deps/package.json
- deploy-storefront.sh
- install-ops.sh
- koko-backup.sh
- koko-restore-test.sh
- server-setup.sh
- PROMPT_OPENCODE.md
- loadtest/README.md
- reset.sh
- test-quiet.sh
- testdb.sh
- koko/services/api
- koko/services/koko-done

## God Nodes (most connected - your core abstractions)
1. `WithTenantTx()` - 242 edges
2. `Piasters` - 175 edges
3. `Card()` - 159 edges
4. `formatMoney()` - 133 edges
5. `errorMessage()` - 129 edges
6. `TenantID()` - 128 edges
7. `Open()` - 101 edges
8. `Field()` - 100 edges
9. `Internal()` - 99 edges
10. `cn` - 96 edges

## Surprising Connections (you probably didn't know these)
- `6.9 The notification system, complete and consistent` --references--> `Toaster()`  [INFERRED]
  PROMPT_MUSE.md → apps/admin-dashboard/src/components/ui/toaster.tsx
- `3. How a page is shown` --references--> `useActivePage()`  [INFERRED]
  docs/08_PROJECT_STRUCTURE.md → apps/admin-dashboard/src/hooks/use-active-page.ts
- `ADR-009: Money in integer piasters` --references--> `formatMoney()`  [INFERRED]
  docs/adr/009-money-in-piasters.md → apps/admin-dashboard/src/lib/money.ts
- `3.z Live stream (implemented 2026-11-26, O7)` --references--> `needsActionReason()`  [INFERRED]
  docs/04_API_CONTRACTS.md → apps/admin-dashboard/src/lib/order-flow/rules.ts
- `3. Keeping stores apart (tenant isolation)` --references--> `WithTenantTx()`  [INFERRED]
  docs/05_SECURITY.md → services/api/internal/db/db.go

## Import Cycles
- 2-file cycle: `services/api/internal/customers/pgstore_pg_test.go -> services/api/internal/customers/tiers_pg_test.go -> services/api/internal/customers/pgstore_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/confirmation.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/create.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/deposit_rule_test.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/effects.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/engine_delivery.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/engine_money.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/flags.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/list.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/rating_pg_test.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/rules.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/store.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/store_pg_test.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/transfers.go -> services/api/internal/customers/tiers_pg_test.go`
- 2-file cycle: `services/api/internal/db/isolation_pg_test.go -> services/api/internal/platform/testdb/testdb.go -> services/api/internal/db/isolation_pg_test.go`
- 2-file cycle: `services/api/internal/db/migrate_pg_test.go -> services/api/internal/platform/testdb/testdb.go -> services/api/internal/db/migrate_pg_test.go`
- 2-file cycle: `services/api/internal/events/live_pg_test.go -> services/api/internal/orders/live.go -> services/api/internal/events/live_pg_test.go`
- 3-file cycle: `services/api/internal/customers/pgstore_pg_test.go -> services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/create.go -> services/api/internal/customers/pgstore_pg_test.go`
- 3-file cycle: `services/api/internal/customers/pgstore_pg_test.go -> services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/store_pg_test.go -> services/api/internal/customers/pgstore_pg_test.go`
- 3-file cycle: `services/api/internal/customers/pgstore_pg_test.go -> services/api/internal/customers/tiers_pg_test.go -> services/api/internal/orders/transfers.go -> services/api/internal/customers/pgstore_pg_test.go`

## Communities (243 total, 43 thin omitted)

### Community 0 - "api/main.go"
Cohesion: 0.08
Nodes (43): PermanentError, createEmployeeReq, ctxKey, emailChangeReq, loginReq, passwordChangeReq, Permission, permsKey (+35 more)

### Community 1 - "Store"
Cohesion: 0.03
Nodes (75): ActionRule, AvailableAction, BulkItem, BulkResult, CreateRequest, derivedRow, Flags, flowSettings (+67 more)

### Community 2 - "react-router-dom"
Cohesion: 0.12
Nodes (18): App(), ScrollToTop(), HomeSubTab, AppHeader(), BottomBar(), BottomBarsHost(), PageLoading(), Separator() (+10 more)

### Community 3 - "package.json"
Cohesion: 0.05
Nodes (60): dependencies, clsx@^2.1.1, cn@^0.5.2, date-fns@^4.4.0, @dawod/thmanyah-font-web@1.2.0, jsbarcode@3.12.3, lucide-react@^1.78.0, qrcode@^1.5.4 (+52 more)

### Community 4 - "ReturnsManagementPage.tsx"
Cohesion: 0.06
Nodes (89): Body(), CaseMoneyDialog(), CaseMoneyRequest, Body(), InspectRequest, InspectReturnDialog(), Props, ReturnRow() (+81 more)

### Community 5 - "sidebar.tsx"
Cohesion: 0.08
Nodes (30): class-variance-authority@^0.7.1, radix-ui@^1.8.1, PlatformBrand(), Button(), buttonVariants, Input(), Sheet(), SheetContent() (+22 more)

### Community 6 - "DamagedManagementPage.tsx"
Cohesion: 0.03
Nodes (221): AbandonedCartsPage(), CARTS_LIST, CartRow(), Props, activityLabel(), CART_CSV_COLUMNS, cartListQuery(), DEFAULT_FIRST (+213 more)

### Community 7 - "Piasters"
Cohesion: 0.03
Nodes (109): Campaign, Source, Receivable, ShipOrder, ProductFAQ, ProductFeature, ProductStorePage, ProductVariant (+101 more)

### Community 8 - "ref_lucide_react"
Cohesion: 0.04
Nodes (178): RecoveryMessageBlock(), RecoveryOptions(), addRowBtnCls, Chips(), decimalDigits(), Field(), FieldError(), FieldErrors (+170 more)

### Community 9 - "context.Context"
Cohesion: 0.03
Nodes (50): Health, Link, LogEntry, Spend, Store, Counts, emailSetter, memAuthStore (+42 more)

### Community 10 - "step"
Cohesion: 0.04
Nodes (77): StockItem, StockRef, ActionInput, bulkRequest, matchCandidate, matchKind, matchReceipt, Poll (+69 more)

### Community 11 - "github.com/google/uuid.UUID"
Cohesion: 0.05
Nodes (36): MemStore, PGStore, Store, AuditEntry, AuditPage, Decision, fixture, manager (+28 more)

### Community 12 - "Service"
Cohesion: 0.05
Nodes (49): Category, Product, ProductShipping, Customer, Rating, BlockedText(), IsEgyptMobile(), NormalizePhone() (+41 more)

### Community 13 - ".Register"
Cohesion: 0.05
Nodes (54): OrderRemitter, PGStore, Actor, ReplacementItem, CaseMoney, FieldErrors, ListParams, MoneyChoices (+46 more)

### Community 14 - "testing.T"
Cohesion: 0.05
Nodes (66): codePurpose, codeEmail(), TestCodeEmailFontAndTone(), TestCodeEmailSaysItsPurpose(), TestRolesUseKnownPermissions(), escapeLike(), TestEscapeLike(), TestCategoryRenameAndDeletePropagatesToProducts() (+58 more)

### Community 15 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+12 more)

### Community 16 - "time.Time"
Cohesion: 0.04
Nodes (37): Profile, Cart, ListParams, ListParams, Page, Summary, Tile, fakeIssuer (+29 more)

### Community 17 - "components.json"
Cohesion: 0.11
Nodes (17): aliases, components, hooks, lib, ui, utils, iconLibrary, rsc (+9 more)

### Community 18 - "session.dart"
Cohesion: 0.03
Nodes (52): api, _authKey, _ch, _clear, email, enter, freshSignIn, fromJson (+44 more)

### Community 19 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 20 - "07. Current state"
Cohesion: 0.17
Nodes (11): 07. Current state, 1. What is live now, 2. Parts of the system, 4. Backend (`services/api`), 5. Store and intro page, 6. koko Pay (`apps/koko-pay`), 7. Run, check and deploy, 8. Known gaps (checked 2026-11-28) (+3 more)

### Community 21 - "formatMoney"
Cohesion: 0.05
Nodes (77): CartsSummary(), Props, FilterDef, chipCls(), Stat(), CarriersReport(), homeMetrics(), HomeHero() (+69 more)

### Community 22 - "github.com/jackc/pgx/v5/pgxpool.Pool"
Cohesion: 0.05
Nodes (52): Handler, Store, Migration, stored, Server, Tokens, Handler, RedisLimiter (+44 more)

### Community 23 - "3. Merchant Admin API (`/api/v1/admin/*`)"
Cohesion: 0.06
Nodes (31): 02. Functional & Non-Functional Requirements Specification, 1. Business Vision & Platform Scope, 2.1 Multi-Tenancy, Auth & Security, 2.3 Money Ledger & Wallet Transfers (`ledger.ts`, `transfers.ts`, `payment-status.ts`), 2.4 WhatsApp Confirmation (`confirmation.ts` & `services/koko-done`), 2.5 Shipping, Carrier Billing & COD Collections (`integrations-store.ts`, `collections-store.ts`), 2.6 Returns, Exchanges, Lost Shipments & Damaged Goods (`returns-store.ts`, `damaged-store.ts`), 2.7 Catalog, Customers, Discounts, Abandoned Carts & Ad Tracking (+23 more)

### Community 24 - "ProductsManagementPage.tsx"
Cohesion: 0.06
Nodes (75): categoryCsvColumns(), getCategoryId(), matchesCategory(), PAGE_SIZE, priceLabel(), STATUSES, statusOf(), CategoryPreviewDialog() (+67 more)

### Community 25 - "Open"
Cohesion: 0.10
Nodes (57): TestOrderEventsReachTheDashboard(), hasAction(), TestAssignCarrierAndLabel(), TestShipToCourier(), linkWhatsApp(), markOutboxSent(), outboxCount(), TestAutoCancelUnconfirmed() (+49 more)

### Community 26 - "StatelessWidget"
Cohesion: 0.04
Nodes (52): _Dots, _IntroPage, _TopButton, _ReceiptCard, _Section, _UnreadCard, _AppTile, _SenderTile (+44 more)

### Community 27 - "2. Core Architectural Decisions (ADRs)"
Cohesion: 0.15
Nodes (12): 01. System Architecture & Technical Decisions, 1. High-Level Architecture Overview, 2. Core Architectural Decisions (ADRs), ADR-001: Backend Technology Selection, ADR-002: Frontend Architecture for Merchant Dashboard, ADR-003: Storefront Isolation (Pure Headless Strategy), ADR-004: Financial Ledger & Accounting System, ADR-005: Concurrency & Overselling Prevention (+4 more)

### Community 28 - "time.Duration"
Cohesion: 0.07
Nodes (24): Claims, CodeSender, DeviceVerifier, Handler, memSignupStore, PendingSignup, RedisSignupStore, SignupStore (+16 more)

### Community 29 - "app-sidebar.tsx"
Cohesion: 0.17
Nodes (20): AppSidebar(), AppSidebarProps, logout(), navSections, PAGE_PERMISSIONS, pageAllowed(), preloadPage(), NavItem (+12 more)

### Community 30 - "3. PostgreSQL Table Specifications"
Cohesion: 0.13
Nodes (14): 03. Database Schema & Data Integrity Architecture, 1. Core Conventions, 2. Entity Relationship Overview, 3.1 Auth, Tenants & Idempotency, 3.2 Settings & Integrations, 3.3 Catalog & Discounts, 3.4 Customers, 3.5 Orders, Ledger, Transfers & History (+6 more)

### Community 31 - ".runTenant"
Cohesion: 0.05
Nodes (29): Config, Event, EventSwitches, Item, orderRow, Pixel, PublicConfig, PublicPixel (+21 more)

### Community 32 - "transfers_screen.dart"
Cohesion: 0.04
Nodes (50): amount, body, channel, channelOf, clear, copyWith, formatAmount, fromJson (+42 more)

### Community 33 - "cartService.ts"
Cohesion: 0.08
Nodes (45): DELIVERY_FIELDS, planForMethod(), useCheckout(), Home, currentAttribution(), BASE_URL, findStore(), koko (+37 more)

### Community 34 - "Internal"
Cohesion: 0.07
Nodes (14): Handler, Handler, Handler, Handler, Handler, hostOnly(), NewHandler(), period() (+6 more)

### Community 35 - "landing-site/package.json"
Cohesion: 0.05
Nodes (53): dependencies, @dawod/thmanyah-font-web@1.2.0, lucide-react@^0.546.0, motion@^12.23.24, react@^19.0.1, react-dom@^19.0.1, react-icons@^5.7.0, react-router-dom@^7.17.0 (+45 more)

### Community 36 - ".oxlintrc.json"
Cohesion: 0.33
Nodes (5): plugins, rules, react/only-export-components, react/rules-of-hooks, $schema

### Community 37 - "productService.ts"
Cohesion: 0.10
Nodes (39): BestSellersSectionComponent(), BestSellersSectionProps, ProductItem, LimeSectionDivider(), NotFoundPage(), NotFoundPageProps, ProductDetailsPage(), ProductDetailsPageProps (+31 more)

### Community 38 - "tsconfig.json"
Cohesion: 0.40
Nodes (4): compilerOptions, paths, files, references

### Community 39 - "00. Working method"
Cohesion: 0.40
Nodes (4): 00. Working method, Engineering principles, How to work, Where things are (one place per fact)

### Community 40 - "06. Quality Engineering, Testing & Verification Standards"
Cohesion: 0.40
Nodes (4): 06. Quality Engineering, Testing & Verification Standards, 1. Quality Gates (Mandatory Before Production), 2. Load & Concurrency Benchmark Standards, 3. Current verification (checked 2026-11-27)

### Community 41 - "koko: e-commerce platform for merchants in Egypt"
Cohesion: 0.33
Nodes (5): GitHub, koko: e-commerce platform for merchants in Egypt, Layout, Run locally, Start here

### Community 42 - "storefront/package.json"
Cohesion: 0.06
Nodes (48): dependencies, @dawod/thmanyah-font-web@1.2.0, lenis@^1.3.26, lucide-react@^0.546.0, motion@^12.23.24, react@^19.0.1, react-dom@^19.0.1, @tailwindcss/vite@^4.1.14 (+40 more)

### Community 43 - "storefront/src/App.tsx"
Cohesion: 0.10
Nodes (34): App(), ViewMode, ArtistSection(), BackgroundGlows, BestSellersSection, CartItemsStep(), CartPage(), CartPageProps (+26 more)

### Community 44 - "data-table/index.ts"
Cohesion: 0.02
Nodes (207): APPROVAL_COPY, ApprovalPrompt(), ImportButton(), ImportDialog(), APPROVAL_NEEDED_MESSAGE, ApprovalDialog(), currentActor(), Pending (+199 more)

### Community 45 - "OrderPage.tsx"
Cohesion: 0.10
Nodes (32): CartItemsStepProps, DeliveryStep(), FieldError(), OrderSummary(), OrderSummaryProps, Row(), copyToClipboard(), PaymentStep() (+24 more)

### Community 46 - "graphify-update.mjs"
Cohesion: 0.15
Nodes (10): changedSince(), graphify, src, stamp, input, lines, nowPath, root (+2 more)

### Community 47 - "main.dart"
Cohesion: 0.05
Nodes (26): AppShell, _AppShellState, backgroundMain, build, createState, didChangeAppLifecycleState, dispose, initState (+18 more)

### Community 48 - "PGStore"
Cohesion: 0.11
Nodes (20): PGStore, ShippingBilling, accountOpen(), chargeText(), keepAccount(), modeChangeAllowed(), usesBalance(), usesOwed() (+12 more)

### Community 49 - "lib/tatweel.ts"
Cohesion: 0.42
Nodes (8): JOINS_NEXT, LAM_ALEF, skipped(), startTatweel(), stretchNode(), stretchPlaceholder(), stretchText(), stretchWord()

### Community 50 - "env"
Cohesion: 0.05
Nodes (40): concurrency, cancel-in-progress, group, run, defaults, env, runs-on, steps (+32 more)

### Community 51 - "StoreLoader.tsx"
Cohesion: 0.10
Nodes (31): Footer(), goSection(), NavbarComponent(), NavbarProps, SplashScreen(), SplashScreenProps, State, StoreLoader() (+23 more)

### Community 52 - "net/http.ResponseWriter"
Cohesion: 0.10
Nodes (14): recorder, CoverageError, Handler, coverageErrors(), NewHandler(), tenantFrom(), writeAccountOpen(), ValidKind() (+6 more)

### Community 53 - "Instructions for every AI model and tool working on koko"
Cohesion: 0.50
Nodes (3): 1. Rules, 2. Continue, never start over, Instructions for every AI model and tool working on koko

### Community 55 - "PageContent.tsx"
Cohesion: 0.09
Nodes (36): RecordGate(), NotBuiltPage(), AbandonedCartsPage, ActivePage, CategoriesManagementPage, CollectionsManagementPage, CreateCategoryPage, CreateCustomerPage (+28 more)

### Community 56 - "setup_store.dart"
Cohesion: 0.05
Nodes (37): addTemplate, api, app, appId, carrier, chooseSenders, chooseSim, ChosenSim (+29 more)

### Community 57 - "useCollection"
Cohesion: 0.04
Nodes (115): Body(), FeesBreakdown(), RemitDialog(), detailsDangerBtn, DetailsHeader(), detailsPrimaryBtn, detailsSecondaryBtn, GovernorateSelect() (+107 more)

### Community 58 - "Store"
Cohesion: 0.09
Nodes (13): AccountKeys, ACMEIssuer, Challenges, fakeResolver, Resolver, result, row, Store (+5 more)

### Community 60 - "ImportDialog.tsx"
Cohesion: 0.09
Nodes (42): Body(), fieldsOf(), ImportRow, ImportSpec, loadSaved(), Phase, saveMapping(), GOV_NAMES (+34 more)

### Community 61 - "storeConfig"
Cohesion: 0.11
Nodes (31): CrossedMarqueeDivider(), Hero(), HeroProps, columns(), dup2(), dup3(), HeroNftGallery(), HeroNftGalleryProps (+23 more)

### Community 62 - "env"
Cohesion: 0.05
Nodes (37): concurrency, cancel-in-progress, group, if, name, permissions, runs-on, steps (+29 more)

### Community 63 - "TenantID"
Cohesion: 0.15
Nodes (17): PermissionStore, 2. Who may do what, Handler, ClaimsFromContext(), TenantID(), Can(), RequiredPermissions(), RequirePermissions() (+9 more)

### Community 64 - "main"
Cohesion: 0.12
Nodes (33): Worker, main(), NewSender(), NewWorker(), TestUnparsablePayloadFailsOnce(), NewPGStore(), newDiscountTenant(), TestFindByCodePropagatesReadErrors() (+25 more)

### Community 65 - "net/http.Handler"
Cohesion: 0.10
Nodes (17): Approval, Action, Gate, Handler, Route, ApprovalFrom(), WithApproval(), RequireRole() (+9 more)

### Community 66 - ".List"
Cohesion: 0.11
Nodes (8): Handler, Store, Handler, NewHandler(), writeStoreError(), decode(), NewHandler(), writeError()

### Community 67 - "appear.dart"
Cohesion: 0.08
Nodes (29): KokoPayApp, _KokoPayAppState, IntroScreen, _IntroScreenState, LoginScreen, _LoginScreenState, TransfersScreen, _TransfersScreenState (+21 more)

### Community 68 - "receipt_template.dart"
Cohesion: 0.06
Nodes (33): after, _amount, amountOf, Anchor, arabic, at, b, before (+25 more)

### Community 69 - "Store"
Cohesion: 0.10
Nodes (19): Cached(), FromContext(), retryAfter(), TestNormalizeHost(), insertKey(), newKey(), NormalizeHost(), origins() (+11 more)

### Community 70 - "1. Folder map"
Cohesion: 0.18
Nodes (10): 08. Project structure, 1.1 `hooks/`, 1.5 `components/ui/`, 1. Folder map, 2. How a module is organised, 3. How a page is shown, 5.1 `apps/storefront/src`, 5.2 `services/api` (+2 more)

### Community 71 - "PaymentAppsPage.tsx"
Cohesion: 0.05
Nodes (77): CarrierAccountsCard(), AppCard(), AppStoreCopy, AppStorePage(), PaymentAppsPage(), ShippingAppsPage(), PrepaySummaryCard(), AddShippingDialog() (+69 more)

### Community 72 - "koko_theme.dart"
Cohesion: 0.06
Nodes (31): badge, base, border, borderStrong, brand, brandHover, brandLight, brandLightText (+23 more)

### Community 73 - "dependencies"
Cohesion: 0.06
Nodes (32): dependencies, connectivity_plus, flutter, flutter_localizations, flutter_secure_storage, flutter_svg, font_awesome_flutter, http (+24 more)

### Community 74 - "net/http.Request"
Cohesion: 0.18
Nodes (11): clearSession(), secureRequest(), clientIP(), TestClientIP(), cartID(), writeError(), TenantID(), readImage() (+3 more)

### Community 75 - "Handler"
Cohesion: 0.11
Nodes (7): Handler, OrderSource, Remitter, envOf(), failure(), nullJSON(), saveShipment()

### Community 76 - "ref_react"
Cohesion: 0.02
Nodes (253): RecoveryMessagesCard(), AuthGate(), ResetPasswordForm(), SignInPage(), fieldsOf(), SignUpPage(), CreateCategoryPage(), Pending (+245 more)

### Community 77 - "waybill.ts"
Cohesion: 0.15
Nodes (24): Kind, Pending, PrintPaperPrompt(), place(), printCourierSheet(), rollList(), table(), base() (+16 more)

### Community 78 - "mark_screen.dart"
Cohesion: 0.07
Nodes (26): _amountAt, build, _chosen, createState, initState, _Kind, label, _list (+18 more)

### Community 79 - "NewPGStore"
Cohesion: 0.08
Nodes (30): TestLoadConfigPropagatesReadErrors(), TestClickNotFoundVersusFailure(), NewStore(), TestPerformanceDeliveredSkipsFullReturns(), TestSources(), TestCounts(), TestRegisterSavesStoreJSONBuiltByTheEncoder(), TestPasswordChangeEndsOlderSignIns() (+22 more)

### Community 80 - "RequireStore"
Cohesion: 0.09
Nodes (24): Issuer, Worker, newTestStore(), register(), runUntilChecked(), TestByHost(), TestDomainLifecycle(), TestSaveResultNeedsSameWww() (+16 more)

### Community 81 - "device.dart"
Cohesion: 0.07
Nodes (26): address, body, carrier, _ch, chooseNotificationApps, chosen, count, d (+18 more)

### Community 82 - "senders_screen.dart"
Cohesion: 0.08
Nodes (20): NotificationApp, SmsSender, app, _apps, build, _chosen, createState, initState (+12 more)

### Community 83 - "PGStore"
Cohesion: 0.16
Nodes (8): PGStore, Store, mapErr(), minSubtotalArg(), scan(), NormalizeCode(), FindInTx(), UseInTx()

### Community 84 - "سجل تقدم بناء الباك إند (koko)"
Cohesion: 0.08
Nodes (24): Domain move to cocoorders.com (2026-11-30, #132), Earlier work, Moved from 07_CURRENT_STATE.md on 2026-11-30 (finished work, kept as history), O0: الاختبارات التلقائية (2026-11-26), O1: حفظ الطلبات وعرضها (2026-11-26), O2: خطوات الطلب (2026-11-26، شغل محلي), O3: تحويلات المحافظ (2026-11-26، شغل محلي), O4: تأكيد الطلبات بالواتساب (2026-11-26، شغل محلي) (+16 more)

### Community 85 - "manager"
Cohesion: 0.17
Nodes (4): memoryHits, memoryLimit, manager, session

### Community 86 - "NewHandler"
Cohesion: 0.13
Nodes (20): newMemAuthStore(), newMemSignupStore(), TestAuthHandlersAndRBAC(), TestLoginAnswersMissingAndStoppedTheSame(), TestSignupStartRefusesBrokenLookup(), TestSignupWrongCodeLimit(), NewHandler(), RequireAuth() (+12 more)

### Community 87 - "intro_screen.dart"
Cohesion: 0.08
Nodes (22): active, build, count, createState, dispose, _go, _hideForGood, _hideKey (+14 more)

### Community 88 - "6. Phases (in this order; finish and check each before the next)"
Cohesion: 0.08
Nodes (24): 0. Start with a blank memory (most important rule), 0b. Work without stopping, and never lower the quality, 0c. Quality rules (the bar for every line you write or keep), 1. What koko is (read it in the code, then confirm it), 2. How you deliver, 4. Set up and measure the baseline before changing anything, 5. The review method (line by line, word by word), 6.10 Final check (+16 more)

### Community 89 - "sim_flow.dart"
Cohesion: 0.08
Nodes (23): WalletNumber, action, build, chooseSim, detail, _error, false, icon (+15 more)

### Community 90 - "offline_banner.dart"
Cohesion: 0.09
Nodes (15): build, ContactLinks, facebook, KokoContacts, website, whatsapp, build, createState (+7 more)

### Community 91 - "bindings.go"
Cohesion: 0.14
Nodes (19): Bindings(), esc(), productMap(), quantity(), Check(), getEngine(), Render(), expandLiquid() (+11 more)

### Community 92 - "types.ts"
Cohesion: 0.11
Nodes (21): categories, loadAllProducts(), loadStoreData(), products, ApiAreaQuote, ApiCategory, ApiGovernorateQuote, ApiPaymentMethod (+13 more)

### Community 94 - "Credentials"
Cohesion: 0.20
Nodes (6): Credentials, Resolver, Adapter, base(), statusOf(), TestAdapterAgainstLocalMylerz()

### Community 95 - "Shipment"
Cohesion: 0.15
Nodes (10): Adapter, Carrier, Event, HookParser, Shipment, message(), norm(), ParseWebhook() (+2 more)

### Community 96 - "TestStoredTierFollowsTheRating"
Cohesion: 0.09
Nodes (21): ListParams, 3.3 Catalog, customers and discounts, atoiOr(), ParseListParams(), TestStats(), atoiOr(), ParseListParams(), TestListPage() (+13 more)

### Community 97 - "syncStock"
Cohesion: 0.16
Nodes (11): Item, ListParams, Page, Store, Summary, scan(), AttentionReason(), escapeLike() (+3 more)

### Community 98 - "settings_screen.dart"
Cohesion: 0.12
Nodes (12): Merchant, build, HomeScreen, session, showSoonSheet, _StatusCard, _AccountCard, build (+4 more)

### Community 99 - "package:flutter/material.dart"
Cohesion: 0.10
Nodes (7): main, main, main, a, b, main, main

### Community 100 - "lib.ts"
Cohesion: 0.20
Nodes (12): apiStore(), ar(), mailedCode(), order, readyStore(), signUp(), unique(), BODIES (+4 more)

### Community 101 - "PolicyLayout.tsx"
Cohesion: 0.18
Nodes (14): PolicyBlock(), Section(), Text(), googleDataSection, Policy, POLICY_EMAIL, PolicyItem, PolicySection (+6 more)

### Community 102 - "5. What to test (in this order; nothing is left out)"
Cohesion: 0.10
Nodes (20): 0. Start with a blank memory, 1. Work without stopping, with no drop in quality, 2. Safety rules on a live platform (never break these), 3. Your test setup (given by the owner; ask for nothing else), 4. How to test and how to record, 5.10 Developer side (only if the owner's setup includes it), 5.11 Across everything, 5.1 Intro site `https://cocoorders.com/` (+12 more)

### Community 103 - "storefront/src/main.tsx"
Cohesion: 0.15
Nodes (11): ErrorBoundary, Props, State, JOINS_NEXT, LAM_ALEF, skipped(), startTatweel(), stretchNode() (+3 more)

### Community 104 - "manager.go"
Cohesion: 0.17
Nodes (8): pollMemory, sentPoll, status, choiceOf(), keepPollSecret(), TestChoiceOf(), TestOnlyTheFirstVoteCounts(), TestPollMemoryFallsBackToDefaults()

### Community 105 - "DecodeJSON"
Cohesion: 0.23
Nodes (5): Handler, DecodeJSON(), actor(), NewHandler(), writeError()

### Community 106 - "api_client.dart"
Cohesion: 0.11
Nodes (14): apiBase, ApiClient, ApiError, appVersion, authorization, code, fields, _headers (+6 more)

### Community 107 - "permissions_screen.dart"
Cohesion: 0.11
Nodes (14): PermInfo, build, createState, didChangeAppLifecycleState, dispose, granted, info, initState (+6 more)

### Community 108 - "tatweel.dart"
Cohesion: 0.11
Nodes (14): _arabicRun, build, _diacritic, _joinsNext, KText, _lamAlef, letters, strength (+6 more)

### Community 109 - "Handler"
Cohesion: 0.22
Nodes (5): Handler, NewHandler(), validateProduct(), writeStoreError(), actorOf()

### Community 110 - ".List"
Cohesion: 0.18
Nodes (9): PGStore, tabSQL(), blockReason(), countTiers(), mapErr(), prefixed(), scan(), scanRated() (+1 more)

### Community 111 - "sender.go"
Cohesion: 0.16
Nodes (6): pollSpec, sender, sendJob, TestNumbersFallback(), newSender(), numbersFallback()

### Community 114 - "floating_nav.dart"
Cohesion: 0.11
Nodes (14): build, _c, createState, didUpdateWidget, dispose, _from, icon, index (+6 more)

### Community 115 - "In English"
Cohesion: 0.11
Nodes (17): 15. Developer guide: connect any store to koko, A full order in five calls, Errors, In English, Keys, Limits, The easiest way: one line, Webhooks (+9 more)

### Community 116 - "Handler"
Cohesion: 0.17
Nodes (7): Domain, Handler, Record, IsApex(), Records(), TestRecords(), NewHandler()

### Community 117 - "koko-done/main.go"
Cohesion: 0.16
Nodes (8): config, sessionTable, loadConfig(), seconds(), env(), main(), must(), newSessionTable()

### Community 118 - "newManager"
Cohesion: 0.15
Nodes (8): Event, publisher, TestBadStoreIdIsRefused(), newPublisher(), newManager(), newTestSession(), stopped(), TestDropIfCurrentOnlyForgetsItsOwnSession()

### Community 119 - "MessageTemplates.tsx"
Cohesion: 0.23
Nodes (14): Confirmation, Editor(), MESSAGES, MessageTemplates(), Preview(), SAMPLE, WaText(), DEFAULT_MESSAGES (+6 more)

### Community 121 - "compilerOptions"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+7 more)

### Community 122 - "compilerOptions"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+7 more)

### Community 123 - "with"
Cohesion: 0.23
Nodes (16): steps, steps, steps, steps, steps, id, name, run (+8 more)

### Community 124 - "Adapter"
Cohesion: 0.20
Nodes (8): Piasters(), firstMessage(), New(), norm(), statusOf(), TestAdapterAgainstLocalShipBlu(), Adapter, named

### Community 125 - "Adapter"
Cohesion: 0.27
Nodes (9): Adapter, created, notification, authFailed(), clientInfo(), New(), notes(), statusOf() (+1 more)

### Community 127 - ".Update"
Cohesion: 0.25
Nodes (6): Handler, Validate(), decode(), invalid(), NewHandler(), writeStoreError()

### Community 128 - "Handler"
Cohesion: 0.22
Nodes (8): Handler, HostLookup, NewHandler(), PlatformRobots(), Robots(), slugOf(), TestRobots(), writeXML()

### Community 129 - ".create"
Cohesion: 0.23
Nodes (5): ValidPermissions(), allKeys(), emailTaken(), Handler, memberReq

### Community 130 - ".application"
Cohesion: 0.15
Nodes (5): AppDelegate, RunnerTests, Flutter, UIKit, XCTest

### Community 132 - "mail.go"
Cohesion: 0.23
Nodes (5): memSender, Message, Sender, domainOf(), NewSender()

### Community 133 - "Registry"
Cohesion: 0.19
Nodes (12): Registry, Registry(), New(), TestAdapterAgainstLocalBosta(), TestResolveFromBostaLists(), newStub(), TestCapabilitiesJSONNames(), TestStubCarriersLifecycle() (+4 more)

### Community 134 - "Production transformation plan"
Cohesion: 0.14
Nodes (13): 1. What koko is, 2. Target architecture (decision: keep and harden, no rewrite), 2b. Scale target (owner, 2026-12-02: "the only thing that limits me is the server size"), 3. Audit findings (2026-12-02 discovery; the code units add more as they go), 4. Roadmap (order of work), 5. Testing strategy, 6. Deployment strategy (in place, verified 2026-12-02), 7. Readiness gate (+5 more)

### Community 137 - "10. Server access and what runs there"
Cohesion: 0.15
Nodes (12): 10. Server access and what runs there, Accounts, Automatic deploy from GitHub (owner, 2026-11-27), Backups and monitoring (`deploy/ops/`, install with `bash deploy/ops/install-ops.sh <email>`), Deploy (owner's yes each time, from `D:/koko` in Git Bash), Domain move (2026-11-30, owner's go-ahead), nginx, Releases (what runs now) (+4 more)

### Community 138 - "2026-11-30: the first load test"
Cohesion: 0.15
Nodes (12): 2026-11-30: the first load test, 2026-12-03: on GitHub, before and after the fixes of quality P01, 2026-12-03, strict run (PR #33), Customer store pages: hold up, Load test results, Merchant dashboard: breaks with big stores, Next steps (proposals, nothing changed yet), Results (+4 more)

### Community 139 - "postgres"
Cohesion: 0.15
Nodes (13): services, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, env, image, options, ports (+5 more)

### Community 140 - "net/http.Client"
Cohesion: 0.23
Nodes (11): endpoint, stat, store, column(), endpoints(), giveKeys(), loadStores(), main() (+3 more)

### Community 142 - "Client"
Cohesion: 0.27
Nodes (3): NewHandler(), Client, Handler

### Community 143 - "ExportColumnsPrompt.tsx"
Cohesion: 0.23
Nodes (10): chooseExportColumns(), ExportChoice, ExportColumn, ExportColumnsPrompt(), ExportFormat, loadShape(), Pending, target() (+2 more)

### Community 144 - "landing-site/src/App.tsx"
Cohesion: 0.33
Nodes (10): App(), LandingPage(), useScrollOnRoute(), Contact(), ContactCard(), Features(), PolicyPageView(), PrivacyPage() (+2 more)

### Community 145 - "Faq.tsx"
Cohesion: 0.20
Nodes (10): withBrand(), Faq(), FaqItem(), Faq, faqs, 1. Working method, 2. Language and copy, 3. Visual system (+2 more)

### Community 146 - "PaymentBadgesRow"
Cohesion: 0.29
Nodes (10): EasyKashBadge(), InstaPayBadge(), MastercardBadge(), MeezaBadge(), PaymentBadgesRow(), VisaBadge(), WalletsBadge(), PLAN_TIERS (+2 more)

### Community 147 - "landing-site/src/main.tsx"
Cohesion: 0.29
Nodes (8): JOINS_NEXT, LAM_ALEF, skipped(), startTatweel(), stretchNode(), stretchPlaceholder(), stretchText(), stretchWord()

### Community 148 - "newAPI"
Cohesion: 0.24
Nodes (7): apiError, auth(), fail(), newAPI(), reply(), normalizePhone(), TestNormalizePhone()

### Community 149 - "TestCompaniesOneMethodPerGovernorate"
Cohesion: 0.26
Nodes (10): TestCompaniesOneMethodPerGovernorate(), Conflicts(), numberOrder(), Serves(), ServingMethod(), company(), TestOldOverlapDoesNotBlockTheServingMethod(), TestOneMethodPerGovernorate() (+2 more)

### Community 151 - "koko.js"
Cohesion: 0.36
Nodes (10): attribution(), call(), captureAttribution(), cartId(), cookie(), KokoError(), load(), save() (+2 more)

### Community 152 - "dots_spinner.dart"
Cohesion: 0.18
Nodes (7): build, _c, color, createState, dispose, _dots, size

### Community 154 - "Sealer"
Cohesion: 0.20
Nodes (6): Sealer, sealer, TestSealerBindsAndHides(), bound(), NewSealer(), newSealer()

### Community 155 - "outputs"
Cohesion: 0.18
Nodes (11): outputs, permissions, runs-on, changes, api, dashboard, done, landing (+3 more)

### Community 156 - "inputs"
Cohesion: 0.18
Nodes (11): default, description, big, small_orders, small_products, workflow_dispatch, default, description (+3 more)

### Community 157 - "Cache"
Cohesion: 0.27
Nodes (6): New(), newTTLCache(), ttlCache, ttlItem, Cache, item

### Community 158 - "Handler"
Cohesion: 0.31
Nodes (4): Handler, Limiter, NewHandler(), NewHandler()

### Community 159 - "landing-site/src/components/Footer.tsx"
Cohesion: 0.42
Nodes (6): BRAND, BrandName(), Cta(), Footer(), Logo(), LINKS

### Community 160 - "ShipmentRequest"
Cohesion: 0.47
Nodes (3): Hook, Quote, ShipmentRequest

### Community 161 - "adr/README.md"
Cohesion: 0.20
Nodes (5): ADR-007: Modular monolith, ADR-008: One order engine on the server, ADR-009: Money in integer piasters, ADR-010: Deploy only through merged pull requests, Architecture decisions

### Community 162 - "jobs"
Cohesion: 0.20
Nodes (9): concurrency, cancel-in-progress, group, jobs, name, on, pull_request, push (+1 more)

### Community 163 - "dashboard"
Cohesion: 0.20
Nodes (10): defaults, defaults, if, name, needs, runs-on, run, dashboard (+2 more)

### Community 164 - "Client"
Cohesion: 0.24
Nodes (5): Client, escapePath(), hmacSHA256(), sign(), TestSignMatchesAWSExample()

### Community 165 - "Adapter"
Cohesion: 0.31
Nodes (5): New(), statusOf(), statusText(), TestAdapterAgainstLocalTurbo(), Adapter

### Community 166 - "copy-rules.mjs"
Cohesion: 0.22
Nodes (6): files, first, ROOTS, RULES, TATWEEL, walk()

### Community 167 - "content.ts"
Cohesion: 0.44
Nodes (5): FeatureIcon(), Highlights(), Feature, features, highlights

### Community 168 - "Status"
Cohesion: 0.25
Nodes (5): openShipment, ShipmentView, Status, TestStatusRules(), NextPoll()

### Community 169 - ".Remit"
Cohesion: 0.36
Nodes (3): Handler, actorFrom(), NewHandler()

### Community 170 - "NOW: the baton between sessions"
Cohesion: 0.22
Nodes (8): Done recently, Lanes (work in progress), Live releases, NOW: the baton between sessions, Open pull requests, Paused (continue only when the owner asks), <task name>, Waiting for the owner

### Community 171 - "koko project map"
Cohesion: 0.22
Nodes (8): 1. The parts, 2. How a request flows, 4. Dashboard (`apps/admin-dashboard/src`), 5. Store (`apps/storefront/src`), 6. Where to change what, 7. Checks and deploy, 8. Docs, one fact in one place, koko project map

### Community 172 - ".Save"
Cohesion: 0.36
Nodes (4): maskTracking(), mergeTracking(), TestTrackingSecrets(), Handler

### Community 174 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, build, dev, format, format:check, lint, preview, test

### Community 175 - "landing-site/src/components/Navbar.tsx"
Cohesion: 0.43
Nodes (6): Navbar(), TabLink(), NAV_TABS, NavTab, SECTION_IDS, useActiveTab()

### Community 176 - "MatchStatement"
Cohesion: 0.29
Nodes (7): Match, StatementLine, TestMatchStatementAndCSV(), TestMatchStatementSettlesOnce(), TestParseStatementCSVRefusesAbsurdAmounts(), MatchStatement(), ParseStatementCSV()

### Community 177 - "Load"
Cohesion: 0.29
Nodes (6): Config, ImagesConfig, envOr(), Load(), TestBaseDomain(), TestLoad()

### Community 178 - "05. Security"
Cohesion: 0.25
Nodes (7): 05. Security, 1. Sign-in and sessions (`services/api/internal/auth`), 3. Keeping stores apart (tenant isolation), 4. Stores' own sites and visitors, 5. Secrets, 6. Web headers (nginx `koko-headers.conf`), 7. Checks that run on every pull request

### Community 179 - "e2e/package.json"
Cohesion: 0.25
Nodes (7): devDependencies, @playwright/test@^1.57.0, name, private, scripts, test, type

### Community 180 - "api"
Cohesion: 0.25
Nodes (8): env, if, name, needs, runs-on, TEST_DATABASE_URL, TEST_REDIS_URL, api

### Community 181 - "env"
Cohesion: 0.25
Nodes (8): APP_ADDR, APP_ENV, APP_SECRET, BASE_DOMAIN, DATABASE_URL, REDIS_URL, SUPER_URL, env

### Community 182 - "TestCustomerTiers"
Cohesion: 0.29
Nodes (7): past, orderFor(), ratingOf(), repeat(), seedHistory(), setFlow(), TestCustomerTiers()

### Community 183 - "recovery_settings.go"
Cohesion: 0.43
Nodes (5): DefaultRecoverySettings(), TestRecoverySettingsNormalize(), QuietHours, RecoveryMessage, RecoverySettings

### Community 184 - "save.test.ts"
Cohesion: 0.29
Nodes (3): files, sourceFiles(), SRC

### Community 187 - "Order lifecycle (agreed with the owner, 2026-11-25)"
Cohesion: 0.29
Nodes (6): 1. Three separate things per order, 2. Order statuses, 3. Payment, 4. Carrier pricing and billing, 5. The windows, Order lifecycle (agreed with the owner, 2026-11-25)

### Community 188 - "12. Troubleshooting and recovery"
Cohesion: 0.29
Nodes (6): 12. Troubleshooting and recovery, 1. First look, 2. Common problems, 3. Going back to the previous release, 4. Restoring the database, 5. A server lost completely

### Community 189 - ".GateRoute"
Cohesion: 0.33
Nodes (3): TestRedirectTarget(), RedirectTarget(), slugOf()

### Community 190 - "Hub"
Cohesion: 0.38
Nodes (3): Hub, NewHub(), TestSSEHub()

### Community 191 - "TestDeliveries"
Cohesion: 0.29
Nodes (6): Backoff(), CheckURL(), TestDeliveries(), PublicIP(), TestSignAndCheckURL(), NewWorker()

### Community 192 - ".prettierrc.json"
Cohesion: 0.29
Nodes (6): arrowParens, endOfLine, printWidth, semi, singleQuote, trailingComma

### Community 193 - "dev-api.sh"
Cohesion: 0.29
Nodes (6): APP_ADDR, APP_ENV, APP_SECRET, DATABASE_URL, REDIS_URL, dev-api.sh script

### Community 194 - "card.test.ts"
Cohesion: 0.33
Nodes (4): CARD, files, sourceFiles(), SRC

### Community 195 - "vite-env.d.ts"
Cohesion: 0.33
Nodes (5): ImportMeta, ImportMetaEnv, *.jpg, *.png, *.svg

### Community 196 - "09. Environment variables"
Cohesion: 0.33
Nodes (5): 09. Environment variables, API and worker (`koko-api`, `koko-worker`), Koko Done (`services/koko-done`), Server extras (`deploy/ops`), Web apps (build time)

### Community 197 - "landing-site"
Cohesion: 0.33
Nodes (6): landing-site, defaults, if, name, needs, runs-on

### Community 198 - "storefront"
Cohesion: 0.33
Nodes (6): storefront, defaults, if, name, needs, runs-on

### Community 199 - "loadtest.yml"
Cohesion: 0.33
Nodes (5): jobs, name, on, permissions, contents

### Community 200 - "load"
Cohesion: 0.33
Nodes (6): run, load, defaults, runs-on, timeout-minutes, shell

### Community 201 - "steps"
Cohesion: 0.33
Nodes (6): steps, if, name, run, uses, working-directory

### Community 202 - "with"
Cohesion: 0.33
Nodes (6): with, cache-dependency-path, go-version-file, name, path, retention-days

### Community 203 - "urlEntry"
Cohesion: 0.40
Nodes (5): sitemapIndex, urlEntry, urlSet, feedItem, feedRSS

### Community 204 - "spec.go"
Cohesion: 0.67
Nodes (5): Action, Field, Object, Section, Spec

### Community 205 - "handoff-status.mjs"
Cohesion: 0.40
Nodes (5): out, prs, raw(), run(), worktrees

### Community 207 - "koko-monitor.sh"
Cohesion: 0.60
Nodes (3): send(), koko-monitor.sh script, up()

### Community 208 - "koko-done"
Cohesion: 0.40
Nodes (5): koko-done, if, name, needs, runs-on

### Community 209 - "rule"
Cohesion: 0.67
Nodes (3): rule, openRule(), ruleOf()

### Community 210 - "Changelog"
Cohesion: 0.50
Nodes (3): 2026-12-02, 2026-12-03, Changelog

### Community 211 - "حزمة الثيمات (144 ثيم)"
Cohesion: 0.50
Nodes (3): الاستخدام, الهيكل, حزمة الثيمات (144 ثيم)

### Community 214 - "big_orders"
Cohesion: 0.67
Nodes (3): default, description, big_orders

### Community 215 - "big_products"
Cohesion: 0.67
Nodes (3): default, description, big_products

### Community 216 - "concurrency"
Cohesion: 0.67
Nodes (3): default, description, concurrency

### Community 217 - "slow_ms"
Cohesion: 0.67
Nodes (3): slow_ms, default, description

### Community 218 - "stores"
Cohesion: 0.67
Nodes (3): stores, default, description

## Knowledge Gaps
- **462 isolated node(s):** `XCTest`, `apiBase`, `appVersion`, `message`, `code` (+457 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1744 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **43 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Findings` connect `data-table/index.ts` to `net/http.Handler`, `react-router-dom`, `DamagedManagementPage.tsx`, `step`, `Service`, `PGStore`, `koko-done/main.go`, `github.com/jackc/pgx/v5/pgxpool.Pool`, `TenantID`?**
  _High betweenness centrality (0.096) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `WithTenantTx()` (e.g. with `3. Keeping stores apart (tenant isolation)` and `4. Backend (`services/api`)`) actually correct?**
  _`WithTenantTx()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **What connects `XCTest`, `apiBase`, `appVersion` to the rest of the system?**
  _462 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `api/main.go` be split into smaller, more focused modules?**
  _Cohesion score 0.08370269348789636 - nodes in this community are weakly interconnected._
- **Why does `3. API packages (`services/api/internal`, Go lines)` connect `step` to `Store`, `Piasters`, `context.Context`, `github.com/google/uuid.UUID`, `data-table/index.ts`, `.Register`, `koko project map`, `RequireStore`, `net/http.ResponseWriter`, `github.com/jackc/pgx/v5/pgxpool.Pool`, `3. Merchant Admin API (`/api/v1/admin/*`)`, `TenantID`?**
  _High betweenness centrality (0.091) - this node is a cross-community bridge._
- **Should `Store` be split into smaller, more focused modules?**
  _Cohesion score 0.03049120292970305 - nodes in this community are weakly interconnected._
- **Why does `orderListQuery()` connect `data-table/index.ts` to `step`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._