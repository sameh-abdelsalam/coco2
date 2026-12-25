# PLAN: settings overhaul, the merchant's dashboard (owner, 2026-12-25)

Worktree `D:/koko-wt-settings`, branch `feat/settings-steps` (from `feat/order-check`). Owner's words: `D:/koko/NOW.md`,
lane "Settings overhaul". Full key inventory: `PLAN_SETTINGS_SETUP.md` section 2 (still right after PR #219; the
`review*` keys were added by the suspect orders work). Approved to go on to production without stopping.

## The one pattern

`components/common/SettingsSteps.tsx`: every settings tab is a list of steps on one page, no moving between pages.
- A step is the shared `Card` opened and closed in place; one open at a time, the first open at first; `?step=<id>` opens one from a link.
- Closed, its head says the saved value in words («بعد 6 ساعات»), so the page reads as a summary. An unsaved edit shows on the head too.
- Inside: the question, a one-line example («مثال: ...»), what it affects («يؤثر على: ...»), and its own save (`SectionActions`) last.
- Steps are never numbered (owner, 2026-12-04). The last tab of a page is always called «الإعدادات».

## What goes where

| Page | Steps | Changes |
|---|---|---|
| `/confirmation/settings` | messages, no reply (reply, cancel, result hours), calls (call amount, big orders, risky), reminder | the rules card had two jobs: split in two |
| `/customers?view=settings` | good customer, trusted customer (rate and least delivered together), refusals and block, orders counted, platform rating | the tiers card had 6 numbers in one: split by question; `trustedRate` meets `minDeliveredForTrusted` |
| `/suspect-orders/settings` | review on and time, duplicates, waves | |
| `/products?view=settings` | stock alert | |
| `/returns?view=settings` | return window | |
| `/abandoned-carts/settings` | sending on, when a cart is left, who gets them, messages, quiet hours, free text | quiet hours only here (one place); the confirm reminder names it |
| `/shipping?view=settings` | policy texts | |
| `/shipping/app/{id}` | method, account, who pays, prices | |
| `/payments/app/{id}` | cash on delivery: fee, limit; CoCo Pay: per channel numbers, prepaying, amounts; late transfer | |
| `/ads/settings` (new tab) | server sending, purchase moment, signals, store events | leaves `/ads/events` with the reports only |
| `/messages/auto-reply` | comment reply | |
| `/settings/store` | link and domain, run, details, logo, contact, social, announcement, old links | same shared piece |

## Not real settings today

| Key | Today | Becomes |
|---|---|---|
| `tracking.domainVerified`, `eventsPrioritized` | ticks nobody reads | gone with their card: Meta dropped both steps in 2023 |
| `contactPhone` (shipping company) | saved, shown nowhere | shown as a call button on the company's card |
| `returnWindowDays` | a warning in the return wizard | stays, and its text says it is a warning, not a refusal |

## Stages

- [ ] S1 The shared step, with its test; confirmation, customers, suspect orders, products, returns.
- [ ] S2 Carts, payments, shipping.
- [ ] S3 Ads, comment reply, store; the three keys above.
- [ ] S4 A check in CI that every settings key has a reader on the server (or a named dashboard reader); a save-and-read-back test per page; docs 02, 07, 08, 14, PROJECT_MAP; this plan deleted.
Each: CI green, code review and ponytail review, then live and checked live.

## Progress log
- 2026-12-25: every settings card read in the code; plan written.
- 2026-12-25: S1 to S3 and the CI check written, not run in CI yet. Found and fixed: phone, email and address were saved but shown nowhere in the store; an account written without https:// showed no icon; the logo was not the tab icon as its text said; the shipping company's phone had no use.
- `PLAN_SETTINGS_SETUP.md` stays: its guided setup is on hold with the owner.
