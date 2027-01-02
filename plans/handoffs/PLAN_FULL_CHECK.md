# Full check before the platform's own ads (owner, 2027-01-02)

Goal, in the owner's words: every part read line by line, fixed, tested, documented and published, until one sentence is
true: «جاهزين لتشغيل الإعلانات للمنصة». Keep working across usage limits; never claim ready before every box is ticked.
Base: `PLAN_LAUNCH_CHECK.md` read all the older code (stages 1 to 7) on 2026-12-30. This plan reads every setting from its
field to the code that applies it, and everything changed since.

Rules: tests on GitHub only, heavy load on GitHub machines or the staging copy, never on the live site; test accounts on
the test machine or staging; nothing deleted for good without the owner's yes. Worktree `D:/koko-wt-settings`, PR 288.

## Stages
- [x] 1. Store, orders, customers, carts, suspect orders, stock, returns settings.
- [x] 2. Shipping companies, accounts, prices; payment: cash, CoCo Pay, upfront rewards.
- [x] 3. WhatsApp: linking, templates, every message, send errors, log.
- [x] 4. Channels, comments, inbox, ads tracking, audiences, catalog, links, weekly report.
- [x] 5. Team, permissions, manager approval, sign-in, account change, email codes.
- [x] 6. Reports: every number against its query.
- [x] 7. Store against every setting turned on and off (e2e): design, policies, contact, payment options, shipping, tracking, closed store.
- [x] 8. PR 288: CI, `/code-review`, `/ponytail-review`, merge, live check. Then coco-pay PR 5 and PR 287, live check.
- [x] 9. Whole-platform runs on the final version: e2e, attack, crowd, faults, load (the limit in numbers), no downtime, deep checks.
- [x] 9b. Everything out of the server we have (owner, 2027-01-02): API, database, queues, cache, Cloudflare free plan, free
      services; no new or bigger server; each change measured before and after on a GitHub machine, the limit written in numbers.
- [x] 10. A merchant's and a buyer's whole journey on staging: accounts, email and WhatsApp codes, orders, payment, returns.
- [ ] 11. Server order, updates, backups, restore test, monitoring; code and docs order; clean branches and worktrees.

## Findings (fixed unless said)
| Where | What was wrong |
|---|---|
| `storefront/recovery_send.go` | A cart message set to 3 days was never sent: it was due for one instant only. Now it has a day more. |
| `storefront/recovery_send.go`, `orders/reminders.go` | After the quiet hours two messages could reach the customer a minute apart. Now an hour apart (carts), the reminder's own wait (confirmation). |
| `messages/CommentReplyCard.tsx` | The save button stayed on a locked card. |
| `settings/settings.go` | The reply and cancel times, the big order amount and the call choice were not checked by the server: a wrong type saved through the API would stop every order step. |
| `ads/send.go` | A passing Meta fault answered as 400 lost the event for good. Now tried again. |
| dashboard, `integrations/handler.go` | The pay app's name was in English inside Arabic sentences. |

| `ads/spend.go` (new), `reports/profit*.go`, `ads/report.go` | The net profit left out what Meta says was spent, so it was too high; the campaigns table counted a whole month's typed spend for any period. One count now serves both. |
| `ads/signals.go` | An order delivered more than 7 days after it was placed never sent its purchase or delivery to the ad platforms. Now 45 days. |
| `storefront/events.go` | Google Analytics counted a visit or a cart twice (browser and server). The server now sends Google the purchase and order states only. |
| `app-sidebar.tsx`, `AdsPage.tsx` | The permission «الإعلانات والتتبع» opened nothing in the dashboard. |
| `auth/permissions.go` | A member could confirm or ship orders without being able to see them. `orders.view` comes with those permissions. |
| `team/team.go` | A stopped or narrowed member's open page went on receiving live events. A removed member with no work stayed in the performance table. |
| `carts/carts.go` | A member with «السلات المتروكة» could change the recovery messages through the API. Owner only now, as the other settings. |
| `AccountChangeCards.tsx` | A member with no email was told a code was on its way, and none could come. |
| `managerauth/totp.go` | The authenticator app showed the name `coco`. Now `CoCo Orders`. |
| texts | Messages pointed to old page names; «نطاق» and «دومين» were mixed. |
| `cmd/api/main.go`, `auth/handler.go` | The old `/admin/employees` routes were used by no screen and added a member without the manager's code. Removed (branch `perf/server-max`). |

## Progress log
- 2027-01-02: plan made; stage 1 read, its fixes written.
- 2027-01-02: stage 2 read (screens, pricing, connections, domain, store data): no money or saving fault found.
- 2027-01-02: stages 3 to 6 read and fixed (WhatsApp, channels, ads, team, sign-in, reports, domain). Next: stage 7.
- 2027-01-02: stage 7 written: `e2e/tests/store-settings.spec.ts` turns every store setting on and off and reads the store (shipping, cash, transfer and its rewards, pixels, name, policies, closed). Ticked when its CI run is green.
- 2027-01-02: stage 7 green. PR 288 merged (a90eda24) after a fresh backup; live check next. 9b written in PR 289: (its first numbers were the machine's, corrected below).
- 2027-01-02: PR 288 live (smoke ok, migration 0142, no error in the log). coco-pay PR 5 merged; PR 287 waits for its checks.
- 2027-01-02: stage 10 by hand on staging (release a90eda2): sign-up with the emailed code, product, shipping prices, buyer's order, confirm, prepare, ship, deliver; stock 5 to 4, 465 with the company, net 215, all exact. WhatsApp: confirmation sent in seconds, the customer's press confirms the order and the open page follows. Store closed and opened from the settings; all 31 settings pages open, locks name what comes first; forgotten password by email. Returns and a CoCo Pay transfer: e2e only. Fixed: order date day first in the store, cart button on one line at laptop widths, words naming old pages or WhatsApp where a call confirms too.
- 2027-01-02: PR 287 live (ac71fb17, both CoCo Pay copies answer). PR 289 merged (e29c735a), live check running. Stage 9 on e29c735a: attack 53253604404, deep checks 53253607187, no downtime 53253609804, real life 53253613753, load 53253616976. Stage 11 on `docs/full-check-close`.
- 2027-01-02: PR 289 live (smoke ok, no error in the log). Attack, deep checks, no downtime, load passed on e29c735a; real life running. Speed measured again, four runs against four: same number of requests, shorter slowest answers in most runs (`docs/17`).
- 2027-01-02: every running test again on the real server, on a copy (owner): store, dashboard, people, faults, break-in tries, CoCo Pay; numbers in `docs/17`, two small faults fixed (PR 290), the copy removed.
