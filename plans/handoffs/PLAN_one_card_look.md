# PLAN: one card for the whole dashboard, and copy a merchant understands

Owner asked on 2026-12-04, in his own words:

- Review the whole dashboard, no page left out.
- Never two cards in one card, and never two jobs in one card.
- Every card has an icon, a title, a description, and a green head.
- No numbers on cards: a fitting icon in place of every number.
- A table inside a card must not look like a container inside a container.
- Review every text in the dashboard (fields, cards, settings, payments, shipping and the rest)
  so that an Egyptian merchant reads the explanation once and understands what the thing does.

The rules this produced are in `CLAUDE.md` section 4 and `docs/16_RULES_DETAILS.md` section 4.

## Done

- [x] `src/components/ui/card.tsx`: the one `Card` (green head, icon, title, description, `aside`,
      `SmoothHeight` body) and `CardTable` (a table flush inside a card, no border of its own).
- [x] `SettingsCard` deleted; all 45 of its call sites moved to `Card`, each with a chosen icon.
- [x] Numbering removed from the card and from the 7 files that passed `n` (confirmation steps,
      manager approval steps, order-flow steps, customer tiers).
- [x] Tables that sat in a bordered box inside a card moved to `CardTable`: message log, approvals
      log, campaign performance.
- [x] The chosen sub-tab in Settings > تتبع الإعلانات is now solid `#0F9D58` with white text.
- [x] `Step` (the second, numbered card of the create, edit and record pages) deleted from
      `common/form.tsx`; all 45 of its call sites across orders, products, customers, categories,
      discounts and team moved to `Card`, each with a chosen icon and no number.
- [x] The head's line is dashed green under the title and the description (owner, 2026-12-04).
- [x] U01 done: every card built by hand is now `Card` - shipping policies, prices and billing, the
      shipping and payment app pages and the app tiles, carrier accounts, the carts summary and
      insights, the recovery messages, collections, returns, damaged, the home hero and its shipping
      card, the reports and money panels, the filters card, the recent orders feed, the ad tracking
      card, and the record header of every order, product and customer page. The accordion sections
      of Settings > المتجر use the same card through its new `onToggle`, so an opening card and a
      plain one look the same closed. Only two boxes are left outside the card on purpose: the
      sign-in gate (`AuthGate`) and the placeholder that holds a card's place while its figures
      load; neither is a card about a job.
- [x] U06 done: `src/lib/__tests__/card.test.ts` guards the rule over the source (green head, dashed
      line, icon and title and description, no numbering, no `SettingsCard` or `Step` left, no card
      built by hand, no `TABLE_CARD` inside a card). 23 tests pass.
- [x] Build, 18 unit tests and the copy rules all pass.

## Left to do, in order

- [x] U02 Split every card that does two jobs (2026-12-04: CampaignPerformance/Spend already split; RecoveryMessagesCard split into "قواعد إرسال رسائل الاسترجاع" + "رسائل الاسترجاع", each with its own SectionActions via useSectionSaves; all 116 card titles reviewed, no other two-job card). Found so far:
      `settings/tracking/CampaignPerformanceCard` (reading the campaign table, and writing in the
      month's spend) - the spend block needs its own component with its own state before it can
      become its own card. Go through the rest of the pages and list the others first.
- [x] U03 (2026-12-04: no Card renders inside a Card; two hand-built cards found and made `Card`: CreateDamagedPage "القطعة التالفة", StoreDesignOffer (numbered steps gone, empty third card dropped); card.test now catches any hand-built <section> card in any class order; option rows, KPI tiles, toolbars and CartsInsights sub-lists are not cards and stay) Sweep for a card inside a card across every page, and for a bordered box inside a card
      that is really a second card.
- [x] U04 (2026-12-04: 5 cards got a line: تطبيق المصادقة x2, ربط المتجر, صحة التتبع, الإعدادات; card.test now fails on a Card without description=) Give every card that still has no description one line saying what it is for.
- [x] U05 (2026-12-04, two passes, see Progress log) The copy review: every title, description, label, placeholder, helper line, empty state
      and status explanation in `apps/admin-dashboard/src`, rewritten where it is unclear, too
      technical or does not say what the function really does. Keep the rules of section 2 of
      `CLAUDE.md` (simple Modern Standard Arabic, never first person, no emoji, English digits,
      never the word فلوس). Check each replacement against what the code actually does.

## Progress log

- 2026-12-04: U05 first pass (OpenCode helpers failed: region block + server errors, so done by Claude). All 3312 Arabic lines extracted; flagged by technical/first-person/outdated words (200 lines) and fixed 12: 'الخادم' -> المنصة/removed in tracking, order and return screens and koko Pay health; TrackingOverviewCard no longer says sending starts 'عند تشغيل المتجر والخلفية'. Webhooks card kept technical (developer audience); customer message replyChange keeps first person (store's voice, allowed). Second pass: all 2195 unique UI strings (12+ chars, Webhooks card excluded) read; 17 fixed: first person (سأطالب، سأوفر، سأكتب، اتصلت، معي، نسمح، نراقب), 'الخطوة 1' references to a numbered card, koko -> CoCo Orders, ستايل -> تصميم, كاش -> نقدًا, outdated 'بعد تشغيل المتجر' lines. copy rules + tsc + tests pass.

- 2026-12-04: the card itself, the 45 settings call sites, the numbering, the three tables and the
  green sub-tab. Build and tests green. Nothing committed yet.
- 2026-12-04: `Step` deleted and its 45 call sites moved to `Card` with icons, so there is now one
  card component in the dashboard and no numbering anywhere. Head line made dashed. Build green,
  copy rules clean, checked on the local dashboard (products/new, settings).
- 2026-12-04: every hand-built card converted (U01) and the source guard test added (U06). Build,
  23 unit tests and the copy rules all pass; checked on the local dashboard. Left: U02 (splitting
  the cards that do two jobs), U03, U04 and the copy review U05.
