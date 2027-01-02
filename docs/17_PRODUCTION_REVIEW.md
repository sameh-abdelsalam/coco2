# 17. Production reviews and load numbers

What was measured and what the reviews found, newest numbers in the last section. The first part ran on the server
against a separate database; from 2026-12-13 to 2027-01-01 load tests ran on GitHub only; since 2027-01-02 they run on the real server, on a separate
copy (`tools/loadtest/on-server.sh`).

## First stress test (2026-12-09)

| Test | Size | Result |
| --- | --- | --- |
| Load, dashboard + store + writes (`coco-loadtest -c 200 -d 60s`) | 1000 stores, 5 big, 1,995,000 orders | 5171 requests, 86 a second, 0 timeouts, 0 crashes; dashboard p50 2.4 s, p95 4-6 s; checkout p95 14 s; overview p95 15.6 s, profit p50 13.7 s, orders search by name p95 17 s |
| Hostile input on every route (`r.Get/Post/...` in the code, 259 routes, under `/api/v1`, `/admin`, `/storefront`) | 17,412 requests, 32 at once: empty, broken and 6 MB JSON, 100,000-deep arrays, SQL and path tricks in ids, huge page and limit | 0 crashes, 0 hangs over 5 s, API healthy after; one real bug (below) |
| Hostile Liquid (themes, pages, AI tools) | include, nested loops, doubling strings | 3 real holes (below), fixed |
| Server services | `systemctl`, journals | backups, monitor and restore test broken (below), fixed |
| Live site (`tools/live-smoke.sh cocoorders.com`) | read-only | all ok |
| Code reading | auth and permissions, signatures (EasyKash, carriers, Meta), SSRF (webhooks, asset links), body limits, SQL built with `fmt.Sprintf`, report queries | no other finding |

## Findings

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| 1 | Critical | Liquid `{% include "../../../../etc/coco/coco.env" %}` in a merchant's or AI tool's theme or page read any server file into the store page (shown on the test server with `/etc/hostname`). With `APP_SECRET` anyone could sign in as any store. Not used in any live row (checked every text and jsonb column). | `themes/limits.go`: `include` refused at save and at render |
| 2 | High | One line of Liquid held a CPU: `for i in (1..10000000)` 4.8 s, nested loops minutes, and doubling a string with `append` or `capture` took memory without limit (1 GB in 1.7 s). Rendered on every visit, on preview and on publish. | every loop at most 500 rounds (a smaller literal `limit` stays, a setting like `limit: section.limit` is held to 500), all loops of a template at most 1,000,000 (refused before it runs), `append`, `prepend`, `replace`, `replace_first`, `join`, `capture` at most 64 KB, `concat` at most 5000 items, the page at most 4 MB |
| 3 | High | After the rename to coco (2026-12-09) `coco-backup`, `coco-monitor` and `coco-restore-test` pointed at `/usr/local/bin/coco-*.sh`, which did not exist (still `koko-*.sh`): no backup, no monitor alert, no restore test since the switch. | the three scripts from `deploy/ops` installed, old `koko-*.sh` deleted; backup ran (`20261209-0719`), monitor ran clean |
| 4 | Medium | `POST /admin/webhooks/{id}/test` answered 500 for every call (PostgreSQL: inconsistent types deduced for `$1`): the dashboard's test button never worked. | `$1::uuid`; test `TestTestButton` |
| 5 | Medium | Overview report money in: the join read every order of every store (parallel full scan of 2,000,000 orders, 0.56 s alone, 3.5 s mean under load), so it grows with the platform, not the store. | join on `o.tenant_id = $1` too (0.31 s, index `idx_orders_report`) |

## Left, with the reason

- Slow reports and checkout under load: answered by the speed stage below.
- The seal purposes `koko/...` in `carriers`, `domains`, `managerauth`, `metachannels`, `webhooks`
  stay on purpose: changing them would make every saved secret unreadable.
- Theme limits: `for` and `capture` inside `{% raw %}` or `{% comment %}` are rewritten too (raw text would show ` limit: 500`); no theme uses raw. A list longer than 500 is cut at 500 in a theme loop (said in the theme rules of `/themes/spec`).
- Not tested: real Meta, carriers, EasyKash, CoCo Pay on a phone (no test accounts).

## Sweep of 2026-12-13

Read: server (services, ports, firewall, SSH, certificates, backups, row security, logs of 48 hours), package audits,
and the API for SQL built from text, commands, outgoing requests and weak randomness.

| Severity | Finding | Fix |
| --- | --- | --- |
| High | Mylerz: the merchant types the host and the server asked it with a plain client, so a redirect could reach services inside the server. No store uses Mylerz. | public addresses only, `TestPrivateHostRefused` |
| Medium | A crash in one background job stopped the whole worker (orders, messages, transfers), again at each restart while the bad row stayed. Never seen in the logs. | `db.Guard`: the job logs an error and the others go on |
| Medium | Store pages answered 405 to `HEAD` (link checkers, search tools). | PR 202, checked after every deploy |
| Low | `vitest` 3 (tests only, never shipped) had known holes. | `vitest` 5 |
| Low | `coco-api` and `coco-worker` kept rights they do not use. | closed in `deploy/server-setup.sh` and on the server |
| Low | The load test database started with the server. | manual start |

Clean: only ports 22, 80 and 443 open, no password sign-in, TLS 1.2 and up, no failed service, no pending update,
0 errors in the logs but one from the database's own update on 2026-12-12, and no vulnerability in what ships.

## Speed stage of the launch review (2026-12-25)

`loadtest.yml`: 1000 stores, 5 of them with 200,000 orders, 100 requests at once for one minute, on one 4-CPU machine shared by the database, one API process and the load tool. Before: run 51730797188. After: run 51743017740. GitHub's machines differ: three runs of nearly the same code gave 102, 122 and 138 requests a second.

| | Before p50 / p95 ms | After p50 / p95 ms |
|---|---|---|
| Whole mix | 335 / 9583, 61.8 a second | 246 / 2247, 121.6 a second |
| Orders, first page | 666 / 9921 | 283 / 893 |
| Orders, needs action | 885 / 10011 | 324 / 862 |
| Orders, deep page | 2586 / 10072 | 755 / 2899 |
| Orders, search by name | 2434 / 6510 | 733 / 2234 |
| Customers, first page | 533 / 7661 | 475 / 1231 |
| Store order (cart and checkout) | 402 / 10038 | 685 / 3240 |
| Ad sources | 1799 / 7858 | 368 / 2297 |
| Home report | 2598 / 10193 | 10051 / 20676 |
| Store report | 10003 / 18334 | 10165 / 27207 |
| Profit report | 10008 / 24672 | 10056 / 30000 |

- Outside the reports no request was refused (503) after; before, 136 were. The 63 other errors are the tool sending a confirmation the order's state refuses (422), the same as before.
- Alone on a store of 200,000 orders: home report 569 to 490 ms, store report 1790 to 1368 ms, profit report 1906 to 1045 ms.
- Limit, by design: reports wait for a few places of their own (`db.Slots`, two a store), so a flood of them no longer slows orders, and they wait longer themselves. In the test 235 of 309 report requests were answered (131 of 136 before), 69 were told to come back (the dashboard tries again by itself) and 5 passed the tool's 30 seconds. The answer for very large stores is a daily totals table, a design of its own.

### The live version measured again (2026-12-25, run 51783713445, main e4e72ce4)

Same test after every fix of the hand walk: 157.6 requests a second, whole mix p50 190 / p95 1532 ms; orders first page p95 597, needs action 588, search by name 1970, customers 851, checkout 2149, incoming transfer 3299 (the slowest write). No request outside the reports was refused or timed out; the 95 other errors are the same refused confirmation (422). Reports: 306 of 351 answered, 43 told to come back, 2 passed 30 seconds. Alone on 200,000 orders: store report 1408 ms, profit report 897 ms. No speed work was done between the two runs, so this proves nothing got slower; the gain itself may be the machine. Restart and deploy drill: run 51783718113, passed.

## Real life tests (owner, 2026-12-26)

`real-life.yml` on a copy of the live server: people who browse, buy and run stores, faults while they do, and the accounts checked at the end (`tools/loadtest/README.md`). What it and the reading for it found:

| Severity | Finding | Fix |
| --- | --- | --- |
| High | A save whose answer was lost on the way (weak mobile network) was sent again under a new key when the merchant pressed save again: a second order. | `lib/api/client.ts` sends it again under its own key for 10 minutes, so the server repeats its first answer; `save-again.test.ts`, `hard-days.spec.ts` |
| High | WhatsApp messages, webhooks, ad events and shipment checks went store after store: one website that hangs (15 s on each of 50 calls) held every other store's messages for 12 minutes. | `db.EachStore`: 8 stores at once, 10 s a turn, the rest back in line (the abandoned carts pass too, without a turn limit); `TestEachStore`, `TestSlowStoreGivesItsPlace` |
| Medium | Ad events used Meta's v21.0, which ends 2027-01-21, and ad figures and audiences v24.0, whose ads part ended in November 2026. | `platform/metaver`: v26.0 for every call |
| Medium | The load test never sent one confirmation (422 each time, taken for normal in the two sections above): its stores had no approved message. | templates seeded; a step that nearly always fails stops the run |
| High | Orders of one store were saved one after another: each held the store's order counter (and the customer counter) until it was saved whole. | checkout takes both numbers in a moment of their own before saving (`orders/reserve.go`; a refused order gives them back), so any number of orders of one store are saved at once; orders of one phone, device or written address still follow each other, so fake orders sent together are still counted. `TestOrdersOfOneStoreAtOnce` |
| High | Visitors of one store entered one by one: every visit took a store-wide lock made for the first visit only. | the lock only while the store has no public key (`storekeys` `Connection`), and a store found is kept 10 s; `TestStoreBySlug` |
| High | Every order made the store's whole catalog be read again for its visitors: 21,000 times in 16 minutes. | the kept products follow only changes a visitor can see (`events.CatalogVersion`); a product that runs out, comes back or reaches its last pieces says so at once; checkout always reads fresh stock |
| Medium | Every product list made the store's whole catalog again for one page of it (over a third of the API's processor time), and every order read all the store's last orders for the wave check (the heaviest read of the database). | only the page asked for is made, search texts are kept with the catalog (`storefront/catalog.go`); the wave answer of a store in a rush is kept 1 to 10 s, longer the further it is from a wave (`orders/flood.go`) |
| Medium | In a rush a buyer or merchant could read «busy» (owner, 2026-12-26: never). | the store page and the dashboard keep asking for 3 minutes with their loading mark on; placing an order is also sent again after a lost answer (a cart makes one order). One store's orders use half of an API's database places at most and all stores' three quarters; the rest wait outside the database (`storefront/handler.go` `orderTurn`). `never-busy.test.ts` |
| Medium | Two orders of one store saved in the same moment could each wait for the other (the worker's lists of stores), and one merchant press failed with 500 (2 in 140,000 steps). | the lists never wait (migrations `0132` to `0135`), and an order, return or stock change the database ends for this reason runs again unseen (`db.WithTenantTxAgain`) |
| Low | While the database restarts the store page showed an error at once (500); it only tried again after 502 to 504. | tries again after 500 too (reads, cart changes and placing the order) |
| Low | A page made of broken products took over a second of the import's processor time. | a broken one counts as ten tries |

First run (51902604745, one 4-CPU machine shared with the test itself): 200, 500, 1000, 2000 and 4000 people at once. Up to 2000 the middle answer took 6 ms and 95 of 100 under 126 ms; at 4000 the machine was full (load 17): middle 1.2 s, slowest order 25 s, no error on any screen. 8778 orders: none lost, doubled or changed, stock exact to the piece. Faults with 300 people: killing one API, both workers, Redis or Meta going away or hanging showed nobody an error; the database cut off, both APIs killed together and nginx restarting showed errors only while they lasted, and no order was lost or doubled in any of them. The run was marked failed for the test's own faults (it read cash on delivery in the wrong column, and only one of the messages was approved).

Second run (51907065690): faults green, with every account check right (2843 orders, 4110 messages). Crowd: 7590 orders, every account check right, but the first limit on one store's orders (4 at a time) refused 2883 tries at 2000 and 4000 people with «busy», and the database found the two standoffs above. Both fixed; the run also now fails when a message fails.

Third run (on c96a5299, thrown away): no order could be placed, a mistake of the new line itself (`orderTurn` waited for itself). Never merged.

Fourth run (51914058754): green. Same machine, crowd: at 2000 people 95 of 100 answers under 53 ms, at 4000 under 0.93 s (1003 steps a second), 9438 orders, no error on any screen and every account check right. At 4000 the machine is full (load 29, the test's own people included) and some orders took over a minute, 133 s the longest, with the page still loading. Faults: 2959 orders, every account check right; errors were seen only while the database was cut off, both APIs were killed together or nginx restarted.

Sixth run (51917070188, the version now live): green. 9437 orders at up to 4000 people, no error on any screen, every account check right; faults the same (2596 orders).

How many at once (51919802882, main d2ef08a2, one 4-CPU machine that also runs the test's own people): each person does something every 3 seconds, much busier than a real visitor.

| People at once | Steps a second | Middle | 95 of 100 | Slowest |
| --- | --- | --- | --- | --- |
| 2000 | 633 | 2 ms | 30 ms | 1.2 s |
| 2500 | 814 | 4 ms | 154 ms | 2.6 s |
| 3000 | 969 | 7 ms | 179 ms | 3.7 s |
| 3500 | 1099 | 68 ms | 403 ms | 4.5 s |

17,512 orders in 17 minutes, no error on any screen. At 4000 the same machine is full (some orders over a minute). The live server has 6 processors and does not run the people.

Same steps after the wave answer is kept longer (51923456534, PR 270): 17,576 orders, no error on any screen; that read takes half the database time it took, the limit of the whole stays about the same (3500 people: 95 of 100 under 512 ms).

Four hours (51919799821, main d2ef08a2): 300 people at once for 240 minutes, 1,464,476 steps, 27,070 orders and 57,176 messages. No error on any screen, no live connection cut, no server error, every account check right, no message sent twice. 95 of 100 answers under 15 ms. Nothing leaks: each API's memory went from 68 to at most 86 MB, open files stay near 200 after the first hour, database connections 25 to 61, Redis 30 MB; the database itself grew 281 MB. 41 log lines said a review check failed and the order went on: they were buyers whose connection was cut, whose order is not saved and is sent again (`orders/review.go` no longer logs them as failures).

## Launch check (owner, 2026-12-30)

Every package read line by line; what was wrong and how it is fixed.

Stage 1, money and orders (`orders`, `returns`, `collections`, `pricing`, `discounts`, `damaged`, `customers`, `numbers`):

| Level | Found | Fix and test |
| --- | --- | --- |
| High | Deleting a delivered, lost or returned order put its pieces back in the stock; a lost or refused order reopened then cancelled gave back pieces that had gone | An ended order holds no pieces (`finishStep`), delete gives back only what is held. `TestEndedOrderGivesNoStockBack` |
| High | Deleting a return or refusal registered by mistake left the order, the customer's record and the carrier's account changed for ever | `CancelReturnCase` takes the whole case back in one transaction: the status from the cases that stay, the trip on the account it was charged to (migration `0136`). `TestDeleteTakesTheCaseBack`, `TestDeleteOldRefusal`, `TestDeleteCasesTogether` |
| Medium | Editing a case's shipping cost never moved the carrier's account | The difference is charged or given back. `TestCarrierAccount` |
| Medium | A database read cut half way could give an order with fewer products or money lines | The end of every read is checked (`pg_order.go`) |
| Medium | A failed request answered «حدث خطأ غير متوقع» and its cause was written nowhere | Every refused statement is logged as `query_failed` with the request's id, never the values (`db/trace.go`). `TestFailedQueriesSayWhy` |
| Low | Every 15 seconds each unused receipt of a store was tried against its orders one by one | Only receipts a waiting order names are read (`matchTransfers`) |
| Low | A customer's reply or transfer that met another change at the same moment was not tried again | `WithTenantTxAgain` |

`collections`, `pricing`, `discounts`, `damaged`, `customers` and `numbers`: nothing wrong found.

Stage 2, doors and secrets (`auth`, `managerauth`, `team`, `platformadmin`, `storekeys`, `captcha`, `uploads`, `platform`, `db`, `config`, `mcp`):

| Level | Found | Fix and test |
| --- | --- | --- |
| High | An owner's open session could set the owner's own password from the team route, without the current one | The route is for members only; the owner uses the account settings (current password or a code). `TestRemovedMemberCannotBeRevived` |
| Medium | A moment without the database signed the merchant out of the profile page, and the platform admin out of the panel | `500`, the session stays. `TestLoginBrokenLookup` |
| Medium | A password reset during such a moment said a code was on its way | `500`. `TestSignupStartRefusesBrokenLookup` |
| Medium | The time a password reset took to answer told which numbers have an account | The code is sent after the answer. `TestPasswordReset` |
| Medium | After such a moment the platform panel's live updates stopped until a reload | It connects again by itself (`use-list.ts`) |
| Low | A password over 72 characters was refused with «8 أحرف على الأقل»; the code email had other corners and weight | One message with both limits; 7px and Medium |

`managerauth`, `storekeys`, `captcha`, `uploads`, `platform`, `db`, `config`: nothing wrong found. `mcp`: one, fixed with the store's pages in stage 3.

Stage 3, the store (`storefront`, `themes`, `catalog`, `carts`, `seo`, `oldlinks`, `domains`, `msglinks`, `newsletter`, `apps/storefront`):

| Level | Found | Fix and test |
| --- | --- | --- |
| High | Saving a draft of a published page changed its address, title, description and product for customers at once, also from an AI tool allowed drafts only | They wait in the draft until it is published and go back with a rollback (`0137`). `TestLandingPages` |
| Medium | A theme showed the price of a sold out choice as the product's price when it was the cheapest | The cheapest price that can be bought, as the built-in design. `TestBindingsAndRender` |
| Medium | The starting template of a landing page showed the old price of a product on sale as its price | It shows what is paid |
| High | A product saved after its page was open for a while wrote the old quantity over the stock: pieces sold meanwhile came back | An untouched quantity is not written (`keepStock`). `TestStockLogAndLowStock` |
| Medium | Renaming a variant made it a new one, so its orders gave their pieces back to nothing | The form sends the variant's own id. Same test |
| Medium | An abandoned cart the merchant deleted came back a minute later, and its reminders with it | The store cart is marked (`0138`) until the customer comes back. `TestDeletedCartStaysDeleted` |
| Medium | Search engines and link previews were given the price of a sold out choice, and a payment on delivery promise from stores that may not offer it | Only a price that can be paid, a neutral line (`seo/page.go`, `seo.ts`). `TestPageHeads` |
| High | A governorate typed in full and left by the keyboard or a tap was thrown away, so the order asked for it again | A name typed in full is chosen on leaving the field (`SearchSelect`) |
| Medium | The WhatsApp link of the AI starting theme had no country code, so it opened no chat | `store.whatsapp_url`, ready to use. `TestStarterThemeWorks` |
| Medium | The home page called the newest products «الأكثر مبيعًا» | It says «أحدث المنتجات», what the list is |
| Medium | A card could show the old price of a sold out choice beside another choice's price | The old price of the choice it prices. `product.test.ts` |
| Medium | A category drew every product at once (thousands on a phone) | 48, then «عرض المزيد» |
| Medium | When the merchant saved anything, open tabs of a theme went back to the first, and a landing page lost its title | Both stay (`theme-actions.ts`, `App.tsx`) |
| Low | The strip of related products stopped at its end instead of going round; back and forward arrows pointed the wrong way; round buttons beside the 7px rule; fields that zoomed an iPhone; words that promised fabrics and cuts for any product | Fixed |

Stage 4, outside services (`metachannels`, `whatsapp`, `platformwa`, `ads`, `carriers`, `webhooks`, `integrations`, `events`, `notify`, `mail`):

| Level | Found | Fix and test |
| --- | --- | --- |
| High | Turning a shipping company off or on from its card wiped its balance, or what the store owes it | The stored amounts are read before they are written (`keepAccount`). `TestOpenAccountIsKept` |
| High | 200 shipments that could not be asked about (company disconnected, or it refuses the question) stood in front of every other shipment for ever, so no status moved | Each company has its own line of 200, and a failed question goes to its end (`poller.go`). `TestPollerSkipsADisconnectedCompany` |
| High | Turbo, Mylerz, Aramex: an answer that could not be read counted as a refusal, so the order could be shipped twice; with Turbo, a key never checked was saved as working | It is a lost answer: the merchant checks first. `TestUnreadableAnswerIsNotARefusal`, `TestCreateWithoutAnAnswerIsNotARefusal`, `TestAdapterAgainstLocalAramex` |
| High | Mylerz «Not Delivered» or «Delivery Exception», Turbo «Undelivered» or «لم يتم التوصيل», were read as delivered | Read as a failed attempt. Status tests of both |
| Medium | ShipBlu took the first place whose name holds the area, before the one with that very name | The exact name first. `TestAdapterAgainstLocalShipBlu` |
| Medium | A long Arabic reason from a company was cut inside a letter, the database refused it and the company sent it for ever | Cut by letters. `TestCleanEventAndFinalStatus` |
| Medium | The cash a courier took was not recorded when our own check had seen the delivery first | Recorded from the push. `TestPushAfterPollRecordsTheCash` |
| Medium | A shipping company that was down «refused» the merchant's right keys | It says the company does not answer. `TestConnectSaysWhyItFailed` |
| Medium | A WhatsApp reply Meta refuses for good was tried five times, then shown with no reason | Told at once with its reason. `TestWhatsAppReplyRefusals` |
| Medium | Two quick messages could reach the customer reversed | Sent as written (`send.go`, `whatsapp/worker.go`). `TestRepliesKeepTheirOrder` |
| Medium | The ads pages counted days in world time: orders after midnight in Cairo fell on the day before | Cairo days. `TestPeriodIsInCairoDays` |
| Medium | Webhook deliveries and ad events, with customers' details, stayed for ever | Deleted by the worker after 30 and 90 days, a waiting one never (`db.CleanStores`). `TestCleanupKeepsWaitingEvents`, `TestPutBackKeepsOrder` |
| Low | Reinstalling a company with an open account answered «حدث خطأ غير متوقع»; Arabic notes were allowed half their length; a waybill refused for a dead key did not ask to reconnect; Messenger menu taps never arrived; one refused WhatsApp dataset was asked for up to 200 times a pass | Fixed |

Stage 5, platform money (`billing`, `paydevices`, `paypage`, `reports`, `storeimport`, `importtemplates`, `settings`, `attention`, `cmd`):

| Level | Found | Fix and test |
| --- | --- | --- |
| High | A subscription paid by card whose notice was lost was never asked about again after 10 minutes: the money was taken and the store stayed stopped | Every unpaid payment of the last 3 days is asked about when the owner opens the page, the open ones first, unless the platform turned the store on by hand (`NextToAsk`). `TestWindowPerMethod`, `TestActivateGrantsAndRecords` |
| Medium | When EasyKash did not open its page, the subscription page counted down up to 3 hours to a code that does not exist, and the hour's limit counted it | It is marked as never opened, and money paid on it still counts; money for a payment that is not here is logged (`NotOpened`). `TestPaysPerHour` |
| Medium | Store deletion (every picture, one by one), certificates and subscription messages ran in the line of the order timers, and held them up while another server was slow | Order timers and carts have their own line (`cmd/worker`) |
| Medium | What customers paid on returns was listed in the money report and left out of its total and net | Counted. `TestMoney` |
| Low | Money of an order held for review or fake counted in the home page's received; the phone of a stopped member was reported silent | Left out. `TestDeviceKeyLifecycle` |

`paypage`, `storeimport`, `importtemplates`, `settings`, `attention`: nothing wrong found.

Stage 6, dashboard (`apps/admin-dashboard/src`, every file):

| Level | Found | Fix and test |
| --- | --- | --- |
| High | An order handed over without a tracking number could never get one, so its company was never asked about it | «رقم التتبع» on the order after shipping (`set_tracking`); a number the company itself gave cannot be replaced. `carrier_pg_test.go` |
| High | A setting the merchant cleared came back with its default | Defaults fill only what the server never sent. `settings-hours.test.ts` |
| Medium | A failed read left the previous tab's or page's rows on screen as if they were this one's | Fixed in the shared memory (`last-seen.ts`, `use-list.ts`). `last-seen.test.ts` |
| Medium | Failed reads shown as «nothing yet»: webhooks, approvals log, subscription payments, design requests, carts report, home page | Each says it failed |
| Medium | A settings page left open kept the old values after they changed elsewhere, and its next save wrote them back | What was not edited follows, field by field (`followSaved`). `follow-saved.test.ts` |
| Medium | An older notifications answer that came late replaced the newer counts, so an opened order's notification stayed unread; the team report could name a period its rows were not of | Only the newest counts; the period goes back with its rows |
| Medium | Saving a product while a picture was uploading lost the picture | The save waits for it (`imagesUploading`) |
| Medium | «Select all» in the shipping prices dropped governorates chosen before a search | Only the rows shown change |
| Medium | A remittance with piasters: the missing amount was rounded to pounds, and 0.1 + 0.2 was refused against 0.3 | Counted in piasters. `collections.test.ts` |
| Medium | `example.com.eg` was not offered its `www` | `isBareDomain`, as the server reads it. `bare-domain.test.ts` |
| Medium | A retry after a failed publish made a second landing page | The saved page is kept for the retry |
| Low | Buttons a member may not use (block, delete, new order); a choice changed while it was being saved was lost (domain, Meta account, catalog); a product without variants made a second line on an edited order; Google preview unreadable on the light look; the platform panel on a phone | Fixed |

Stage 7, intro site, CoCo Pay, server and CI files (every file read):

| Found | Fix |
|---|---|
| CoCo Pay closed when the internet came back: Android's network callback ran on its own thread and woke the Flutter reader from it | the callback runs on the main thread (`CocoService.kt`) |
| CoCo Pay could be installed on Android 5 to 7, where its service cannot start | `minSdk` 26 (Android 8) |
| A shared link or an ad of the site showed no picture | `public/share.png` (1200x630) with `og:image` and a large Twitter card |
| A hung font download kept the splash over the page for good | the splash waits 3 seconds at most (`main.tsx`) |
| `/ai`, `/data-deletion` and unknown pages lit «الرئيسية» in the menu | `useActiveTab` follows sections on `/` only |
| Policies said what the platform does not do: backups in Google Drive, InstaPay for subscriptions, cancelling from the dashboard, automatic renewal, an activation email and a refund email | the texts say what the code does; Messenger, Instagram, comments, Meta audiences, EasyKash and hourly backups are named; the unused Google section is gone |
| The live check did not open `/terms`, `/refund`, `/data-deletion`, `robots.txt`, `sitemap.xml` | added to `tools/live-smoke.sh`, with the share picture |

Stage 9, documents and the database's own rules:

| Found | Fix and test |
|---|---|
| 50 checks of the database covered only rows written after they were added, not the older ones | Tried on every live row (none bad), then turned on for all, read past forced row security (`0139`). `TestMigrationsUpDownUp` fails on one left, `TestValidateReadsHiddenRows` runs it as the plain owner |
| Documents 01 to 18 read against the code, every column and function against a real database | Old names, dates and «not built» lines that are built now, corrected |

Known, left: an address the intro site does not have gets nginx's plain 404. The old `coco-gdrive` rclone remote and 8 old
encrypted copies (to 2026-12-02) in the owner's Google Drive are unused; deleting them waits for the owner.

## More from the same server (2027-01-02, plan stage 9b)

Store visitors and orders of `loadtest.yml` (100 requests at once; the database, the API and the load tool share one 4-CPU GitHub machine). GitHub gives slow and fast machines, so one run proves nothing: four runs of each version were started together.

| | Before (5a48fc23) | After (e29c735a) |
|---|---|---|
| Requests a second, each run | 634, 643, 672, 1169 | 613, 684, 940, 1181 |
| p95 ms, each run | 314, 533, 636, 655 | 295, 338, 459, 487 |
| Store orders (cart and checkout) a second, each run | 32, 32, 33, 59 | 30, 33, 45, 58 |

- What it means: the number of requests is the same within the noise (a first pair of runs, 790 and 901, was the machine, not the change). The slowest answers of the store were shorter in most runs.
- The limit in numbers: 610 to 1,180 store requests and 30 to 58 finished orders a second on that shared machine. The live server itself: next section.
- What changed: the store goes to the database with `BEGIN` (one trip less for each transaction, `db.WithTenantTx`); the sign-in is read once, not three times (`auth.SignInOf`); the API cleans its memory a quarter as often, up to 1 GB; no query compiling (`jit`).
- Tried and dropped: building the API from a profile (run 53248204391, no gain).
- Already in place, so nothing to add: the built files stay at Cloudflare and in the browser for a year, HTTP/3, store answers kept in memory and answered by ETag, connection pool by processor count.
- Where the time goes: the database, not the API (the API used under a third of one processor with the dashboard's mix). The heaviest reads are the order list, its search and the reports of stores with 200,000 orders; 33 of 107 report requests were told to come back. The answer for the reports stays a daily totals table.

## On the real server (owner, 2027-01-02)

Release e29c735a on a separate copy on the live server (6 CPUs, 11.9 GB), `tools/loadtest/on-server.sh`: two APIs, two workers, its own database (1000 stores, 5 of them with 200,000 orders, 1,298,500 orders), Redis and nginx; the load tool shares the machine. The live API answered within 28 ms all the time.

| Raw requests at once | A second | p50 / p95 ms | Note |
|---|---|---|---|
| Store, 100 | 1228 | 38 / 366 | no server error; 59 orders a second |
| Store, 300 | 1297 | 62 / 897 | no server error; 67 orders a second, checkout p50 2.6 s |
| Store, 800 | 1227 | 94 / 2784 | checkout p50 10.7 s, 272 of 1195 told to come back |
| Dashboard and store, 100 | 204 | 89 / 2606 | 10 of 126 overview reports told to come back |
| Dashboard and store, 300 | 240 | 806 / 4608 | 25 reports told to come back |

- One merchant alone, store of 200,000 orders: every page under 0.31 s, reports 0.56 to 1.75 s.
- People (`life`): 200, 1000, 3000, then 200 again. At 3000: 901 steps a second, p50 59 ms, p95 537 ms, about 20 orders a second; no error on anyone's screen, all 15 accounts right (3456 orders). Placing an order reached 8.2 s at p95 and 23.7 s at most.
- Faults with 300 people: an API, both APIs, both workers, every database connection, the database away 30 s, Redis killed and standing still, Meta silent. Back by itself in 0.8 s at most, no error outside a fault, all 15 accounts right (1319 orders). PostgreSQL itself is the live one, so its own crash was tried on GitHub only.
- Break-in tries (`tools/attack/tries.sh`): all refused. The ZAP scan runs on GitHub only.
- CoCo Pay (one process): 6000 whole payments, 98 a second, 785 requests a second, p95 at most 0.32 s, none paid twice or by the wrong transfer. The limit is the lock of one store: the test puts half the payments in one store, and a store confirms one payment at a time on purpose.
- The limit is the processors of the database (4.4 of 6 with the dashboard's mix), not the API (0.5).
- Found and fixed: a refused database connection answered 500 with no reason in the log (`db/trace.go`); the daily tiers pass stopped at a deadlock with an order of the same store (`customers/tiers.go`).

### Faster on the same server (2027-01-02, same copy, programs of PR 290)

One merchant alone, store of 200,000 orders (69,413 of them in the month read):

| Page | Before ms | After ms | What was changed |
|---|---|---|---|
| Overview report | 1892 | 473 | own plan (`db.WithTenantReport`), `idx_orders_period`, `idx_ledger_period` |
| Orders: delivered tab, far page | 264 | 85 | `idx_orders_tab_page`, the page's ids first and then its rows |
| Orders: search by name | 291 | 144 | found and counted in one pass |
| Ads: sources | 176 | 120 | own plan |
| Insights report | 1433 | 1380 | its queries one by one fell (best buyers 287 to 160 ms); the page is six reports in one |
| Profit report | 1127 | 1117 | not faster: it reads every line of the month's orders |

- The cause of the slow reports: PostgreSQL kept one shared plan of a repeated query, guessed for a small store. The "days" query took 3.3 s with it and 0.11 s with its own plan. Own plan for every query was tried and dropped: the store then answered 869 a second in place of 1106.
- Crowd: store 100 at once 1123 a second, p50 40 ms, p95 398 ms. Dashboard and store 100: 201 a second, p50 66 ms; 5 of 295 heavy reports told to come back.
- 3000 people for 80 s: 1214 orders, no error, accounts right, placing an order p50 154 ms, p95 981 ms, at most 1.5 s (8.2 s and 23.7 s before).
- Tried with no gain, so not added: JIT off, more `work_mem`, a trigram index for the search (the row rules of a store keep PostgreSQL from using it).
- Left then: the reports of a store with about 70,000 orders a month, 1 to 1.4 s (next section).

### Reports and orders again (2027-01-02, same copy, programs of PR 294)

| What, store of 200,000 orders | Before ms | After ms | What was changed |
|---|---|---|---|
| Profit report | 1117 | 552 to 618 | one pass over the month's orders in place of four, `0144_report_speed` |
| Insights report | 1380 | 700 to 889 | new and returning buyers from `store_buyers`, kept by triggers |
| Saving the order or confirmation settings | 1884 | 109 | customers are rated again only when a rating setting changed |
| The wave check of each order in a rush | 214 (900 under load) | 3 | each cart reads its own order (`orders/flood.go`) |

- Same figures before and after: profit totals, 34 breakdown rows, 6,308 products, and buyers and new buyers in 24 periods of the 8 biggest stores.
- Store 100 at once, confirmations sent: 675 to 818 requests a second before the wave check's fix, 997 and 1010 after; placing an order p50 651 to 666 ms, p95 1.04 to 1.07 s. `0144` itself costs orders nothing (measured twice with and twice without).
- 3000 people for 80 s: 1205 orders, no error, all 15 accounts right.
- So no daily totals table is needed now.
