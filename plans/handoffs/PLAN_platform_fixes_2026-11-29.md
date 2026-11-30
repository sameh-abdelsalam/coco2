# Plan: platform fixes from the owner's two live reviews (2026-11-29)

> **Status:** Paused (2026-11-30). The reported fixes are done and live; shipping companies built: Bosta (shown for the owner's trial), ShipBlu, Mylerz, Aramex, Turbo. Left: J&T, iMile, SMSA, QP and ABS, waiting for their official API documents (spec `REF_shipping_integrations_2026-11-29.md`). Continue only when the owner asks.
> Source: the owner's "koko-platform-fixes-prompt" PDF (live test 2026-11-29, two reviews, items F-1..F-25, G-1..G-14).
> Owner's scope (2026-11-29): fix the reported bugs only. Postponed: everything about the store theme
> (F-13, P1-4, template parts of G-3/G-12), all of section P0/P1 features (pricing, trial, PDPL, legal
> pages, onboarding, trust page, monthly report), no demo store, prices postponed. Courier integrations
> are part of this plan (owner, 2026-11-29), after the fixes: steps 16 onward, full spec in
> `plans/handoffs/REF_shipping_integrations_2026-11-29.md`.
> Rules: CLAUDE.md, one PR per step, tests through `bash tools/test-quiet.sh`, no screenshots.

## Steps (in order; verify each item still fails before fixing it)

1. Home "latest orders" table shows the live delivery status (F-5).
2. `?search=` in the URL filters orders and products and fills the search box (F-8).
3. Forms open empty: manual order, product, category, customer edit (F-9).
4. No fake figures or "connected" claims left; tracking card and install progress (F-1, F-3).
5. WhatsApp log writes "sent" only on a real send; template preview spacing (F-4).
6. Partial payment in the manual order (F-2); Vodafone Cash wallet number field shown at checkout (F-11).
7. Shipping deduction: delivery dialog, ledger and movements log agree (F-10); edit order keeps the original shipping (G-11).
8. Forgot-password link on login (F-18).
9. Field errors clear when the field is corrected (G-4); lists refresh after actions (F-17, G-7).
10. Truncated texts and missing spaces (G-9, G-13 wording).
11. Delete team member, delete webhook address (G-6, G-14).
12. Reports: label or unify the contradicting figures (G-5, F-22).
13. Exchange: pick a different variant for the replacement (G-10).
14. Server-side ad events not sending (G-2); storefront product images (G-1).
15. Domain section: DNS steps and the real status (F-19, G-14).

### Courier integrations (spec: `REF_shipping_integrations_2026-11-29.md`)

Each courier is one PR and passes its acceptance rows before the next starts. A courier's card shows
in the dashboard only once its API really works (CLAUDE.md, shipping methods). Live tests need a
courier test account from the owner; without one, the step is built from the docs and says so.

16. Carrier architecture: `Carrier` adapter interface, 12 canonical statuses, encrypted per-merchant
    credentials, carrier pricing table, webhook receiver + polling fallback, labels through
    `src/lib/print/`, COD receivables with CSV import, two stub adapters with tests (REF section 1).
17. Bosta (REF 2.1).
18. ShipBlu (REF 2.2).
19. Mylerz (REF 2.3).
20. J&T Express Egypt, with the area mapping table (REF 2.4).
21. Aramex (REF 2.5).
22. Turbo, iMile, SMSA, QP Express (REF 3.1 to 3.4), each only after its docs are confirmed.
23. ABS and the international add-on (FedEx, DHL, UPS, prepaid only) last; never Fetchr or Sprint.

## Progress log

- 2026-11-29: plan written from the owner's PDF; next: step 1.
- 2026-11-29: step 1 started, not committed: `toLiveOrder` (orders-list-config.ts) now carries
  `statusLabel`/`statusColor`/`paymentLabel`, `LiveOrder` type extended, `LiveOrdersFeed.tsx` shows
  them. Typecheck passes. Step 1 done (PR #51, merged). Next: step 2.
- 2026-11-29: steps 2-5 in one PR. 2: `urlSearch` reads `?q=` and `?search=`. 3: the forms never
  prefilled data; their examples were placeholders read as values, now prefixed «مثال:». 4: no fake
  figure left in the code (removed in #44); the install card's invented progress percentages replaced
  by the real install call with `DotsSpinner`. 5: queueing the confirmation now logs «في طريقها
  للإرسال»; «أُرسلت» is logged only when Koko Done reports the send (`orders.MarkSent`, worker "sent").
  The template preview was not broken (its line breaks were lost by the tester's text reader). Merged #52.
- 2026-11-29: steps 6-8 in one PR. 6: wallet and InstaPay settings always show the account-number
  rows (they were hidden when an installed app had no `accounts` yet); the manual order already has
  partial payment under a transfer method, and now says so under cash on delivery. 7: not reproduced
  in code: the server writes the deduction and its movement row in one transaction
  (`integrations.Charge`); the 65 vs 50 gap is shipping cost plus pickup fee against the cost alone.
  Left open for a live check. 8: forgot password: `POST /auth/password/start|reset` (`auth/reset.go`,
  `TestPasswordReset`), `ResetPasswordForm` from the sign-in page. Next: step 9.
- 2026-11-29: steps 6-8 merged as #54 (#53 closed: it was cut from an old branch).
- 2026-11-29: steps 9-12 in one PR. 9: the shared `Field` hides its error as soon as the field is
  edited and shows it again on the next failed save (`scrollToFirstError` fires `koko-form-errors`).
  Lists needing a reload (F-17, G-7) not reproduced in code: pages read the stores; left for a live check.
  10: no text in the reported places is cut by CSS; the "missing spaces" are block elements read
  without a separator by the tester's text reader. Left as is. 11: delete team member:
  `DELETE /admin/team/members/{id}` (owner only) sets `removed_at` (migration 0038), signs the member
  out for good, frees the email, keeps the row for the logs; the webhooks card already had delete.
  12: report money labels say what they hold: «صافي المبالغ المستلمة» (after refunds), «لدى شركات
  الشحن ولم يُورَّد» (before fees). Next: step 13.
- 2026-11-29: steps 9-12 merged as #55.
- 2026-11-29: steps 13-15 in one PR. 13: the exchange replacement picker already existed; with
  nothing typed it now lists the same product's other variants first and its label says it can be
  changed; a replacement paid by the returned pieces reads «مغطى برصيد الاستبدال» instead of a
  partial transfer (`OrderMoneyPanel`). 14: server events need the platform's access token; a pixel
  saved without one now reads «مربوط من المتصفح فقط، بلا إرسال من الخادم»; the weekly report card no
  longer promises an automatic report. Store images (G-1): products without a photo, a store theme
  matter, left with the theme work. 15: the domain field explains DNS, the certificate and the 301
  before saving (the DNS record and 301 note already showed after saving). Next: step 16.
- 2026-11-29: steps 13-15 merged as #56. The review fixes (steps 1-15) are done.
- 2026-11-29: step 16a (carrier core) in one PR: `internal/carriers` (Carrier interface, 12 canonical
  statuses, `StatusMap`, `NextPoll`, `Retryable`, money to piasters at the boundary, `Registry`),
  sealed credentials (`Sealer` AES-256-GCM bound to store+company+environment, `Store`), COD
  statement CSV parsing and matching (`MatchStatement`, 2% discrepancy), migration 0039
  (`merchant_carrier_credentials`, `carrier_shipments`, `cod_receivables`, RLS forced), tests with a
  webhook stub and a polling stub. Next: 16b: HTTP routes (connect with health check, list,
  disconnect, create shipment from an order, label, cancel per capability, CSV import),
  `POST /webhooks/{carrier}` with raw body kept, poller in koko-worker, dashboard connect page.
- 2026-11-29: 16a merged as #57. 16b in one PR: `carriers.Handler` (owner only):
  `GET /admin/carriers` (registered companies, their capabilities and connection state, never a
  credential), `POST|DELETE /admin/carriers/{id}/connect` (health check first, then sealed save),
  `POST /admin/carriers/{id}/statement` (CSV statement settles matching COD rows); the shipping page
  shows `CarrierConnectionsCard` only when a company is registered (none yet). Left for each company:
  shipment create from an order, webhook receiver, poller. Next: step 17 Bosta.
- 2026-11-29: 16b merged as #58. Step 17 (Bosta) part 1 in one PR: `carriers/bosta` adapter from
  Bosta's official OpenAPI only (check `/users/fullData`, create `/deliveries?apiVersion=1` with
  `uniqueBusinessReference` = order number, view, terminate, mass AWB PDF, webhook parsing; the 9
  documented state codes, final states read by name). Registered in the API: the owner asked
  (2026-11-29) to show it to merchants on production for a live trial. Open [VERIFY]: staging host,
  webhook signing, state codes after 47, the AWB answer shape, city/district ids. Next: create a
  Bosta shipment from an order (route + order page button), city/district mapping, webhook receiver.
- 2026-11-29: Bosta part 1 merged as #59 (shown to merchants). Part 2 in one PR: Bosta `Resolve` finds
  city/zone/district from Bosta's own lists (`/cities`, `/cities/{id}/districts`, Arabic names
  normalized; an unknown area is refused, never guessed); `POST /admin/carriers/{id}/shipments`
  (orders.fulfil; confirmed or processing orders; never twice for one order; records the shipment
  and its COD receivable), `GET .../shipments/{tracking}/label` (company PDF), `POST .../cancel`
  (only where the company allows). The ship dialog shows «إنشاء شحنة في <الشركة>», fills the
  tracking number and prints the company's waybill (`printPdf` in lib/print). Next: webhook
  receiver + poller (status sync), then ShipBlu.
- 2026-11-29: Bosta part 2 merged as #60. Status sync in one PR: each store gets its own push
  address `POST /api/v1/carrier-hooks/{carrier}/{tenant}` and secret (HMAC of the app secret, never
  stored), sent to Bosta in the create body (`webhookUrl`, `webhookCustomHeaders.Authorization`);
  the receiver checks the secret in constant time, reads the raw body, skips duplicates, keeps the
  history and attempts, records cash collected on delivery (remitted only by a statement).
  `carriers.Poller` in koko-worker asks about open shipments (30 min, 15 for failed attempts,
  returns and holds; never finished ones). Tests: TestHookSecretsAndRefusals. Next: shipment status
  on the order page, then ShipBlu (REF 2.2).
- 2026-11-29: status sync merged as #61. Order page shipments panel in one PR:
  `GET /admin/carrier-shipments?orderId=` (orders.view), `OrderShipmentsPanel` (status in Arabic,
  attempts, company reason, waybill print, cancel where allowed), shared `printCarrierLabel`
  (lib/api/carriers-api.ts); docs/07 and CLAUDE.md updated. Next: ShipBlu (REF 2.2), then Mylerz,
  J&T, Aramex; live Bosta trial with the owner's account.
- 2026-11-29: order shipments panel merged as #62. Step 18 ShipBlu in one PR: `carriers/shipblu`
  from ShipBlu's docs and Postman collection only (key check `/merchants/`, governorates/cities/
  zones resolving, create `/delivery-orders/` with `cash_amount` and `merchant_order_reference`,
  read through `?tracking_number=`, PDF waybills one per page, 17 statuses, no API cancel, COD cap
  10,000). `carriers/all.Registry()` is the one list for the API and the worker. Shown to merchants
  for the owner's trial. Next: Mylerz (REF 2.3, docs behind account manager), J&T, Aramex.
- 2026-11-29: ShipBlu merged as #63 (deploys after #57 to #62 checked: all success; the new tables
  and `users.removed_at` exist in production; `/api/v1/admin/carriers` and the hook route answer).
  Step 19 Mylerz in one PR: `carriers/mylerz` from integration.mylerz.net/Help (AddOrders with
  `Packages[].BarCode`, GetPackageStatus, CancelPackage with `IsChanged`, GetAWB base64 PDF); the
  host, username, password and warehouse are connect fields from the account manager; polling only.
  Open [VERIFY]: the token path/form, status names, city/zone codes. Next: Aramex (REF 2.5), J&T.
- 2026-11-29: Mylerz merged as #64. Last PR of this session: «استيراد كشف التحصيل» on each
  connected company (`importCarrierStatement`, settles COD from the company's CSV statement).
  STOPPED HERE, blocked on documents, not on code. Each company below needs its official API
  documents from the company (the spec forbids inventing endpoints):
  - Aramex (step 21): the developer page answers 403 and the service help 400 from outside; ask
    Aramex for the Shipping/Tracking/Location API manuals and test account (SOAP or JSON).
  - J&T Egypt (step 20): no public Egypt docs; the VIP portal and open-platform keys come from the
    branch (hotline 15885), plus the area-code mapping.
  - Turbo, QP Express, ABS (steps 22-23): no public docs; ask each company.
  - iMile, SMSA (step 22): ask which API serves Egypt domestic COD and for sandbox keys.
  Owner trials needed for what is built: connect Bosta, ShipBlu and Mylerz with real accounts,
  create a shipment from a confirmed order, print the company waybill, watch the status update,
  import a statement. Mylerz [VERIFY] the token path with its account manager.
  Next session: when a company's documents arrive, build its adapter like `carriers/bosta`
  (adapter + tests against a local server + `carriers/all`), one PR each.
- 2026-11-29: owner asked to look for documents elsewhere. Built from public open-source clients
  (sources named in each package comment), shown for trials:
  - Aramex (`carriers/aramex`): JSON ShippingAPI.V2 (CreateShipments with CODS and
    CashOnDeliveryAmount, TrackShipments, PrintLabel report 9201 downloaded at once; test host
    ws.dev.aramex.net); no API cancel. [VERIFY] update codes, CODS, DOM/OND.
  - Turbo (`carriers/turbo`): backoffice.turbo-eg.com/external-api (key in the body, add-order,
    get-status then search-order, delete-order); no waybill file (its tracking page instead).
    [VERIFY] status answer fields and words.
  Not built, sources too weak: J&T Egypt (the only client hard-codes the time, turns TLS checks
  off and never shows how the digest is made; the signing write-up found is unreachable), QP,
  ABS, iMile, SMSA (nothing public). These still need the company's own documents.
- 2026-11-29: the owner asked for the theme work. Store (apps/storefront) in one PR: no demo
  store left (F-13): the hero shows the store's name, announcement and description with its own
  product photos (no photos: no gallery); the banners say only true things from the store's data
  (`koko/store-lines.ts`: name, categories, installed payments, free-shipping threshold only when
  set, governorates served); «من نحن» is the store's own description (hidden without one); the
  payments ribbon lists only installed methods (F-24); English labels in Arabic; the newsletter
  no longer promises a 15% code; the 104 demo pictures and the demo logo are deleted. Fixes: the
  hero button opens the products, footer links scroll or open the home section (G-3), each best
  seller shows once (G-12), empty categories are hidden everywhere (G-12), a product without a
  photo or with a broken one shows a quiet box icon (G-1). Not done: search in the mobile menu,
  koko's own themes and a theme picker (P1-4).
- 2026-11-29: theme PR merged as #68. Store search in one PR (G-12): `StoreSearch` in the phone
  menu and the desktop bar opens `/category/all?q=`; `ALL_PRODUCTS` in categoryService is the
  every-product page, reusing the category page's filters and sorting.
