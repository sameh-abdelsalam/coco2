# Plan: fixes from the owner's third live review (2026-11-30)

> **Status:** Done
> Source: `koko-platform-fixes-prompt.md` (owner's Downloads), section "THIRD REVIEW FINDINGS" (live test
> 2026-11-29 19:56-20:26, items H-1..H-18 and the items still open from reviews 1-2). Reviews 1 and 2
> were handled in `PLAN_platform_fixes_2026-11-29.md` (PRs #51 to #68).
> Scope (owner, 2026-11-30): fix the reported bugs, in the order below. The P0/P1 feature list of the
> same file (pricing, trial, PDPL, legal pages, themes, onboarding, trust page, monthly report) stays
> postponed until the owner asks.
> Rules: CLAUDE.md; before fixing an item, check it still fails (the review ran before some PRs); one
> PR per step (or a few small related items), tests through `bash tools/test-quiet.sh`, no screenshots;
> after each merged step add one line to the Progress log and commit it.

## Owner's answers (2026-11-30)

- Store name, InstaPay address, Vodafone Cash wallet numbers and the full-transfer discount are the
  merchant's own settings (Settings and the payment apps). Nothing is fixed in code; the code must
  only use what the merchant set, and say clearly when something the customer needs is missing.
- The Indonesian WhatsApp number on the test store is intended.
- Transfers are matched automatically by koko Pay; nobody reviews them by hand. A transfer that is
  not matched before its deadline must move on by itself (H-4).
- The dashboard session never ends by itself ("دائم"): no idle logout.
- The Drive backups go to the owner's account sameh.abdelsalam.2002 (done 2026-11-30).
- Order of work: as listed below.

## Steps (in order)

0. Done 2026-11-30: Settings > التتبع figures from the server (`/admin/ads/sources`), the store link and
   own-domain card merged into one card (Settings > المتجر).
1. Monitor false alarm on deploy: the monitor emailed "الـ API لا يستجيب" at 00:15:23 on 2026-11-30
   because a deploy restart (00:15:21-00:15:31) was under way; the API takes the full 10 s to stop.
   Retry the API check before alerting, and find why the API does not stop at once. Applying the
   monitor script on the server needs the owner's yes.
2. H-1 (critical): «أضف للسلة» and «اشتري الآن» on the product page fail with "حدث خطأ غير متوقع".
3. H-3 / F-11 (critical): the order success page shows no wallet number for a transfer. Show the
   numbers the merchant set on the payment app; when an active wallet method has no number, the
   dashboard says so (needs-attention) and checkout does not offer it.
4. H-2 (critical): refusal RF-1003 points at OR-10429, which is a different, delivered order.
5. H-4: transfer deadline passed and the order stayed «فحص التحويل»: an unmatched transfer moves to
   «فشل التحويل» with its actions when the deadline passes (worker), as `docs/11_ORDER_LIFECYCLE.md` says.
6. H-5: order status counters count one order twice (33 for 31 orders: «جديد» and «انتظار التحويل»).
7. H-6: a recovered abandoned cart takes the value of another order; message count without time or status.
8. F-4: WhatsApp template preview joins words without spaces; wa.me buttons open empty; no message log.
9. G-2: server-side ad events: 0 sent in 24 h despite visits and orders.
10. H-7: saving a product (draft toggle only) writes a fake stock movement +10.
11. H-8: the same order shows a different customer name on Home and in the orders list.
12. H-9: the customers page sits on zero counters for about 30 s.
13. H-10: damaged goods loss column always 0.
14. H-11: exchange shipping 65 vs return shipping 24 on the same route; refusal review says «غير مدفوع»
    for a partly paid order.
15. H-12: adding a third store courier fails with «راجع 5 حقول»; the two shipping pages contradict each
    other about which method ships 5 governorates.
16. H-13: bulk print counts 1 for 2 selected orders and stays loading.
17. H-14: order amounts table keeps old values after a refusal and refund («رُدّ للعميل: غير متوفر»).
18. G-7: stale screens after actions (counters after delete, balance dialogs stay open); fixed bars
    cover content on 500 px screens.
19. G-8: no /pay link anywhere in the dashboard; /pay/<order number> says the link is wrong.
20. G-10: exchange has no replacement variant picker; the replacement order shows «مدفوع بالكامل كاش».
21. G-9: cut texts (Vodafone Cash and InstaPay descriptions, shipping warning) and «غير متوفر» instead of
    the real value.
22. Small storefront and list leftovers: G-12 (products repeated in «قد يعجبك أيضًا», category counts
    differ, empty category shown), H-15 («بيبي» announcement, success page title, newsletter without
    an email field, broken «كل المنتجات» banner), H-16 (uploaded image empty in the products list),
    H-17 (duplicate product name, test data: tell the owner).
23. Session: the dashboard stays signed in until the user signs out (owner's answer); check the token
    lifetime and refresh, and remove any idle end.

Owner cleanup (not code): delete team members EM-102 and EM-103; test order OR-10432.

## Progress log

- 2026-11-30: plan written from the third review and the owner's answers. Step 0 done (tracking
  figures on the server, store link card). Next: step 1 (monitor false alarm on deploy).
- 2026-11-30: step 0 merged as #79. Owner found the shipping company connect form empty: the API
  sent `Capabilities` without JSON names; fixed in #80 (test `TestCapabilitiesJSONNames`).
- 2026-11-30: step 1 merged as #81: request contexts end when shutdown starts, so the live-update
  streams no longer hold a deploy restart for 10 s; `koko-monitor.sh` checks again after 30 s. The
  monitor script still has to be copied to the server (owner's yes needed).
- 2026-11-30: step 2 (H-1): the nginx log shows the failing «أضف للسلة» were 502s at 20:12:48-56 on
  2026-11-29, exactly while a deploy restarted the API (the same 10 s as step 1). Fixed by #81; the
  store client also sends GET and PATCH again (up to 3 tries) on 502-504, never a POST. Next: step 3
  (wallet number on the success page).
- 2026-11-30: step 2 merged as #82. Step 3 (H-3 / F-11): the success page already shows the numbers
  the merchant set; the test store's Vodafone Cash had none. A transfer method with no wallet number
  or address is no longer offered at checkout nor accepted (`offered` in `storefront/config.go`,
  test `TestPaymentMethodsNeedAnAccount`), and its settings page tells the merchant why. Next: step 4
  (RF-1003 linked to the wrong order).
- 2026-11-30: step 3 merged as #83. Step 4 (H-2) in #84: RF-1003 was made for the first OR-10429,
  which was later deleted; order numbers were the highest number + 1, so a new order took OR-10429.
  The count now lives in op_counters (kind OR) and never goes back. RF-1003 itself is old test data.
- 2026-11-30: step 5 (H-4): a transfer the customer gave a transaction number for («فحص التحويل»)
  now fails at the deadline like an awaiting one, with the number in the reason, and a failed
  transfer still matches by that number when the money arrives late (test
  `TestCheckingTransferFailsAfterWaitingTime`). Next: step 6 (status counters counting twice).
- 2026-11-30: step 4 merged as #84, step 5 as #85. Monitor script copied to the server with the
  owner's yes (old copy kept as koko-monitor.sh.bak-20261130); it ran clean. Step 6 (H-5) merged as
  #86: an order waiting for a transfer sits only in «انتظار التحويل», so the status tabs add up to
  «الكل». Step 7 (H-6) in #87: a cart counts as recovered by WhatsApp only after a recovery message
  to its phone was really sent before the order; the recovered value stays the order's total.
- 2026-11-30: step 8 (F-4): the template preview was read on the live dashboard (page text, no
  screenshot): spaces and line breaks are right, so the joined words in the review came from the
  tester's text reading, not the page. The abandoned cart WhatsApp button now opens with a ready
  message. Left from F-4: a WhatsApp message log page (a feature; ask the owner). Next: step 9 (G-2,
  server-side ad events).
- 2026-11-30: step 7 merged as #87, step 8 as #88. Step 9 (G-2): the live data shows ad_events
  empty because the test store has server sending off (`tracking.serverSide = false`) and no Meta
  access token, so nothing is wrong in the sending; the home events card said "after the first
  visit", it now says server sending is off and where to turn it on. Step 10 (H-7): a product save
  re-made its variants, and a variant sent with a made-up id got a new id, so its whole stock showed
  as an edit; `keepVariantIDs` keeps the existing id (same name, or the only one), test in
  `stock_log_pg_test.go`. Step 11 (H-8, also F-5): the home "latest orders" took six orders from the
  browser cache; it now reads the six newest from the server (`useOrdersPage('limit=6')`).
  Next: step 12 (customers page slow).
- 2026-11-30: steps 9-11 merged as #89. Step 12 (H-9): the server answered the customers list in
  16-50 ms during the review; the page opened on empty counters because it kept no answer and was
  not read ahead. It now keeps the last answer per query (`cachedCustomersPage`) and the first page
  is read at sign-in with the orders. Step 13 (H-10): both damaged items on the live store are
  «أُصلح», and a repaired or compensated piece is no loss, so 0 was right; the loss cell now says
  «لا خسارة (أُصلح)» instead of a bare 0. Next: step 14 (shipping cost on the same route, refusal
  payment label).
- 2026-11-30: steps 12-13 merged as #90. Step 14 (H-11): the case window summary showed «غير مدفوع»
  for any order not fully paid; it now shows the order's real payment status (e.g. «مدفوع جزئيًا»).
  Exchange (65) and return (24) shipping differ because they are two different prices the merchant
  set per governorate; the shipping hint now names which price is used. Step 15 (H-12): adding a
  courier failed because 5 governorates were on in two methods (from before the one-method rule)
  and each page blocked the other. Now the method serving them today (older SH number, as the store
  picks) saves normally and only the newer one is asked to stop them, in the dashboard
  (`servedElsewhere`) and the server (`Conflicts`, test `TestOldOverlapDoesNotBlockTheServingMethod`).
  Next: step 16 (bulk print count and loading).
- 2026-11-30: steps 14-15 merged as #91. Step 16 (H-13): one of the two selected orders could not
  get a waybill, so "طباعة 1 بوليصة" was right but unexplained; a warning now names the skipped
  orders and why before the paper prompt. The print frame waits at most 5 s for fonts and images,
  so a slow image no longer keeps the button loading. Step 17 (H-14): OR-10430 (refusal RF-1004,
  16 of 40 refunded) showed «يحصّله المندوب 650»; the amounts table now shows «لا يوجد» for an order
  refused, cancelled, fully returned, lost or refunded (display only, the ledger is unchanged).
  Found: OR-10430 still has delivery status «جديد» although refusal RF-1004 was registered on it;
  check in step 20 with the exchange items. Next: step 18 (stale screens, bars on 500 px).
- 2026-11-30: steps 16-17 merged as #92. Step 18 (G-7): the carrier balance dialog waited for two
  reloads after a saved movement (and showed a failed reload as an error), so it stayed open with
  its spinner; it now closes once saved and reads the balance behind it. Every delete now reads the
  sidebar and «تحتاج تدخّلك» counters and the open lists again (`refreshSideData`). The floating
  table bar's spacer follows the bar's real height, so on a narrow screen the pagination is not
  under it. Step 19 (G-8): `GET /admin/orders/{id}/pay-link` gives the payment page of an order
  waiting for a transfer (the link sent on WhatsApp), and the order's money panel has «نسخ رابط
  الدفع» (test in `TestPaymentPage`). /pay/<order number> stays invalid on purpose: the code is
  private. Next: step 20 (exchange variant picker, replacement label, OR-10430 status).
- 2026-11-30: steps 18-19 merged as #93. Step 20 (G-10): the replacement variant picker exists since
  #56 (before the review: «يُرسل بدلًا منها (اضغط لاختيار مقاس أو لون آخر)» in the case window).
  The orders list wrote «كاش» under an exchange's replacement order; it now says «مغطى برصيد
  الاستبدال» from the order's credit. OR-10430 «جديد» is right: its history shows it was reopened
  after the refusal. That showed a mistake in step 17: a reopened refunded order is collected
  again, so «لا يوجد» now follows the delivery status only. Next: step 21 (cut texts, «غير متوفر»).
- 2026-11-30: step 20 merged as #95; #94 (another session: order details page as stacked tables)
  merged too. Both deployed together. Docs updated (07 section 9 item 6, work board). Next: step 21
  (cut texts, «غير متوفر»), worked in a separate worktree, never in the shared D:\koko checkout.
- 2026-11-30: step 21 (G-9): the live Vodafone Cash settings and the payments page were read in the
  browser (page text and element sizes, no screenshot): no text is cut and the code has no
  clamp or truncate there, so the cut texts in the review came from the tester's text reading. Empty
  cells (`NotAvailable`) now say «لا يوجد» instead of «غير متوفر». Next: step 22 (store and list
  leftovers).
- 2026-11-30: step 21 merged as #97. Step 22 (store and list leftovers), checked on the live store and
  dashboard (page text, no screenshot): «بيبي» is the announcement the merchant typed in Settings, not
  code; the empty categories «ا» and «اختبار مراجعة3» are hidden (one category, 23 products), already
  fixed by #68; 23 in the store vs 24 in the dashboard is right (the dashboard counts one draft);
  the dashboard product images load (H-16). Fixed: the success page title names the order («طلب
  OR-…» instead of «تتبع الطلب»); the endless «قد يعجبك أيضًا» carousel draws the list three times,
  now only the middle copy is read by screen readers; the no-photo box no longer shows the alt text
  over it. H-17 (duplicate product name) is test data for the owner. Next: step 23 (session).
- 2026-11-30: step 23: the dashboard stays signed in until the user signs out. Tokens last 30 days
  (`JWT_TTL` default) and `POST /auth/refresh` renews one for an active account; the dashboard renews
  on start and every 6 hours (`lib/api/session.ts`). A removed account gets no new token. Steps 0-23
  are done; left only the WhatsApp message log (owner to decide).
- 2026-11-30: WhatsApp message log (owner's go): Settings > تأكيد الطلبات shows every message with its
  time, customer, order, kind and status (tabs sent / waiting / failed); a row opens the text and the
  failure reason. `GET /admin/whatsapp/messages`, migration 0041 (`done_at`). The plan is complete.
