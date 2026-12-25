# PLAN: full platform review and launch readiness (owner, 2026-12-25)

The owner's words: no stopping, also after a limit; every page, button and figure; full tests, load, attack, user
experience, best speed; the whole notifications system; tidy, nothing old left, every doc updated. What needs his
decision is collected under "For the owner" and asked once at the end; what is plainly right is done at once.
The last answer is «المنصة جاهزة للانطلاق», only with proof for every line below.

Each stage: own PR, CI green, `/code-review` and `/ponytail-review`, docs, live check. Numbers before and after: `docs/17`.

## Done and live
S1 steady screens (#234), S2 speed (#235), S3 cache map (#236), S4 security (#237), S5 live updates and money (#238),
S6 and S7 reliability and code (#239), S8 screens and accessibility (#240). Found by measuring, fixed, load test repeated.

## Left, in this order
- [x] 1. Staging copy (PR #241): merged and live.
- [x] 2. Hand walk, orders and money (PR #242, #243): faults fixed as found; review, merge, live check, staging updated.
- [x] 3. Notifications: an opened record reads its own notices; an answered chat too; every kind rung once on staging, right page, right member, live in two tabs, phone width.
- [x] 4. Hand walk, catalog and store: products, categories, import, stock, discounts, damaged, store on a phone, search, tracking, newsletter, contact.
- [x] 5. Hand walk, customers and messages: customers, tiers, block, abandoned carts, channels, auto replies, templates, reminders.
- [x] 6. Hand walk, the rest: ads, design, landing pages, every settings tab, team member with few permissions, password reset, reports by hand.
- [x] 7. Platform panel: plans, trial, block and unblock, subscription end and return.
- [x] 8. Attack tries on staging; heavy load on GitHub only; speed measured again and tuned.
- [x] 9. Browser tests in CI for what the walk covered and CI does not (permissions, discount, exchange, refusal, loss, plan).
- [x] 10. Every doc rewritten to what is really there (docs 01 to 18, `PROJECT_MAP.md`, `CLAUDE.md` pointers), old plans and stale lines removed.
- [ ] 11. Tidy at the very end (owner, 2026-12-25): `D:/koko` equal to GitHub, worktrees and branches whose work is merged removed after looking inside each (nothing uncommitted or unmerged is lost), `NOW.md` trimmed, my finished sessions archived; final report.

## For the owner (asked once at the end)
- Phone alerts (push or sound) for a new order: today the bell and the tab title only.
- The human check puzzle must be tried by a person.
- Tell him: the supervisor role now has reports, ads and message replies (as its words say), customer service answers messages (#242).
- Tell him: signing out does not cancel a copied sign-in key on the server; a password change does.

- Editing an order that used a percent code keeps the agreed discount amount (110 stays 110 when the pieces are halved): keep, or count the percent again?

- May I delete the second staging test store (link `hazf`, made by me to prove two stores cannot reach each other)? The delete window was opened and cancelled; the delete itself has tests.

## Progress log
- 2026-12-25: S1 to S8 live. Walk so far: sign-up, category, product, shipping, cash on delivery, store order, confirm to deliver, WhatsApp confirm, suspect orders, refuse, return, exchange, lost, collections, refund, receiving pieces; the profit worked out by hand matched (230).
- 2026-12-25: #241 live. Limited member walked on staging: areas right, server refuses the rest (403); extra buttons hidden in #243.
- 2026-12-25: by hand on staging, right: password reset, order import (bad rows refused, Arabic digits, formula and script text harmless), bulk confirm / prepare / ship, courier sheet, waybills, export, order edit, every report tab against the money lines. Wording fixed in #242.
- 2026-12-25: #242 merged (c0bfbef4). #244 `fix/staging-walk-2` open. By hand on staging, right: platform panel (first sign-in, wrong code, stop, restart, hand plan 6+1 and 9+3 months, prices, block, unblock, design request and answer), store settings, confirmation settings, damaged goods with stock back after repair. A second store reached none of the first one's records (17 direct tries: 404, 422 or empty).
- 2026-12-25: walk finished; faults found in it are in #244. Docs 01 to 18 and the map rewritten or checked against the code, three old plans deleted, docs/03 compared column by column with a real database. New browser tests: discount code in the store, plan end and return (exchange, refusal and loss are covered by the API tests on a real database).
- 2026-12-25: #244 merged (e4e72ce4). Load again on main (51783713445): nothing slower; restart drill passed (51783718113). Numbers in docs/17.
- 2026-12-25: staging on e4e72ce, every fix of #244 tried there by hand and right: Arabic digits saved in English, notice reasons, customer's cancel, short transfer names its order and pays nothing, message after a tap, design answer, broken picture, sold-out badge, buy now, tracking remainder and cancelled order, low stock live, trials apart in the panel; three quick orders to one address were held as suspect. Found and fixed: tracking showed the time in 24 hours.
