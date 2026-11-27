# Stores on the central API: S1, S1b and S2 done and live; next is S3 (rewire the owner's store)

> **Status (checked 2026-11-27):** History. S3 is finished and live (one platform store at `kokoorders.online/store/<slug>` since release `64c57d9`). Next work is in `PLAN_storefront_2026-11-26.md`.

**Date:** 2026-11-26
**Status:** IN PROGRESS (plan phases S1, S1b, S2 done and deployed; S3 not started)
**Bead(s):** none (koko has no `bd`)
**Epic:** Stores on the central API (`plans/handoffs/PLAN_storefront_2026-11-26.md`, phases S0 to S8)
**Chain:** `standalone-301905d5` seq `1`
**Parent:** `none — first in chain`
**Prior chain:** none — first in chain

---

## Related Handoffs

- `HANDOFF_koko-live_2026-11-26.md` — the previous session's "start here" (orders backend live, manager approval, WhatsApp link screen). Separate work stream; this session began from a screenshot of that session ending "Out of usage credits" while it was building the team pages.
- `HANDOFF_orders-backend-o0-o3_2026-11-26.md`, `HANDOFF_koko-backend_2026-11-25.md` — older backend work, reference only.

## Reference Documents

- `CLAUDE.md` — binding project rules (Arabic replies, no emoji, visual system, tables, numbering, order flow). Three owner exceptions recorded this session in section 1 (Yalla email; the owner's store in `apps/storefront`; the bought themes in `themes-bundle/`).
- `docs/07_CURRENT_STATE.md` — real state; "Planned work" now has the storefront plan status line (S1, S1b, S2 done).
- `plans/handoffs/PLAN_storefront_2026-11-26.md` — the plan for this whole stream (S0 to S8), with owner decisions at the end. S1, S1b, S2 are marked done in it.
- `docs/04_API_CONTRACTS.md` sections 4.0 (store keys), 4.0b (image uploads), 4.1 (storefront routes) — the contract S3 must call.
- `docs/03_DATABASE_SCHEMA.md` section 3.8 — `store_keys`, `store_origins`, `storefront_carts`.
- `docs/10_SERVER_ACCESS.md` — deploy with `bash deploy/deploy-api.sh`; current release line.
- `docs/BACKEND_PROGRESS_LOG.md` — three new entries (S1, S1b, S2) in Egyptian Arabic like the others.
- `docs/14_WORK_BOARD.md` — "Free to take" now lists the storefront plan.

## The Goal

The owner wants koko to be a platform that gives every merchant a complete store on top of ONE central API, so that any store, whatever its language or design, works on koko and is fully connected: orders flow into the dashboard (WhatsApp confirmation, transfers, shipping, returns), abandoned carts appear, and ad events reach every platform Egyptian merchants use. The owner's own store (BigBoyz RC, copied into `apps/storefront`) is koko's main store, and 144 bought themes will become store themes on the same API. This session built the API side (keys, image storage, the storefront door). The next session wires the owner's store to that door (S3) so it becomes the first real store running entirely on koko.

## Where We Are

- **Team management (finished from the previous session's interrupted work):** `/team`, `/team/new`, `/team/<id>/edit` (`apps/admin-dashboard/src/components/team/TeamManagementPage.tsx`, `TeamMemberPage.tsx`), sidebar item "إدارة الفريق" (owner only), sidebar hides pages the member has no permission for (`PAGE_PERMISSIONS` in `app-sidebar.tsx`). "أجهزة Koko Pay" card moved under payment apps (`KokoPayDevicesCard.tsx`). Old Settings tab `TeamSettings.tsx` removed (backup in `backups/2026-11-26-team-settings/`). Commit `b97269e`.
- **Team page glitch fixed:** members and default-period performance load together (`Promise.all`), one spinner, a module-level `lastLoaded` cache so reopening is instant, period change keeps the table (opacity 60) instead of collapsing. Commit `d9242c7`.
- **Logout fixed:** `AppSidebar` now passes `onLogout` (`signOut()` + `notify.success('تم تسجيل الخروج')`) and shows `sessionUser()` name; `NavUser` hides the button when `onLogout` is undefined (sample data). Commit `d2a02f3`.
- **Sign-up window wide:** `SignUpPage.tsx` form `max-w-3xl`, two sections side by side on `md:` ("بيانات المتجر": name, slug; "بيانات حسابك": name, email, password), code step centered in `max-w-sm`. Commit `d2a02f3`.
- **Owner's store copied:** `D:/EGY-ORDER/website` → `apps/storefront` (without `node_modules`, `dist`, `.env`), package renamed `koko-storefront`, Vodafone fonts git-ignored (`apps/storefront/public/fonts/`), images (19 MB) committed at the owner's request. Commit `2c0de51`.
- **Themes bundle committed** (owner: bought with permission): `themes-bundle/` (37 MB, 144 themes) and `themes-bundle.zip` (5.9 MB). Commit `85c37cd`.
- **S1 store keys (live):** migration `0023_store_keys` (`store_keys`, `store_origins`, forced RLS), `services/api/internal/storekeys/` (`store.go`, `middleware.go`, `handler.go`, tests), routes under `/api/v1/storefront` with `storekeys.CORS` + `storekeys.RequireStore(storeKeys, limiter)`, `GET /storefront/ping`, owner-only admin routes `/admin/store-connection/*`. Dashboard tab Settings > ربط المتجر (`src/components/settings/store-connection/StoreConnectionSettings.tsx`, `SecretKeysCard.tsx`, `src/lib/api/store-connection-api.ts`). Commit `532d4c8`, deployed.
- **S1b images (live):** `services/api/internal/platform/objectstore/` (own AWS SigV4 signer, Put/Delete), `services/api/internal/uploads/` (`POST /admin/uploads/images`, WebP or JPEG checked by content), config `R2_ENDPOINT` + `R2_IMAGES_*` (`internal/config/config.go` `ImagesConfig.Ready()`), permission rule `POST /uploads/images` → `catalog.manage` or `settings.manage`. Dashboard: `src/lib/api/uploads-api.ts` (browser resize to 1600 and 480 px WebP, JPEG fallback), `src/hooks/use-image-upload.ts`, used by `ImagePicker`, `ProductImagesStep`, `CreateCategoryPage`, `StoreSettings` (logo; SVG no longer accepted). `client.ts` sends `FormData` bodies. Commit `e459a55`, deployed; server log shows `images=true`.
- **S2 the stores' door (live):** `services/api/internal/storefront/` (`service.go`, `catalog.go`, `config.go`, `pricing.go`, `carts.go`, `checkout.go`, `tracking.go`, `handler.go`, `pricing_test.go`, `storefront_pg_test.go`), `internal/platform/egypt/governorates.go`, migration `0024_storefront_carts`, `orders.CreateRequest.Channel` (json `-`, "store" → `channel: store`). Commit `5bd65d6`, deployed; unauthenticated calls answer 401 `store_key_missing` on the server.
- **Pushed:** all commits through `590b734` are on GitHub `local/backend`; PR sameh-abdelsalam/koko#7 updated (71 commits, +144032 −2213 at the time, MERGEABLE). Auto-fix is ON for PR #7 in the old session (the app wakes that session on CI failures).
- **Not done:** S3 (store rewire), S3b (themes), S4 (abandoned carts), S5 (ads), S6 (developer guide, koko.js, webhooks), S7 (custom domains, host recognition), S8 (plugins), S0 (backups, alerts; moved to the end by the owner).
- **`apps/storefront` today:** builds with `npm run build` (vite does not typecheck) but `npx tsc --noEmit` reports **22 type errors** from the original (files: `cartService.ts` 9, `ProductDetailsPage.tsx` 6, `orderService.ts` 2, `productService.ts` 2, `BestSellersSection.tsx` 1, `CategoryProductsPage.tsx` 1, `CategoryProductsSection.tsx` 1). Still talks to PocketBase at a fixed address (`src/services/pocketbase.ts`).
- **Untracked file left alone:** `tools/deep_inspect.py` (not made by Claude; owner not asked yet).

## What We Tried (Chronological)

1. **Resuming the interrupted session.** The owner sent only a screenshot of the previous session ("آخر حاجة شغلنا فيها") stopped by "Out of usage credits". Its transcript was not searchable (another account), so the state was read from `git status` and diffs: routes, metadata, sidebar, team pages and the devices card were already wired; tsc and build passed. Only docs were missing. Result: completed and committed without rewriting anything.
2. **engine.ts showed a 724-line diff.** Checked with `git diff --ignore-cr-at-eol`: only 1 real changed line; the rest was CRLF line endings. Committed as is.
3. **Team page "glitch".** Root cause: two independent loaders (members table, performance card) each swapped a small spinner for a table at different moments, so the page height jumped twice; changing the period also unmounted the performance table. Fix: one combined load, one spinner, cached last result, period change keeps the table. Verified tsc + build; owner checked on the server.
4. **Logout not working.** Root cause: `<NavUser user={currentUser} />` had no `onLogout`; the name was a hard-coded sample "طارق عبد الرحمن". Fixed at the source in `app-sidebar.tsx`.
5. **Storefront API design.** First explanation was too technical; owner asked for simple Egyptian colloquial ("اشرح مش فاهم عامية مصرية ببساطة"). The "kitchen and cashiers" and "factory and shops" analogies worked.
6. **Committing the store with images was blocked** by the auto-mode classifier (adding 19 MB to a public repo without being asked). Asked the owner; owner said "تدخل الريبو". Same flow for the themes bundle (warned that purchase terms often forbid publishing the original files; owner said "تدخل الريبو").
7. **S1 tests.** Local PostgreSQL (`bash tools/testdb.sh start`) crashed with Windows error 487 ("could not reserve shared memory region"). Fix: stop and start again (loop up to 3 tries) and connect with `127.0.0.1` instead of `localhost`. Also learned: running several DB packages in parallel fails (`TestMigrationsUpDownUp` drops tables) — always `go test -p 1`.
8. **S1b WebP on the server is impossible without cgo** (`CGO_ENABLED=0` in deploy; `x/image/webp` decodes only). Chose: the browser resizes and encodes WebP via canvas; the server only validates (`webp.DecodeConfig` / `jpeg.DecodeConfig` after `http.DetectContentType`) and stores. Safari may not encode WebP, so the client falls back to JPEG on white.
9. **S1b signing.** Wrote SigV4 by hand to avoid an SDK. Verified against the AWS documented example (signature `f0e8bdb8...bdb41`) and with a real put, public GET and delete on the owner's `koko-images` bucket.
10. **Python is not installed** on this machine (the Windows Store alias answers). A python patch silently did nothing; switched to the Write/Edit tools.
11. **S2 test check written wrong first:** a plain `pool.QueryRow` on `orders` returned no rows because of forced RLS, and the condition swallowed the error. Fixed by reading inside `db.WithTenantTx`. Lesson: every tenant table query in tests must go through `db.WithTenantTx`.
12. **Discount percent in tests:** `discounts.Discount.Value` for percent codes is in hundredths (2000 = 20%, `money.Percent`). First test used 20 and got 2 pounds off; fixed the test data, not the code.
13. **S3 analysis (no code changed):** read `apps/storefront/src/services/*`, `App.tsx`, imports per component. Found heavy fabricated fallbacks (see Code Analysis). Stopped and moved S3 to a new session because this one was very long.

## Key Decisions

- **One API for every store; koko's own store has no shortcut** (owner agreed with the plan). The owner's BigBoyz store must use only `/api/v1/storefront/*` with its public key.
- **The server prices everything.** A store sends product id, variant id, quantity and choices; never an amount. `Price()` in `storefront/pricing.go` mirrors the dashboard's `use-order-payment.ts` + `payment-options.ts`.
- **Cart lives on the server** (`storefront_carts`), so abandoned carts (S4) come for free; the store keeps only the cart id.
- **Checkout locks the cart and reuses `orders.Store.CreateInTx`** in the same transaction; a retried checkout returns the same order (no double orders).
- **Store's shipping method** = the installed, enabled shipping app with `isDefault`, else the first one. A method with no price list falls back to the general governorate prices (`internal/platform/egypt`), same as the dashboard.
- **Public key kept plain (shown again), secret key hashed (shown once)**; secret refused from browsers; recognition by request host postponed to S7.
- **Images:** browser does the resizing; R2 public bucket `koko-images` separate from the private `koko-backups`; `r2.dev` address is for testing only, a custom image domain is needed before stores go live.
- **Owner decisions on the plan:** the store = the owner's store in `apps/storefront` (not a new Next.js app); merchants set the abandoned-cart wait and messages; every ad platform used in Egypt (Meta, TikTok, Google, Snapchat) together in S5; sign-in stays by email, mobile sign-in postponed (owner changed it the same day); S0 (backups, alerts) moved to the end but still required before real stores take real orders; themes from `themes-bundle/` become koko themes (phase S3b).
- **Rejected:** Next.js rewrite of the store (owner chose his store); server-side image processing (no cgo); an S3 SDK (dependency weight).

## Evidence & Data

### Commits this session (all pushed to `local/backend`)

| Commit | What |
| --- | --- |
| `b97269e` | Team management page and Koko Pay devices in payments |
| `4cbb458` | Docs: server runs release b97269e |
| `d9242c7` | Team page: load members and performance together, no layout jumps |
| `570385f` | Docs: server runs release d9242c7 |
| `d2a02f3` | Working logout and a wide sign-up window |
| `59f9f68` | Docs: server runs release d2a02f3 |
| `432630d` | Plan: stores on the central API (S0 to S8) |
| `2c0de51` | Storefront: owner's store copied into apps/storefront; plan decisions |
| `85c37cd` | Themes: the bought themes bundle and the decision to use it |
| `391cb94` | Plan: S0 moved to the end, backups to Cloudflare R2 |
| `532d4c8` | Store connection (storefront S1) |
| `320694d` | Docs: server runs release 532d4c8 |
| `e459a55` | Images in Cloudflare R2 (storefront S1b) |
| `bfc7921` | Docs: server runs release e459a55 |
| `5bd65d6` | Stores' door (storefront S2) |
| `590b734` | Docs: server runs release 5bd65d6 |

### Server releases

| Release | Verified |
| --- | --- |
| `b97269e` | healthz 200, `/team` 200, koko-api, koko-worker, koko-done active |
| `d9242c7` | healthz 200 |
| `d2a02f3` | healthz 200 |
| `532d4c8` | ping without key → `store_key_missing`; bad key → `store_key_invalid`; OPTIONS → 204 |
| `e459a55` | journal shows `images=true` after adding 5 R2 lines to `/etc/koko/koko.env` (backup `koko.env.bak-before-r2`, perms root:koko 640) |
| `5bd65d6` | `/storefront/config`, `/products`, `/carts/x` → 401 without key |

### Tests run (all passing at the end)

| Package | Test | Notes |
| --- | --- | --- |
| storekeys | `TestStoreKeyLifecycle` (PG) | public key made once, rotate stops old, secret shown once, tamper and other-tenant keys refused, origins cleaned |
| storekeys | `TestRequireStore`, `TestNormalizeHost` | 9 middleware cases (no key 401, other site 403, secret from browser 403, preflight 204...) |
| db | `TestEveryTenantTableForcesRowSecurity`, `TestMigrationsUpDownUp` | new tables force RLS; 0023/0024 down migrations work |
| objectstore | `TestSignMatchesAWSExample`, `TestPutAndDeleteOnR2` | real R2 round trip (needs env from `.access/r2.env`) |
| uploads | `TestUploadImage` | 1x1 WebP accepted; fake file and missing size 422; off → 503 |
| storefront | `TestPrice` | 5 cases below |
| storefront | `TestCartToOrder` (PG) | cart → order, retry same order, channel store, carrier own, tracking phone check, cross-tenant 404 |
| orders, catalog, integrations, auth, config | existing suites | still pass after `CreateRequest.Channel` |

### Pricing cases (`TestPrice`, amounts in piasters)

| Case | Products | Shipping | Fees | Discounts | Total | PayNow | On delivery |
| --- | --- | --- | --- | --- | --- | --- | --- |
| COD | 100000 | 6000 | cod 1000 | 0 | 107000 | 0 | 107000 |
| Full transfer (10%, extra 500) | 100000 | 6000 | extra 500 | prepaid 10000 | 96500 | 96500 | 0 |
| Deposit (rule shipping) | 100000 | 6000 | cod 1000 + extra 500 | 0 | 107500 | 6000 | 101500 |
| Free from 80000 + code 20% | 100000 | 0 | 0 | code 20000 | 80000 | 0 | 80000 |
| Aswan (no price) | — | — | — | — | error `governorate` | | |

### Owner's R2 setup (values only in `.access/r2.env`, never print)

```
R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_ENDPOINT / R2_BUCKET=koko-backups   (backups, private, for S0)
R2_IMAGES_ACCESS_KEY_ID / R2_IMAGES_SECRET_ACCESS_KEY / R2_IMAGES_BUCKET=koko-images / R2_IMAGES_PUBLIC_URL=https://pub-....r2.dev
```
Both tokens: Object Read & Write, one bucket each, TTL Forever, no IP filter yet. `koko-images` has the Public Development URL enabled; location Western Europe. The images block is also on the server in `/etc/koko/koko.env`; the backups block is not on the server yet.

### apps/storefront size and type errors

| Item | Value |
| --- | --- |
| Source lines (src services + components + App) | about 7,880 |
| Largest files | `CartPage.tsx` 1470, `ProductDetailsPage.tsx` 953, `productService.ts` 726, `CategoryProductsPage.tsx` 383, `Navbar.tsx` 322, `App.tsx` 313 |
| `npx tsc --noEmit` | 22 errors (cartService 9, ProductDetailsPage 6, orderService 2, productService 2, BestSellers 1, CategoryProductsPage 1, CategoryProductsSection 1) |
| Missing type | `WebsiteProduct` is imported from `src/data/products.ts` but not defined there |

## Code Analysis

### Storefront API the store must call (prefix `/api/v1`, header `X-Store-Key: pk_live_...`)

- `GET /storefront/config` → store info (name, slug, active, bio, announcement, logo, phone, whatsapp, email, address, social, shippingPolicy, returnPolicy), style JSON, payments `[{id, name, payOnDelivery, accounts, prepaidDiscount, extraFee, maxOrderValue}]` (COD first, id `cod`), shipping `{method, freeShippingFrom, codFee, governorates: [{name, price, areas}]}`, deposit `{enabled, rule, value|percent}`, currency.
- `GET /storefront/categories` → `{data: [{id, name, slug, description, image}]}`.
- `GET /storefront/products?category=&q=&sort=newest|price_asc|price_desc&page=&limit=` (limit max 100) → `{data, page, limit, total}`; `GET /storefront/products/{id or PR-number}`.
- Product: `{id, number, name, category, description, image, images, hasVariants, variants: [{id, name, price, compareAtPrice, image, availability: in_stock|low_stock|sold_out}], priceFrom, available, storePage: {subtitle, shortDescription, keywords, features[{icon,title,text}], reasons[], faq[{question,answer}], shippingPolicy, returnPolicy}}`. No exact stock, no cost.
- Carts: `POST /storefront/carts` (body = patch), `GET/PATCH /storefront/carts/{id}` with `{items:[{productId, variantId, quantity}], governorate, area, payment, plan, coupon, customerName, customerPhone}`; answer has `items` (priced lines), `totals {products, codeDiscount, prepaidDiscount, shipping, freeShipping, codFee, extraFee, total, payNow, payOnDelivery}`, `problems {field: message}`, `orderNumber`.
- `POST /storefront/carts/{id}/checkout` `{customerName, customerPhone, customerAltPhone, governorate, area, address, notes, payment, plan}` → `201 {orderNumber, total, payNow, payOnDelivery, payment, accounts, transferBy, next: confirmation|transfer}`; `422` fields `name, phone, altPhone, address, products, governorate, coupon, payment, plan`; `503 store_closed`; `409 cart_ordered` on PATCH after ordering.
- `GET /storefront/orders/{number}?phone=` and `POST /storefront/orders/{number}/transfer-reference {phone, reference}`.
- Amounts in JSON are **pounds** (`money.Piasters` marshals to pounds).
- Browser use requires the store's address in Settings > ربط المتجر > عناوين المتجر (e.g. `localhost:3000` for dev); otherwise `403 origin_not_allowed`.

### What the BigBoyz store does today (to remove in S3)

- `productService.ts`: PocketBase fetch, then fallbacks to `DEFAULT_SYSTEM_PRODUCTS` (fake products `prod-...`), localStorage caches (`clothing_brand_products_v4`), fake `rating: 5.0`, `reviewsCount: 18`, default colors (أحمر، أسود، أزرق) when a product has none, fake old price `price + 350`, default `sizes: ['قياسي (Standard)']`, default price 1450, category guessed from ids (`cat-drift`, `cat-offroad`).
- `categoryService.ts`: localStorage `clothing_brand_categories_v4`, fallback images from `/images/...`, `itemsCount` text.
- `settingsService.ts`: hard-coded `DEFAULT_WEBSITE_SETTINGS` (brand name BigBoyz RC, wallet 01012345678, policies).
- `shippingService.ts`, `couponService.ts`, `cartService.ts` (localStorage cart), `orderService.ts` (submit order, payment request checks against PocketBase), `pocketbase.ts`.
- `CartPage.tsx` imports: `getActiveGovernoratesFromSystem`, `getShippingRateForGovernorate` (line 203), `getLiveStoreSettings`, cart functions, `getSystemProductRaw`, `getVariantForSelection`, `isVariantAvailable`, `validateCouponCode` (line 236), `submitWebsiteOrderToSystem` (lines 326, 393), `createPendingPaymentRequest`, `checkPaymentRequestVerified` (lines 433, 516). It computes totals itself — must use the cart's `totals` instead.
- `ProductDetailsPage.tsx`: uses `manageInventory` / `allowBackorder` / quantity vs stock (line 240, 524), shows `product.rating` and `reviewsCount` (394-396), a reviews block (788-819), related products rating (941).
- `CategoryProductsPage.tsx`: sort by rating option (54, 132, 266).
- `App.tsx`: 500 ms splash on load; views switched by `viewMode`; no data loading at start (services read caches synchronously via `getLive...`).
- Import map: BestSellersSection (cart, products), CartPage (shipping, settings, cart, product, coupon, order), CategoriesPage (categories), CategoryProductsPage (cart, categories, products), CategoryProductsSection (cart, categories, products), Footer and Navbar (settings), OrderSuccessPage (order details, settings), ProductDetailsPage (cart, settings, product), SplashScreen (settings), TrendingSection (categories), `src/data/products.ts` (products).
- Unused leftovers: `@google/genai`, `express`, `dotenv`, `tsx`, `pocketbase` deps; `metadata.json` (AI Studio, mentions NFTs); `.env.example` (Gemini).

### koko variant model vs BigBoyz size/color

- koko variants are a flat list with one `name` each (the dashboard builds main + sub variants into names). BigBoyz expects separate `sizes` and `colors` and matches variants by `options` keys containing `size/مقاس` and `color/لون`. Proposed mapping: one option list built from the variant names (e.g. "الاختيار"), no color swatches unless names carry them; do not invent colors.

## Files Changed

### Source code (dashboard)
- `apps/admin-dashboard/src/components/team/TeamManagementPage.tsx` — combined load, cache, performance card keeps table.
- `apps/admin-dashboard/src/components/app-sidebar.tsx` — logout wiring, session name, `PAGE_PERMISSIONS`.
- `apps/admin-dashboard/src/components/nav-user.tsx` — logout button only with `onLogout`.
- `apps/admin-dashboard/src/components/auth/SignUpPage.tsx` — wide two-column window.
- `apps/admin-dashboard/src/components/settings/store-connection/StoreConnectionSettings.tsx`, `SecretKeysCard.tsx` — new tab.
- `apps/admin-dashboard/src/components/settings/SettingsPage.tsx` — tab `store-connection` (icon `PlugZap`), excluded from the page save button.
- `apps/admin-dashboard/src/lib/api/store-connection-api.ts`, `uploads-api.ts` — new API calls.
- `apps/admin-dashboard/src/lib/api/client.ts` — `FormData` bodies.
- `apps/admin-dashboard/src/hooks/use-image-upload.ts` — shared upload hook.
- `apps/admin-dashboard/src/components/products/ImagePicker.tsx`, `ProductImagesStep.tsx`, `categories/CreateCategoryPage.tsx`, `settings/StoreSettings.tsx` — upload on pick, spinner tile.

### Source code (API)
- `services/api/internal/storekeys/{store,middleware,handler}.go`
- `services/api/internal/platform/objectstore/objectstore.go`
- `services/api/internal/uploads/uploads.go`
- `services/api/internal/storefront/{service,catalog,config,pricing,carts,checkout,tracking,handler}.go`
- `services/api/internal/platform/egypt/governorates.go`
- `services/api/internal/config/config.go` — `ImagesConfig`.
- `services/api/internal/auth/permissions.go` — upload rule.
- `services/api/internal/orders/create.go` — `Channel`.
- `services/api/cmd/api/main.go` — wiring (`catalogStore`, `discountsStore`, `settingsStore`, `storeKeys`, `imageStore`, `storefrontHandler`).
- `services/api/go.mod` — `golang.org/x/image v0.48.0`.

### Tests
- `services/api/internal/storekeys/storekeys_pg_test.go`, `middleware_test.go`
- `services/api/internal/platform/objectstore/objectstore_test.go`
- `services/api/internal/uploads/uploads_test.go`
- `services/api/internal/storefront/pricing_test.go`, `storefront_pg_test.go`

### Migrations
- `services/api/migrations/0023_store_keys.{up,down}.sql`, `0024_storefront_carts.{up,down}.sql`

### Store and assets
- `apps/storefront/**` (copied store), `themes-bundle/**`, `themes-bundle.zip`, `.gitignore` (storefront fonts).

### Docs and plans
- `CLAUDE.md` (two new owner exceptions), `docs/01_ARCHITECTURE.md` (ADR-003 update: themes return), `docs/03_DATABASE_SCHEMA.md` (3.8), `docs/04_API_CONTRACTS.md` (4.0, 4.0b, 4.1), `docs/07_CURRENT_STATE.md`, `docs/10_SERVER_ACCESS.md` (current release), `docs/14_WORK_BOARD.md`, `docs/BACKEND_PROGRESS_LOG.md`, `plans/handoffs/PLAN_storefront_2026-11-26.md`.

### Config (private, not in git)
- `.access/r2.env` — both R2 blocks (owner filled). Server `/etc/koko/koko.env` — 5 image lines added.

## User Feedback & Preferences (REQUIRED — never omit)

- Replies in Arabic; when the owner says "مش فاهم", use **simple Egyptian colloquial** with everyday analogies (kitchen and cashiers, factory and shops). Technical lists confused him.
- "صفحة ادارة الفريق لما بفتحها بتفتح اكن فيها جليتش" — any visible jump on page open is a bug to fix.
- "تسجيل الخروج مش شغال + انشاء الحساب عاوز النافذة بالعرض مش طولي" — he checks the UI himself after deploy; no screenshots (CLAUDE.md rule).
- Deploy pattern he likes: after each piece, ask "أحفظ وأرفع؟"; his answers: "نعم، ارفعه", "نعم، كله", "ارفعها دلوقتي" (push to GitHub too). Server env changes needed his yes; he gave it with "نعم، كله".
- "اساس المنصة هيا انها بتعطيك متجر متكامل ... ب aPI مركزي ... اي متجر ايا كان لغتية يشتغل علي المنصة ويكون مربوط بها بشكل كامل" — the core vision.
- "انقل المتجر دة عندنا ده هيكون المتجر الاساسي الخاص بينا" (D:/EGY-ORDER/website).
- Abandoned carts: "اقدر احددها" (the merchant sets the wait and messages).
- Ads: "كل المنصات اللي التجار المصريين بيستخدموها ف مصر".
- Sign-in: first "كل تسجيلات الدخول برقم الموبايل", then "تأجيل سيبها دلوقت بالايميل زي ما هيا".
- Themes: "اشتريناها وخدنا تصريح وهنستخدمها ك ثيمات" and they go into the repo.
- S0 safety: "تأجيل للاخر", but "هنستخدم كلاود وقولي اعملها ازاي" (Cloudflare R2); he followed step-by-step Cloudflare instructions well when given exact field names and choices.
- He asked "Cloudflare R2 اية الفايدة ؟" and "والصور ؟" — explain purpose before setup steps.
- Pointed at the PR card numbers asking why they did not change → explain local vs pushed commits.
- Auto-fix for PR #7: "نعم، شغّله".
- He chose "جلسة جديدة" for S3 when told the session was long.

## Where We're Going

1. **S3.1 data layer:** add `apps/storefront/src/koko/client.ts` (base URL from `VITE_KOKO_API_URL`, default `/api/v1`; key from `VITE_KOKO_STORE_KEY`; GET/POST/PATCH with `X-Store-Key`, Arabic error messages from the API) and a small cache module that loads config, categories and all product pages at start (render after load, keep the splash).
2. **S3.2 read side:** rewrite `productService.ts`, `categoryService.ts`, `settingsService.ts` to map koko data; define `WebsiteProduct` properly; remove every fabricated value (ratings, reviews count, default colors, fake old price, default products, guessed categories). Hide rating/reviews UI and the "rating" sort when there is no data, without changing the look of what remains.
3. **S3.3 cart and checkout:** replace `cartService.ts` (localStorage cart) with the server cart (keep only the cart id in localStorage), use `cart.totals` and `cart.problems` in `CartPage.tsx`, governorates and payments from config, coupon via cart PATCH, checkout via `POST /carts/{id}/checkout`, transfer step from `next/payNow/accounts/transferBy`, tracking and transfer reference via the order routes; `OrderSuccessPage` from the checkout result or tracking.
4. **S3.4 cleanup:** delete `pocketbase.ts`, `shippingService.ts`/`couponService.ts`/`orderService.ts` leftovers, remove deps `pocketbase`, `@google/genai`, `express`, `dotenv`, `tsx`; fix all 22 type errors; `npx tsc --noEmit` clean and `npm run build`.
5. **S3.5 try locally:** create the owner's public key in Settings > ربط المتجر, add `localhost:3000` to allowed addresses, run the store against the server API (or local API), place a real test order, see it in the dashboard. Then decide serving (`kokoorders.online/<slug>`, nginx, deploy script) with the owner.
6. Then S3b (themes layer), S4 (abandoned carts), S5 (ads), S6, S7, S8; S0 last but before real orders.

## Risks & Blockers

- **The store's look is the owner's design**: keep it; only data sources change. Removing fake ratings and colors will change some visible areas — tell the owner before, and keep empty states tidy.
- **Variant model mismatch** (flat koko variant names vs size/color selectors) — decide the mapping with the owner if names carry both size and color.
- **Fonts:** Vodafone fonts are git-ignored; a deploy must copy them from the local checkout like the dashboard fonts, and the owner must confirm the license before going live.
- **Local PostgreSQL on Windows** may crash (error 487); restart and use `127.0.0.1`; run DB tests with `-p 1`.
- **Before real customers:** S0 (backups to `koko-backups`, alerts), a custom image domain instead of `r2.dev`.

## Open Questions

- How the koko store is served: same nginx under `kokoorders.online/<slug>` as a static SPA build, or a small server; the public key per store must reach the page (build-time for the owner's store, per-slug config for other stores).
- Whether to keep the BigBoyz-specific sections (Hero, marquee, partners, NFT gallery leftovers) or make them data-driven for other merchants (S3b themes).
- `tools/deep_inspect.py` — unknown origin; ask the owner whether to keep, commit or delete.
- PR #7 is very large (themes and store images); the owner decides when to merge into `main`.

## Quick Start for Next Session

```bash
# Rules and state
CLAUDE.md
docs/07_CURRENT_STATE.md   # "Planned work" storefront line
plans/handoffs/PLAN_storefront_2026-11-26.md   # S3 section and owner decisions
docs/04_API_CONTRACTS.md   # 4.0, 4.1

# Key files to read first
apps/storefront/src/services/productService.ts
apps/storefront/src/components/CartPage.tsx
apps/storefront/src/App.tsx
services/api/internal/storefront/handler.go
services/api/internal/storefront/carts.go

# Verify current state
cd apps/storefront && npx tsc --noEmit   # expect 22 errors before S3
cd services/api && go test ./internal/storefront/   # pricing test, no DB needed
bash tools/testdb.sh start   # for PG tests; then TEST_DATABASE_URL=postgres://koko@127.0.0.1:5433/koko_test?sslmode=disable go test -p 1 ./internal/storefront/

# Next action
S3.1: add the koko client and start-up data load in apps/storefront, then rewrite productService.ts on top of it.
```

## Gotchas and Details Worth Keeping

- **Key format:** `pk_live_` / `sk_live_` + tenant uuid without dashes (32 hex) + `_` + 32 random bytes base64url. `tenantOf()` parses it without the database, because RLS needs the tenant before any lookup. Lookup compares SHA-256 of the whole key (`secret_hash`), `revoked_at IS NULL`. `last_used_at` written at most once a minute.
- **One live public key per store** (partial unique index `uq_store_keys_live_public`); `Connection()` creates it on first view; `RotatePublic()` revokes then inserts in one transaction.
- **CORS:** a preflight carries no key, so `storekeys.CORS` answers any origin with 204 (methods GET, POST, PATCH, DELETE, OPTIONS; headers Content-Type, X-Store-Key, Idempotency-Key; max-age 600). The real request is refused in `RequireStore` when its Origin host (www stripped) is not in `store_origins`. Requests without Origin (servers, curl, same-origin GET) pass with the public key.
- **Dashboard "اختبار الاتصال"** calls `/storefront/ping` with plain `fetch` and only the key (no session) — it works because a same-origin GET sends no Origin header.
- **Rate limits:** store-wide 1200 requests a minute (`storekeys.perMinute`, key `store:<tenant>`); checkout 20 an hour and tracking 60 per 10 minutes per visitor address (`storefront.Handler.limit`, key `sf:<name>:<tenant>:<RemoteAddr>`). A Redis error lets requests through on purpose.
- **Uploads:** each file at most 3 MB; large at most 2000 px a side, small at most 640 px; keys `<tenant>/<yyyy>/<mm>/<uuid>-l.webp|jpg` and `-s.`; `Cache-Control: public, max-age=31536000, immutable`; errors 413 `too_large`, 422 `validation_failed` (`fields.image`), 502 `storage_failed`, 503 `uploads_off`. `uploads.NewHandler(nil, "")` means off; main passes a nil interface (not a typed nil) when `cfg.Images.Ready()` is false.
- **Images saved before S1b are lost** (they were `blob:` links). Products with old images need new uploads; told the owner.
- **Store config:** `store.active` missing means active; announcement shown only when `announcementEnabled`; social links with empty values dropped; style passed through as raw JSON; tracking settings are never exposed (pixels come in S5).
- **Deposit rule** read from `orderFlow` JSON (`depositEnabled` default true, `depositRule` default `shipping`, `depositValue` in pounds, percent kept as a number). Deposit must be more than 0 and less than the total, else `problems.plan`.
- **Prepaid discount** only on a full transfer (`plan wallet`); **extra fee** on any wallet method; **COD fee** whenever something is paid on delivery (cod and deposit).
- **Cart rules:** 50 lines at most, quantity 1 to 99 (0 removes), text fields trimmed and capped (governorate 60, area 80, payment 60, plan 20, coupon 40, name 120, phone 20). A product gone or hidden is dropped with `problems.products`; a quantity above stock is kept and reported.
- **Checkout** defaults payment to `cod`; uses the cart's coupon only when it actually discounted (`DiscountCode` sent to `CreateInTx`, which counts the use once inside the transaction); actor name "المتجر"; order items carry product name, variant name (only when `hasVariants`), unit price from the catalog, image.
- **Order result:** `next: transfer` when the order has a transfer not yet matched (then `payNow`, `accounts` of that wallet, `transferBy` = deadline); otherwise `next: confirmation`.
- **Tracking:** order found by number, then the phone must equal the customer's phone or alternate phone after `customers.NormalizePhone`; otherwise 404 (no hint whether the number exists). Customer status words live in `storefront/tracking.go` `customerStatus` (11 statuses).
- **`egypt.Governorates`** mirrors `order-catalog.ts` in the dashboard (27 governorates, prices in piasters, Cairo 6000 ... New Valley 12500). If the dashboard list changes, change both.
- **`orders.CreateRequest.Channel`** is `json:"-"`: only server code can make a store order; dashboard requests stay `manual`.
- **Windows tooling:** no Python; Git Bash available; Go at `/c/Program Files/Go/bin` (add to PATH in each command); `gofmt -w` before vet; the auto-mode classifier blocks large commits nobody asked for — ask the owner first.
- **Server env:** never print values; append from `.access/r2.env` with `ssh ... 'sudo tee -a'`, back up `koko.env` first, check `stat` keeps `root:koko 640`.
- **Settings > ربط المتجر copy** (for consistency later): cards "المفتاح العام", "المفاتيح السرية", "عناوين المتجر المسموح بها"; buttons "اختبار الاتصال", "تغيير المفتاح", "إنشاء مفتاح سري", "حفظ العناوين"; the fresh secret shows a warning "انسخ المفتاح الآن واحفظه في خادم المتجر. لن يظهر مرة أخرى."

## Session Notes

- Git: this project IS a git repository now (the handoff skill note says otherwise; it is outdated). Branch `local/backend`, all work pushed, PR #7 open into `main`, Auto-fix on in the old session.
- No beads in koko; chain tag generated.
