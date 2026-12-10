# PLAN subscription lock (owner 2026-12-11)

Worktree D:/koko-wt/realtime. Owner agreed in chat 2026-12-11; tests on GitHub only.

## Rules agreed
- Free week ends at the start of day 7, Cairo (sign-up day is day 1). Banner on every dashboard page
  with days left and a pay button, during the free week and in the last 7 days of a paid period.
- Not paid at the end: everything stops. Dashboard shows only the lock screen (banner, pay button,
  subscription page); store shows «المتجر متوقف مؤقتًا», no new orders; automatic messages, carts,
  ads, webhooks, store keys and order timers stop (held, not lost). Data kept.
- 3 days after the stop: the store is closed (storefront gone, 404); the owner can still sign in to pay.
- Data deleted 30 days after closing (90 if the store ever paid); email warnings before.
- Paying (or days from the platform panel) reopens everything at once.
- Later unit: platform admin restyled like the dashboard (side menu, same tables, a page each).

## Units
- [x] S1 Server gate: tenant open = status active AND paid_until > now; dashboard API 402
  `subscription_ended` except subscription, profile, me, events; storefront `store_paused`/closed;
  workers skip stopped stores; free week to start of day 7 Cairo. Tests.
- [x] S2 Dashboard banner, countdown, lock screen.
- [x] S3 Storefront paused / closed page.
- [x] S4 Closing after 3 days, deletion after 30/90 days, warning emails, platform panel states.
- [x] S5 Whole path test: trial -> stop -> pay -> everything back.
- [x] S6 Platform admin restyle.

## Progress log
- 2026-12-11: S3 store paused page; S4 purge (billing/purge.go, worker store-purge hourly, migration 0098, closing/deleting emails); S5 TestTrialStopPayReopens + TestPurgeStores. Next: CI, then S6.
- 2026-12-11: S2 done (/auth/me subscription, SubscriptionBar + SubscriptionLock in App, 402 refreshes). Next S3.
- 2026-12-11: S1 done (auth.ErrSubscriptionEnded + openRoute, db.StoreState/StoreOpen, storekeys paused/closed, domains closed 404, workers skip, free week to day 7 Cairo, tests). Next S2.
- 2026-12-11: plan written; one live store (fareda) paid to 2027-12-11, not affected.
