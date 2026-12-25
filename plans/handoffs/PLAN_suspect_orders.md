# PLAN: suspect orders page and bot protection (2026-12-25)

State: approved by the owner 2026-12-25, all stages to production without stopping, each checked live.
Goal: fake, duplicate and bot orders never cost the merchant messages, stock or time, and no real
order is ever lost.

## Rules that protect the real customer
1. Doubt never refuses an order: it is a real order with its number, only held. The customer sees the normal thank-you page and can track it.
2. One weak signal never holds. Holding needs one strong signal (list below) or two weak ones.
3. Never held: a number that received an order before (store or platform tier trusted / good), a prepaid order (the transfer proves it), an order made in the dashboard.
4. Nobody waits for ever: a held order the merchant did not touch in `holdHours` (default 2) is released by itself into the normal confirmation. Exception: held during a flood, waits for the merchant.
5. A shared mobile address (CGNAT) alone is never a reason.
6. A failure in the check itself lets the order through as normal.

## Found in the code (2026-12-25)
- Duplicate flag (`orders/flags.go`): same phone within a day; drawn only as 10px text under the customer's name (`OrderRow.tsx:98`) and as a list filter. Does not stop anything: `startConfirmation` (`engine_money.go`) sends a second WhatsApp message, and a trusted customer's duplicate under the call amount is confirmed by itself.
- `POST /carts/{id}/checkout` answers 429 after 20 tries an hour per address and store (failed tries count too): real buyers behind one carrier address in a big campaign can be refused, and the merchant never knows.
- A blocked number is refused at checkout with no record for the merchant.
- Merchants' own domains are DNS only (not behind Cloudflare).
- Carts already keep `client_ip`, `user_agent`, `created_at` (0024, 0028).

## Signals (computed on the server in checkout)
Strong (hold alone): same phone and same products within 24 h; flood mode on and the number is new; past the soft address limit.
Weak (two needed): checkout seconds after the cart opened; name or address is random characters or one repeated letter; many different phones from one address and browser in an hour; same address text with different phones; same phone with different products within 24 h.
Flood: a store's new-number orders in 10 minutes far above its own usual, with a fixed floor so a small store or a campaign does not trip it; a campaign shows ad attribution and varied addresses, a flood does not.

## Page «الطلبات المشكوك فيها» (`/suspect-orders`, sidebar under السلات المتروكة, with a counter)
Tabs: قيد المراجعة | مكررة | محاولات لم تكتمل | تمت مراجعتها | الإعدادات
- Row: order, customer, products, amount, the reason in plain words, when it releases itself.
- Actions: طلب سليم (release: normal confirmation starts) | طلب وهمي (cancel) | طلب وهمي وحظر الرقم. Duplicate: الاثنان مطلوبان | إلغاء المكرر, with the first order shown beside it. Bulk in `FloatingActionBar`.
- محاولات لم تكتمل: checkouts refused (blocked number, address limit): name, phone, products, reason; contact, or unblock.
- Settings: on / off, `holdHours`, hold duplicates, hold in a flood. Saved by its own button.
- Held orders leave the orders tabs and counters; search and the order's own page still open them, with the reason.

## Stages (each: own PR, review, green CI, docs, live check)
- [ ] S1 Duplicates and the held state: migration (review state, reasons, release time on `orders`; indexes), gate before `startConfirmation` in the order engine, release / fake / fake+block steps, worker release, list and counters leave held orders out; page with the first two tabs; clear `StatusNote` in the orders table instead of the 10px text.
- [ ] S2 No real buyer refused: soft address limit holds instead of 429, hard limit far higher for scripts; table of refused checkouts (phone once a day, 30 days kept, size capped) and its tab.
- [ ] S3 Signals: the check with its weights in one file, tests with real-looking and bot-looking orders; settings tab.
- [ ] S4 Flood: detection per store, bell to the merchant, no message sent for new numbers while it lasts, bulk review, alert to the platform owner when many stores are hit.
- [ ] S5 Our own captcha (owner 2026-12-25: designed by us, no Google, no cost): a slider puzzle at the order button, only for a suspect order or in a flood. The picture and the gap are made on the server (Go standard image package); the browser never gets the right place; the answer is checked on the server, one use, tied to the cart, ends in 2 minutes, 3 tries then a new picture (the slider goes back to the start by itself, animated). Beside it the browser solves a small calculation, so bulk orders cost the bot time. Keyboard works. Look (owner 2026-12-25): the platform look (dark and lime, light and green), Thmanyah Sans, 7px; the background is exactly 4 different random geometric shapes that never overlap each other or the path of the piece, the piece is one solid brand-color geometric shape that fits an empty place of the same shape and changes with every picture (triangle, circle, square, diamond, hexagon, pentagon, star); no button in it: the right answer closes it by itself and the order goes on. Passed: goes on as normal unless a strong signal holds it. Failed 3 pictures, cannot see it, or a theme without it: hold, never refuse. Limit: a bot written for it can solve it, so it is an extra layer, not the base.
- Dropped (owner 2026-12-25): edge protection for merchants own domains. No paid service.

## Must also be right
- Ads: the server's Purchase and the store pixel wait for release, so fake orders do not teach the ads wrong.
- Reports, new-order counts, abandoned-cart recovery, coupon uses: a fake order counts nowhere and gives its coupon use back.
- Marking fake never lowers the number's platform rating by one store alone.
- Load: the check adds few indexed reads to checkout; load test before S3 goes live.
- Privacy: address and browser details are never shown to the merchant, only the reason.

## Known limit
No merchants yet, so the numbers start mild and are tuned from released / fake decisions once real traffic comes. A patient person ordering by hand from a new number still passes to the WhatsApp confirmation.

## Progress log
- 2026-12-25: PR 229: API and E2E green; review: 5 findings fixed (ads purchase with browser-only pixels, recovered carts, dropping the only order, blocking a deleted customer, file name).
- 2026-12-25: owner: yes to everything. S1 written (migration 0125, `orders/review.go`, page, settings tab moved here from S3). Next: CI, review, merge, live check.
- 2026-12-25: owner: our own captcha instead of Google; mockup shown, waits for a yes.
- 2026-12-25: owner: Google captcha in the order, own domains dropped, nothing paid; S5 rewritten.
- 2026-12-25: code read, design written. Next: the owner's yes, then worktree `D:/koko-wt-suspect`, branch `feat/suspect-orders`, move this file there, S1.
