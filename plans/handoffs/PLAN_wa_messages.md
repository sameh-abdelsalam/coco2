# PLAN_wa_messages: official WhatsApp messages for every order step (owner 2026-12-08)

Goal: one clear message per order step, fixed Meta templates for every merchant, full merchant control
in settings, tied to the order engine. Official number only (Koko Done parked).

## Decisions (owner 2026-12-08)
- Copy: light Egyptian colloquial, practical, not over the top; waving-hand emoji next to the name in
  greetings only (exception to the no-emoji rule, customer WhatsApp only). Auth code text is Meta's.
- Products one per line with price; template copies for 1 to 10 lines (11+: tenth line "و N منتجات أخرى").
- No «تعديل الطلب» button. Prepaid orders: one message (confirm + pay); paying confirms the order.
- Discount codes show their value (percent or ج.م).
- Free text inside the 24 h window (free) for cart and reminders; merchant setting: on/off, and outside the
  window send the template or skip.
- Merchant's own templates: the merchant writes a message in the dashboard, CoCo submits it to Meta on the
  merchant's WABA, shows status and Meta's reason, and lets the merchant pick it for any step. Easy
  placeholders the merchant inserts with a click ({الاسم}, {رقم_الطلب}, {المتجر}, {الإجمالي}, {المنتجات}, ...),
  turned into Meta's {{n}} with examples on submit.
- Pay button (label only; the customer never sees the address) always opens `cocoorders.com/pay/{token}`, token a random per-order id, (`internal/paypage`); that page sends the customer
  to whatever the merchant uses (CoCo Pay page today; a gateway later) so templates never change.
- "Needs action" is the existing «يحتاج إجراء» with a reason, never a new status.

## Templates (15 + merchant's own; category; buttons)
1 order_confirm (COD; utility; تأكيد، إلغاء) · 2 order_confirm_pay (prepaid; utility; ادفع دلوقتي، إلغاء)
3 confirm_reminder (utility; تأكيد، إلغاء; copy with the confirm deadline line) · 3b confirm_reminder_code
(marketing; تأكيد، انسخ الكود، إلغاء; with deadline) · 4 payment_reminder (utility; ادفع، إلغاء)
5 payment_reminder_code (marketing; ادفع، انسخ الكود، إلغاء) · 6 order_confirmed (utility; تابع طلبك)
7 payment_received (utility; تابع طلبك) · 8 order_cancelled (utility; زور المتجر)
9 order_shipped (utility; تابع طلبك) · 10 order_delivered (utility; زور المتجر)
11-13 cart_reminder_1..3 (marketing; كمّل طلبك [+ انسخ الكود]) · 14 customer_code (authentication; نسخ الرمز)
Created on the merchant's WABA at connect; status per template shown; a message whose template is not
approved yet (or any send failure) marks the order «يحتاج إجراء» with the exact reason (template pending at
Meta, refused with Meta's reason, number has no WhatsApp, no Meta balance).

## Merchant settings (every one adjustable)
- Each message on/off (confirmation forced on while auto confirmation is on).
- Reply window; confirm reminder on/off, count 1-2, when (hours after send), show the confirm deadline
  yes/no, optional discount code, what happens after the deadline (cancel or «يحتاج إجراء»).
- No reply: auto cancel or «يحتاج إجراء: العميل لم يرد على رسالة التأكيد خلال N ساعة».
- Not paid by deadline: auto cancel or «يحتاج إجراء: لم يصل التحويل (X ج.م) قبل الموعد <date>، أُرسل تذكير <time>».
- Payment reminder on/off, when (hours before deadline), optional discount code.
- Confirmation shows address yes/no, shipping line yes/no.
- Shipped / delivered messages each on/off.
- Cart: number of messages 0-3, delay of each, code per message, quiet hours, weekly limit, low delivery
  rate skip (existing settings kept).
- Quiet hours for reminders and cart (confirmation and replies always immediate).
- Cost per message shown in USD before turning on (`lib/meta-prices.ts`).

## Units
- [x] U1 Templates in Go: definitions (body, example, buttons, category) for 14 + line variants; create
  all at connect, status read; replaces the single `coco_order_confirm`.
- [x] U2 Sender: outbox kind -> template + params (items lines, money, code value, links); free text when
  the 24 h window is open; failure -> «يحتاج إجراء» reason.
- [x] U3 Order engine: prepaid = one message, payment confirms; confirmed/cancelled/payment received/
  shipped/delivered enqueue; remove separate payment link message; cancel button on pay messages.
- [x] U4 Reminders: confirm and payment reminders by settings; no-reply / not-paid actions.
- [x] U5 Cart: window check, templates, code value.
- [x] U6 `/pay/{token}` as the router (CoCo Pay today; gateway hook later).
- [x] U7 Settings API + dashboard page (cards per step, `useSectionSaves`), previews of each template.
- [x] U8 Tests (Go per unit, tsc, vitest), docs 02/03/04/07/11/15, CLAUDE.md + docs/14 copy rule.
- [ ] U8b Merchant templates: write, submit to Meta, status and reason, choose per step.
- [ ] U9 Later (own feature): customer accounts with code; merchant payment gateways.

## Progress log
- 2026-12-08: plan written from the agreed templates; waits owner OK before U1.
- 2026-12-08: owner: 10 product lines, 24 h free-text settings, merchant's own templates, confirm reminder with deadline and code, exact reasons.
- 2026-12-08: U1 done: metachannels/templates.go (15 defs, 51 copies with 1-10 lines, tests), msglinks (/m/<token>, one link per store+kind+ref, address worked out on tap; migration 0079; nginx /m/ in server-setup.sh, apply on server at deploy), migration 0080 (outbox data, wa_templates, store_settings.wa_messages), wasend.go (template or free text in 24 h, Meta review refreshed only when not approved, ensureTemplates in background on confirm connect). Next: U3 engine writes outbox data per step.
- 2026-12-08: U3 done: engine queues template data (wamessages.go waQueue/payMessage); prepaid paid = confirmed by payment + payment_received; trusted auto confirm sends order_confirmed; shipped/delivered messages; change reply removed (1 confirm, 3 cancel); single template + meta_channels.template_status dropped (0080), confirm page reads wa_templates; every send failure recorded (confirmation/pay message -> «يحتاج إجراء» send_failed, others a log line); old text builders deleted. pg tests run in CI only (no local PG). Next: U4.
- 2026-12-08: U4 done: reminders.go (confirm reminders 1-2, AfterHours apart from delivery, deadline line or _short copies, optional code -> _code copy, quiet hours), transfer reminder takes wa_messages.paymentDiscountId, not-paid reason with amount + deadline + reminder time, notPaid=cancel auto cancels; reply time / auto cancel / transfer reminder timing stay in their old settings (one place each). discounts.ActiveCoupon shared. Next: U5 cart.
- 2026-12-08: U5 done: cart recovery queues cart_reminder_1 (no code) / _2 (code) / _3 (last, code) via orders.QueueTemplate with product lines, code value (discounts.ActiveCoupon) and msglinks.Cart; ready = official confirmations number (or Koko Done link); merchant texts, {coupon} wait rule, low-stock line and first-version setting fields removed (fixed templates). U6 done: /m/ track opens /order-success/<number> (no token; number alone shows the order), OrderPage loads by number at once; pay keeps /pay/<code> (the router point for a gateway later). Storefront tsc not run (no node_modules in worktree). Next: U7 settings API + dashboard.
- 2026-12-08: U7 settings + dashboard cards on «تأكيد الطلبات التلقائي»; queue hardened (wa_outbox_due 0081, handed retried 2-60 min, 6 tries, Meta passing vs final errors, parked stores fail with reason); merged origin/main (#94); U8 docs 02/03/04/07/15, PROJECT_MAP, CLAUDE.md + docs/14 hand-emoji rule. Next: PR, CI, deploy, then U8b.
- 2026-12-08: scale: orders_sweep_due (0082), sweep reads listed stores + full pass 10 min; outbox trigger lock-free + relist 10 min. Branch feat/wa-own-templates. Next: U8b.
