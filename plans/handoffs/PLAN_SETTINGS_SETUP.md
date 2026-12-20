# PLAN: merchant settings audit and guided setup (2026-12-17)

Research only, nothing changed. Read from the code on `main` 8b2e3752 (worktree
`D:/koko/.claude/worktrees/settings-audit-449962`, branch `claude/settings-audit-449962`, not pushed).
PR #217 (`fix/wa-failed-status`) read only, not touched. The owner chooses A or B, then this plan
gets its stages.

Paths: dashboard = `apps/admin-dashboard/src/`, API = `services/api/internal/`.
Status: **fine** = one screen, read by someone; **orphan** = saved but nothing acts on it (or read
with no screen); **memo** = only the dashboard reads it (a reminder or a warning, the server never
acts); **dup** = the same idea edited in two places; **misplaced** = on a page it does not belong to.

## 1. Where settings live today

| Store | Saved by | Screens |
|---|---|---|
| `store_settings.store / style / tracking / confirmation / order_flow / wa_messages` | `PUT /admin/settings` (`settings/settings.go` `Handler.Save`, owner only; checks `settings/numbers.go` `badNumber`/`badChoice`, `orders.WAMessages.Validate`) | `/settings/store`, `/settings/order-flow`, `/customers?view=settings`, `/confirmation/*/settings`, `/confirmation/*/templates`, `/ads/*`, `/channels`; all through `lib/settings-draft.ts` `useSettingsDraft().partOf(group)` + `useSectionSaves` |
| `store_settings.cart_recovery` | `POST /admin/carts/recovery` (`carts/carts.go` `SaveRecovery`) | `/abandoned-carts/settings` (`RecoveryMessagesCard.tsx`, own `useSectionSaves`) |
| `integrations.settings` (per payment or shipping method) | `PUT /admin/integrations/{id}/settings` | `/payments` (`TransferChannelCard.tsx`), `/payments/app/{id}` (`PaymentAppSettingsPage.tsx`), `/shipping/app/{id}` (`ShippingAppSettingsPage.tsx`, own `useSectionSaves`) |
| Own tables | own routes | Meta ads link and `fxRate`, catalog, audiences, comment reply, WhatsApp link, carrier accounts, ad spend per campaign, domain, old links, store connection, manager auth, team, subscription, profile, design (section 2.9) |

The settings page `/settings` (`components/settings/SettingsPage.tsx` `SETTINGS_TABS`) has 6 tabs:
store, order-flow, manager-approval, store-connection, subscription, profile. Confirmation, tracking,
customers, carts, payment and shipping settings live in their own pages.

## 2. Inventory (every key)

### 2.1 `store` (16) — `/settings/store`, `components/settings/StoreSettings.tsx`

Reader for all but `link`: `storefront/config.go` `buildConfig` (public store config).

| Key | Card | Other readers | Default | What it does | Status |
|---|---|---|---|---|---|
| `active` | تشغيل المتجر | `storefront/checkout.go` `Checkout` (`ErrStoreClosed`) | true | Store takes orders or is closed | fine |
| `link` | تشغيل المتجر (read only) | `auth/profile.go`; set at sign-up `auth/store.go` | sign-up slug | Store address, never changes | fine |
| `name` | بيانات المتجر | `orders/settings.go` `loadFlowSettings` (WhatsApp), `storefront/recovery_send.go`, `auth/profile.go` | sign-up name | Store name to customers and in messages | fine |
| `bio` | بيانات المتجر | | '' | Short "about" text | fine |
| `announcementEnabled`, `announcement` | بيانات المتجر | | false, '' | Bar at the top of the store | fine |
| `shippingPolicy`, `returnPolicy` | سياسات الشحن والاستبدال | product own text wins (`catalog/types.go`) | '' | Policy text on product pages | fine, misplaced (shipping/returns topic; name clashes with shipping method «السياسات», 2.8) |
| `logo` | الشعار | `uploads/sweep.go` (keeps the file) | none | Store logo | fine |
| `phone`, `whatsapp`, `email`, `address` | التواصل والسوشيال | | '' | Contact lines in the store | fine |
| `social.facebook / instagram / tiktok` | التواصل والسوشيال | | '' | Social links in the store | fine |

### 2.2 `style` (3) — no screen

| Key | Default (`lib/settings-store.ts`) | Reader | Status |
|---|---|---|---|
| `font`, `corners`, `buttonStyle` | vodafone, round, filled | sent in `storefront/config.go` `Config.Style`; `apps/storefront` never reads it (design comes from `themes`) | **orphan** (dead section, delete) |

### 2.3 `orderFlow` (9)

| Key | Page / card (file) | Reader | Default | What it does | Status |
|---|---|---|---|---|---|
| `returnWindowDays` | `/settings/order-flow` المرتجعات (`settings/OrderFlowSettings.tsx`) | `returns/wizard/use-return-wizard.ts` only | 14 | Warning when a return is older | memo, **misplaced** (belongs to returns) |
| `lowStockAt` | `/settings/order-flow` تنبيه المخزون | `catalog/stock_log.go` | 3 (0 off) | Bell when a variant reaches this stock | fine, **misplaced** (belongs to products) |
| `autoBlockRefusals` | `/customers?view=settings` تقييم العملاء في متجرك (`settings/CustomerTiersCard.tsx` in `customers/CustomerSettings.tsx`) | SQL `customer_rating` (0089, renamed 0092) | 3 | Refusals that block a customer | fine |
| `goodRate` | same | `customer_rating` | 70 | Rate from which a customer is good | fine |
| `minDeliveredForTrusted` | same | `customer_rating` | 3 | Delivered orders before trusted | fine |
| `criticalRefusals30d` | same | `customer_rating` | 2 | Refusals in 30 days that make critical | fine |
| `rateWindowOrders`, `rateWindowMonths` | same | `customer_rating` | 10, 12 | Which orders the rate counts | fine |
| `platformRisky` | same page, تقييم العميل على المنصة | `customers/rating.go` `RateWithPlatform` | warn | Platform-risky number: show, critical or block | fine |

The tab is named «الطلبات والدفع» but holds no payment setting.

### 2.4 `confirmation` (8, +2 in PR #217) — `/confirmation/{quick|official}/...`, `confirmation/ConfirmationPage.tsx` -> `settings/ConfirmationSettings.tsx`

| Key | Card (file) | Reader | Default | What it does | Status |
|---|---|---|---|---|---|
| `numberAge` | الربط السريع (`confirmation/LinkNumberCard.tsx`, tab connect, quick only) | `whatsapp/worker.go` | none (new) | Sending limits of the quick number | fine |
| `whatsappEnabled` | رسائل التأكيد (`ConfirmationMessagesCard.tsx`) | `orders/settings.go` `loadFlowSettings` | false | Confirmation by WhatsApp on | fine |
| `autoSend` | رسائل التأكيد | `orders/engine_money.go` | true | Send with every new order or by hand | fine |
| `replyHours` | قواعد التأكيد (`ConfirmationRulesCards.tsx`) | `loadFlowSettings` | 6 (1-720) | No reply -> «يحتاج إجراء» | fine |
| `autoCancelHours` | قواعد التأكيد | `loadFlowSettings` | 0 off | Cancel unconfirmed after hours | fine |
| `sendResultHours` | قواعد التأكيد (quick only) | `whatsapp/worker.go` | 6 | Send counts failed after hours | fine |
| `callAbove` | قواعد التأكيد | `loadFlowSettings` | empty = 1000 EGP, 0 off | Big orders need a call | fine |
| `trustedRate` | `/customers?view=settings` نسبة الثقة (`customers/CustomerSettings.tsx`) | `customer_rating`; trusted -> `orders/engine_money.go` confirms alone | 85 | Rate for trusted, auto confirm | fine (saved in `confirmation`, shown in customers: keep, but group it with the tiers card) |
| `bigOrders`, `riskyCustomers` (PR #217, not on main) | قواعد التأكيد | `orders/settings.go` `callRule` | whatsapp_call | Message, call, or both for big orders / risky customers | fine once merged |

### 2.5 `waMessages` (9) — official way only, same page

| Key | Card (file) | Reader | Default | What it does | Status |
|---|---|---|---|---|---|
| `off[]` | tab templates, رسائل حالة الطلب (`WATemplatesCards.tsx`) | `orders/wamessages.go` `off` | all on | Turn each order-status message off | fine |
| `freeText` | tab templates, carts group | `metachannels/wasend.go` | true | Cart and code reminders as free text in 24 h | fine, **misplaced** (cart reminders setting on the confirmation page) |
| `confirmReminder.count / afterHours / showDeadline / discountId` | tab settings, تذكير التأكيد (`WAMessagesCards.tsx`) | `orders/reminders.go` | 0 off, 2, true, none | Reminder to a customer who did not reply | fine |
| `quiet {from,to}` | تذكير التأكيد | `orders/reminders.go` | none | No confirm reminders in these hours | **dup** idea with `cart_recovery.quietHours` (two quiet-hour settings) |
| `paymentDiscountId` | الدفع المقدم | `orders/wamessages.go` | none | Code offered in the transfer reminder | **misplaced** (payment) |
| `notPaid` | الدفع المقدم | `orders/transfers.go` | '' wait | Cancel or wait when the transfer is late | **misplaced** (the card itself says the reminder time is in the payment method: one topic on two pages) |

### 2.6 `tracking` (43 leaves)

| Key | Page / card (file) | Reader | Default | What it does | Status |
|---|---|---|---|---|---|
| `meta / tiktok / google / snapchat`: `enabled`, `id`, `serverEvents`, `token`, `testCode` (20) | `/channels` (`channels/ChannelsPage.tsx` -> `settings/tracking/PlatformsCard.tsx`) | `ads/config.go` `LoadConfig`, `Public`; tokens masked `settings/secrets.go` | off, '', true | Pixel and server sending per platform | fine |
| `meta.source` | set by Meta connect (`metachannels/ads.go`) | `metachannels/ads.go` | none | Pixel came from Meta login | fine (no screen on purpose) |
| `google.adsConversionId`, `google.gtmId` | PlatformsCard (Google) | nothing (`ads.Pixel` has no field; `PublicPixel` sends `id` only) | '' | None today | **orphan** |
| `googleOffline.*` (7: enabled, developerToken, oauthClientId, oauthClientSecret, refreshToken, confirmedAction, deliveredAction) | PlatformsCard, التحويلات غير المتصلة | only masked (`settings/secrets.go`); no sender | off | None today | **orphan** (form with secrets that does nothing) |
| `purchaseAt`, `serverSide` | `/ads/events` متى يُحتسب الشراء؟ (`PurchaseMomentCard.tsx`) | `ads/config.go` | ordered, false (Meta connect sets true) | When a purchase is reported | fine |
| `confirmedOrders`, `onlinePaidOrders`, `deliveredOrders` | `/ads/events` إشارات جودة الطلبات (`ConversionSignalsCard.tsx`) | `ads/config.go` | true, true, false | Extra conversion events | fine |
| `events.pageView / viewContent / addToCart / initiateCheckout / addPaymentInfo` | `/ads/events` أحداث المتجر المرسلة (`ConversionSignalsCard.tsx` `StoreEventsCard`) | `ads/config.go` `EventOn` | all on | Which store events go out | fine |
| `domainVerified`, `eventsPrioritized` | `/ads/events` جاهزية الآيفون (`IphoneReadinessCard.tsx`) | none | false | Checklist ticks | memo |
| `spend{platform}` | `/ads/performance` كم تجلب إعلاناتك؟ (`AdReturnsCard.tsx`) | none (dashboard math) | {} | Month spend per platform | **dup** of إنفاق هذا الشهر (`CampaignPerformanceCard.tsx` `CampaignSpendCard`, `PUT /admin/ads/spend`, per campaign, read by the server) on the same tab |

### 2.7 `cart_recovery` (11) — `/abandoned-carts/settings`, `abandoned-carts/RecoveryMessagesCard.tsx`

Reader: `storefront/recovery_settings.go` `RecoverySettings` (defaults `DefaultRecoverySettings`), `storefront/recovery.go`, `recovery_send.go`.

| Key | Card | Default | What it does | Status |
|---|---|---|---|---|
| `enabled` | قواعد إرسال رسائل الاسترجاع | false | Cart messages on | fine |
| `abandonAfterMinutes` | same | 15 | When a cart counts as left | fine |
| `quietHours {enabled,from,to}` | same | on, 23-9 | No messages at night | **dup** idea (2.5 `quiet`) |
| `skipLowRate`, `minDeliveryRate` | same | false, 50 | Skip low-rate customers | fine |
| `weeklyLimit` | same | 3 | Max messages a week per phone | fine |
| `minCartValue` | same | 0 | Skip small carts | fine |
| `messages[3].enabled / delayMinutes / couponId` | رسائل الاسترجاع | 1st on 30 min; 1440, 2880 off | Up to 3 messages, time and code | fine |

### 2.8 `integrations.settings`

Payment (`/payments` `payments/TransferChannelCard.tsx` for transfers; `/payments/app/{id}` `PaymentAppSettingsPage.tsx` for cash on delivery, one `FormActions`):

| Key | Reader | Default | What it does | Status |
|---|---|---|---|---|
| `enabled` (switch, saves at once, allowed) | `storefront/config.go` `offered` | per method | Method shown to customers | fine |
| `accounts[]` | `offered`, `PaymentTerms`, `orders/paylinks.go` | [] | Wallet or InstaPay numbers; none = method hidden | fine |
| `prepaidDiscount` | `pricing/price.go`, `orders/edit.go` | 0 | % off for paying ahead | fine |
| `extraFee` | `pricing/*`, `storefront/config.go` (COD fee) | 0 | Fee for the method | fine |
| `maxOrderValue` | `pricing/price.go` | none | Max order for the method | fine |
| `prepay.mode / depositRule / depositValue / depositPercent / defaultChoice / depositMinOrder / timeoutMinutes / reminderAuto / reminderMinutes` (9) | `orders/prepay.go` `PrepayOf`, `DefaultPrepay` | choice, shipping, -, -, full, 0, 30 (max 60), true, 5 | What is paid ahead, wait, reminder | fine |

Shipping (`/shipping/app/{id}` `ShippingAppSettingsPage.tsx`, 4 containers):

| Key | Card | Reader | Default | Status |
|---|---|---|---|---|
| `enabled`, `couriers[]` (own couriers), `companyName` | بيانات الطريقة | `integrations/coverage.go`, `validate.go`, `pgstore.go` | per kind | fine |
| `contactPhone` | بيانات الطريقة | none | '' | memo |
| `deliveryDays`, `collectsCash` | بيانات الطريقة | none (no server, no store) | '1-2'/'2-4', true | **orphan** |
| `billing.mode / settlement / settleDays / payMethod / payTiming / depositAmount / lowBalanceAt` | المحاسبة مع الشركة (`ShippingBillingSection.tsx`) | `integrations/billing.go` | deduct | fine (`balance`, `owed` server-kept) |
| `fees.pickupMode / pickupFee / collectionPercent / collectionFixed` | same container | `integrations.Quote` | none | fine |
| `policies.freeShippingFrom` | السياسات (`ShippingPolicies.tsx`) | `ShippingQuote`, `storefront/config.go` | off | fine |
| `policies.refusal / returns / exchange / storeFault` | السياسات | `returns/money.go`, `reports/insights.go` | store | fine |
| `rates{gov}.ships / price / cost / returnPrice / exchangePrice / areas[]` | أسعار الشحن حسب المحافظة (`ShippingPricing.tsx`) | `RatesFor`, `Quote`, `returns/money.go` | none | fine |
| `isDefault` | none (forced false, `pgstore.go`) | — | — | orphan (leftover) |
| `pickupAddress`, `accountNumber` | none (types only: `types.go`, `lib/integrations-store.ts`) | — | — | orphan (leftover) |

### 2.9 Own-table settings (not in the settings record)

| Setting | Page (file) | Route |
|---|---|---|
| WhatsApp quick link, confirmation number | `/confirmation/*/connect` (`LinkNumberCard.tsx`, `OfficialConfirmCard.tsx`), `/channels` (`WhatsAppCard`) | `/admin/whatsapp/link`, `/admin/meta/whatsapp/confirmations` |
| Meta ad account, pixel, dollar rate `fxRate` | `/channels` (`MetaAutoConnect.tsx` in PlatformsCard) | `/admin/meta/ads`, `/admin/meta/ads/rate` |
| Meta catalog, audiences | `/ads/audiences` (`MetaCatalogCard.tsx`, `MetaAudiencesCard.tsx`) | `/admin/meta/catalog`, `/admin/meta/audiences/{kind}` |
| Comment auto reply | `/messages/auto-reply` (`messages/CommentReplyCard.tsx`) | `/admin/meta/comment-reply` |
| Carrier API accounts | `/shipping` (`CarrierConnectionsCard.tsx`, `CarrierAccountDialog.tsx`) | `/admin/integrations/{id}/account` |
| CoCo Pay devices | `/payments` (`CocoPayDevicesCard.tsx`) | — |
| Custom domain, old links | `/settings/store` (`CustomDomainPanel.tsx`, `OldLinksPanel.tsx`) | `/admin/domain`, `/admin/old-links` |
| Store connection keys, origins | `/settings/store-connection` | `/admin/store-connection/*` |
| Manager approval app | `/settings/manager-approval` | `/admin/manager-auth/*` |
| Subscription, profile, team | `/settings/subscription`, `/settings/profile`, `/team` | own routes |
| Store design | `/design` | themes |

### 2.10 Counts

| | Count |
|---|---|
| Keys in the settings record (`store` 16, `style` 3, `orderFlow` 9, `confirmation` 8, `waMessages` 9, `tracking` 43) | 88 (+2 in PR #217) |
| `cart_recovery` | 11 |
| Payment method keys / shipping method keys | 14 / 31 |
| Own-table setting groups | 11 |
| **Orphans** (saved, nothing acts): `style.*` 3, `google.adsConversionId`, `google.gtmId`, `googleOffline.*` 7, `deliveryDays`, `collectsCash`, leftovers `isDefault`, `pickupAddress`, `accountNumber` | 17 |
| **Memo only** (dashboard reads, server never): `returnWindowDays`, `domainVerified`, `eventsPrioritized`, `contactPhone`, `tracking.spend` | 5 |
| **Duplicates**: ad spend typed twice (`tracking.spend` vs `/admin/ads/spend`); two quiet-hour settings (`waMessages.quiet`, `cart_recovery.quietHours`); two things named «السياسات» (`store.shippingPolicy/returnPolicy` text vs shipping method `policies`) | 3 |
| **Misplaced**: `returnWindowDays`, `lowStockAt`, `store.shippingPolicy/returnPolicy`, `waMessages.freeText`, `waMessages.paymentDiscountId`, `waMessages.notPaid`; tab «الطلبات والدفع» holds no payment | 6 |
| Server reads with no screen | none (except `meta.source`, set by Meta connect on purpose) |
| Edited in two places | none (each key has one screen; the duplicates are two keys for one idea) |

## 3. Proposal: A or B

| | A: one step-by-step settings page | B: settings stay in their pages + guided setup |
|---|---|---|
| What the merchant sees | One long wizard; each page's settings tab points into it | A setup list in `/settings` (steps with done marks, السابق / التالي, skip); each step shows the same cards the page shows |
| Duplicate forms | None, but every module loses its settings tab | None: one shared component per card, mounted in both the page and the step |
| Daily use (change one number later) | Merchant must remember which step holds it | Setting sits next to the work it changes (confirmation rules in confirmation, prices in shipping) |
| Fit with the approved UI (frozen) | Large change to 7 pages | Additive: one new tab, 6 moves |
| Saving rule (`CLAUDE.md` 4) | Must still save per container: a wizard tempts one save at the end | Cards already save themselves (`useSectionSaves`); unchanged |
| Settings that need a link first (WhatsApp, Meta) | Wizard blocks on outside steps | Step shows the link card, then its settings |
| Work | Large | Medium |

**Recommendation: B.** The merchant sets up once but edits for months; edits belong where the work
is. B reuses the cards as they are (each already a component with its own save), changes no approved
page, and still gives a first-time merchant one clear path with progress. A would split every module
from its own settings and break the habit the dashboard already teaches.

### B: step order and contents

| # | Step | Cards (existing component) | Required to take orders |
|---|---|---|---|
| 1 | بيانات المتجر | بيانات المتجر, الشعار, التواصل والسوشيال (`StoreSettings.tsx` parts) | name (set at sign-up) |
| 2 | الدفع | cash on delivery and transfer methods (`TransferChannelCard.tsx`, COD card from `PaymentAppSettingsPage.tsx`) | yes: at least 1 offered method (`storefront/config.go` `offered`; transfers need `accounts`) |
| 3 | الشحن | add method (`AddShippingDialog.tsx`), prices (`ShippingPricing.tsx`), السياسات (`ShippingPolicies.tsx`), policy texts (moved here) | yes: at least 1 enabled method with a price in a governorate (else checkout «لا يتوفر الشحن إلى هذه المحافظة», `storefront/checkout.go:125`) |
| 4 | التأكيد وواتساب | link (`LinkNumberCard` / `OfficialConfirmCard`), رسائل التأكيد, قواعد التأكيد, تذكير التأكيد | no (orders wait by hand without it) |
| 5 | العملاء | تقييم العملاء, نسبة الثقة, قاعدة المنصة (`CustomerSettings.tsx` parts) | no (defaults work) |
| 6 | الإعلانات | platforms (`PlatformsCard.tsx`), متى يُحتسب الشراء؟ | no |
| 7 | السلات المتروكة | `RecoveryMessagesCard.tsx` | no |
| 8 | تشغيل المتجر | تشغيل المتجر (`active`, link, domain) | `active` = true (default) |

Also needed to sell, outside settings: at least 1 active product (show as a step note, link to `/products/new`).

### B: moves (one place each, no copies)

| Setting | From | To |
|---|---|---|
| `returnWindowDays` | `/settings/order-flow` | returns page (new settings tab) |
| `lowStockAt` | `/settings/order-flow` | products page (new settings tab) |
| `store.shippingPolicy`, `returnPolicy` | `/settings/store` | `/shipping` settings (rename «نص سياسة الشحن والاستبدال» to end the clash with «السياسات») |
| `waMessages.paymentDiscountId`, `notPaid` | `/confirmation/official/settings` الدفع المقدم | `/payments` (next to the transfer reminder) |
| `waMessages.freeText` | confirmation templates tab | `/abandoned-carts/settings` |
| tab «الطلبات والدفع» | `/settings` | removed once empty |

Clean-ups the owner decides (each its own stage): delete `style` (`StoreSettings.style`, `settings-api.ts`, `storefront/config.go` `Style`); delete or wire `googleOffline` and `adsConversionId`/`gtmId`; delete or use `deliveryDays`, `collectsCash`; drop `isDefault`, `pickupAddress`, `accountNumber`; keep one ad spend (`/admin/ads/spend`, the one the server reads) and drop `tracking.spend`; one quiet-hours idea or clear labels on both.

### Setup progress from saved values (server computes, one read)

| Step | Done when |
|---|---|
| 1 | `store.name` and (`store.phone` or `store.whatsapp`) and `store.logo` set |
| 2 | at least 1 payment integration `installed && enabled` and `offered` (same function as the store) |
| 3 | at least 1 shipping integration enabled with `rates[gov].ships && price != null` for 1+ governorate |
| 4 | a WhatsApp link (quick `whatsapp_links` ready or official channel) and `confirmation.whatsappEnabled` |
| 5 | any `orderFlow` tier key or `confirmation.trustedRate` saved, or merchant pressed «تخطي» |
| 6 | any `tracking.<p>.enabled && id` or skipped |
| 7 | `cart_recovery.enabled` or skipped |
| 8 | `store.active` and steps 2 and 3 done ("ready to take orders") |

Skips are a saved choice (e.g. `store_settings.setup` `{skipped: [...]}`, new column, migration),
never a guess. Progress = done or skipped steps / 8; "ready to take orders" = steps 2, 3 and
`store.active` (same rules the checkout uses, so the bar never says ready when checkout would
refuse).

## Progress log
- 2026-12-17: audit and proposal written; waits for the owner: A or B, and which clean-ups.
- 2026-12-17: owner approved the clean-ups; done on branch `fix/settings-cleanup`: orphans deleted (`style`, `googleOffline`, `google.adsConversionId|gtmId`, `tracking.spend`, shipping `isDefault|deliveryDays|collectsCash|pickupAddress|accountNumber`, migration 0123), one quiet hours (`waMessages.quiet`, `QuietHoursCard`), the 6 moves (returns, products, shipping, CoCo Pay, abandoned carts tabs), tab «الطلبات والدفع» removed.
- 2026-12-20: reviewed, docs updated (02, 03, 04, 07, 14, 15, PROJECT_MAP), PR opened. Left: guided setup (B) waits for the owner's yes; memo-only keys kept on purpose (`returnWindowDays` warning, `domainVerified`/`eventsPrioritized` checklist, `contactPhone`).
