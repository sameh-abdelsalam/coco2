# Plan: one settings page, a shorter menu, upfront payment rewards (owner, 2027-01-02)

Drawing: `D:/CoCo-Pay-Play/settings-mockup` (`arrange.mjs` places the cards, `data.mjs` holds them), approved 2027-01-02
(«ابدا تنفيذ الكل»). Worktree `D:/koko-wt-settings`, branch `feat/settings-hub`.

## Decisions
- One page at a time, side tabs under bold green group titles, no accordion, one save a card (a create page: one save).
- Transfers: one app `coco_pay`, free text (number, handle, https link), a show/hide switch each, one shared rules set.
- Upfront payment: whole order, shipping only, deposit (percent or fixed); each with its switch and reward (a discount,
  free shipping, or both; shipping only never has free shipping). New store: whole + shipping on, no reward.
- Locked settings (owner, 2027-01-02, everywhere, not WhatsApp only): a setting that depends on another one not on yet is
  faded and locked, with a line saying what to turn on first and a button to it. One shared piece (`NeedsConnection`).
  WhatsApp: while the number is not linked, or the template a setting sends is not approved
  by Meta, its messages and reminders are locked. CoCo Pay: no linked phone or no shown account. Meta: not connected.
- Official Meta WhatsApp only; the quick QR link, external store connection UI, guided setup, its floating button and the
  announcement setting leave the screens. The store connection API and engine stay working.
- Menu 12 items: shipping, payments, channels, team, confirmation leave it; suspect orders = tab in orders; damaged = tab
  in returns. Store design = 3 tabs. Messages log -> customer messages; audience files -> ads; carrier statement -> collections.
- Members with `settings.manage` reach payment and shipping in settings; `catalog.manage` the product import.
- Fields fill the card, neighbours line up, the unit inside the box.

## Stages
- [x] 1. Server money: options, rewards, `coco_pay` merge, migration 0142, store checkout, tests.
- [x] 2. Settings page: groups, pages, payment pages on the new rules, WhatsApp locks.
- [x] 3. Moves: shipping, channels, team, confirmation, customers, carts, ads, products settings into it; old links redirect.
- [x] 4. Menu: 12 items, suspect and damaged tabs, store design tabs; setup, floating button removed.
- [ ] 5. Docs, `settings-check`, `/code-review`, `/ponytail-review`, CI green, merge, live check.

## Progress log
- 2027-01-02: stage 1 started; server rules written (`orders/prepay.go`, `pricing/price.go`).
- 2027-01-02: stages 1 to 4 pushed (a5c8734f), docs written, old setup code removed from the API (its column kept). Left: CI, reviews, merge, live check.
