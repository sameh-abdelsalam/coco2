# Payment methods: every rule in Payment management, transfer step, deposit by hand, tracking

Owner, 2026-12-02 (agreed in chat, part by part). Work on main in `D:/koko`, one pull request at the
end with the deploy fix already on disk (`deploy/deploy-api.sh`, `.github/workflows/deploy.yml`).
A merge into main deploys by itself (GitHub Actions); never deploy by hand as well.

## What the owner agreed

1. Payment management holds every payment rule; Settings keeps none.
   - Cash on delivery: visible, its fee (the only cash on delivery fee: the shipping policy `codFee`
     is removed and moved here), maximum order value.
   - Vodafone Cash and InstaPay, each on its own: numbers, transfer time, automatic reminder (on or
     off, after how many minutes), what the customer pays ahead: `full` | `deposit` | `choice`,
     the deposit rule (shipping price | fixed amount | percent), for `choice` the option picked
     first and a minimum order for the deposit to show, discount for paying in full, extra fee
     (hint: better left at zero), maximum order value, visible.
   - Under every field a short line and an example (texts agreed in chat; neutral formal Arabic).
   - A card on each method's page explains, from its saved settings, what the store's customer
     sees now (for example "your customers transfer the shipping price, 60 ج.م on a typical
     order, and pay the rest on delivery").
   - Old settings move by themselves (migration): order_flow transfer time and deposit,
     confirmation reminder, the shipping policy cash on delivery fee.
2. Store, after an order paid by transfer: no "done"; "باقي خطوة واحدة لتأكيد طلبك" with the amount,
   the number to transfer to (copy button), the deadline, the number the customer transferred from,
   the transaction number, "تأكيد التحويل"; then a waiting screen "جاري مراجعة التحويل، تأكد أنك
   حوّلت المبلغ"; then "تم تأكيد الدفع" or "لم يصل التحويل". The payment link page is the same.
3. The sender number is kept on the order and used in matching (reference + amount, else sender +
   amount, else the order's own phone + amount).
4. Dashboard: "تسجيل عربون" on a cash on delivery order before shipping: amount (or the whole
   total), wallet, arrived (transaction number and sender) or not yet (waits, payment link sent).
5. Store tracking by order number OR phone: by phone a list of that phone's orders; no name or
   address; the phone shown masked only when searching by order number; a generous limit against
   bots only (60 a minute per visitor).

## Steps (Progress log below, one line per finished step)

1. Server: `orders.PrepaySettings` on payment apps (`settings.prepay`), read per channel for the
   transfer time and reminders; pricing takes the deposit rule and mode from the app, the store
   enforces the mode, the dashboard may choose; cash on delivery fee from the cod app only;
   migration 0050 moves the old settings; validation.
2. Server: sender number on the transfer (store, pay page, matching); step `request_prepay`.
3. Server: tracking by number or phone.
4. Dashboard: payment app page fields with hints, the explaining card, Settings cards removed,
   shipping policy fee removed, "تسجيل عربون" window, sender number on the order page.
5. Store: transfer step and waiting screen, pay page, tracking form.
6. Tests (full suite), build, docs (07, 04, 11, 16 if a rule), pull request.

## Progress log
- 2026-12-02 step 1 done (uncommitted, tests pass for pricing, storefront, integrations, orders, paypage): `orders/prepay.go` (PrepaySettings, PrepayOf, Deposit, StorePlan, Validate, LoadPrepay, startTransfer); TransferCheck keeps StartedAt, TimeoutMinutes, RemindAfter, SenderPhone; CreateRequest.Transfer is `*orders.TransferInput` (with SenderPhone); timeout and reminders per order from its method (flowSettings lost the transfer fields); pricing.Input has COD (its ExtraFee is the cash on delivery fee, its MaxOrderValue checked) and StoreRules (store enforces the mode), DepositRule and DepositFromFlow deleted; ShippingPolicies.CodFee deleted; storefront config: PaymentMethod.Prepay, ShippingInfo.CodFee from the cod app, Config.Deposit removed (the store app must read payments[].prepay); integrations validate Prepay; migration 0050 moves old settings. Part of step 2 done too: sender number accepted by SubmitTransferReference (orders, store, pay page, dashboard route) and used in matching.
- Next: step 2 rest, the `request_prepay` order step (rules.go ActionRules, engine_money.go, ActionDone label, StepPermission in auth/permissions.go).
- 2026-12-02 step 2 done: `request_prepay` (orders/engine_money.go stepRequestPrepay, ActionRules entry after switch_cod, ActionDone "سُجّل العربون", permission money.transfers, ActionInput.Arrived and SenderPhone); test prepay_pg_test.go; parity fixture testdata/orders.json gained the step on 11 cash on delivery orders (script kept nowhere: rerun by hand if needed). Orders tests pass.
- Next: step 3, store tracking by number or phone (storefront/tracking.go, handler trackOrder).
- 2026-12-02 step 3 done: storefront/tracking.go (TrackedOrder.Phone masked unless the phone was given, TransferState paid|awaiting|checking|failed, TransferBy; orderByNumber with an optional phone; TrackPhone lists 20 newest), route GET /storefront/orders?phone=, limit 60 a minute, openapi.yaml updated; transfer-reference takes senderPhone and no longer needs the phone. Tests pass.
- 2026-12-02 step 4 (dashboard) DONE, uncommitted, `tsc -p tsconfig.app.json` clean and `vite build` clean:
  - Types: `lib/integrations-store.ts` PrepaySettings + defaultPrepay + IntegrationSettings.prepay, ShippingPolicies.codFee removed; `types/index.ts` TransferCheck gained senderPhone, startedAt, timeoutMinutes, remindAfter.
  - Payment method page split: `lib/payment-prepay.ts` (prepayFromSettings, validatePrepay mirrors the server, prepaySummary), `components/payments/PrepaySettingsFields.tsx` (mode, deposit rule/value/percent, default choice, min order, timeout, reminder), `components/payments/PrepaySummaryCard.tsx` (the explaining card). `PaymentAppSettingsPage.tsx` rewritten: transfer methods (vodafone_cash, instapay) get accounts + prepay fields + discount + extra fee (hint better 0) + max order; cash on delivery gets its fee (hint 510 vs 500) + max order; summary card at the top.
  - Settings cleaned: OrderFlowSettings cards 1 and 2 removed and renumbered (returns=1, tiers=2, stock=3); ConfirmationRulesCards transfer-reminder card removed (and its now-unused props/imports, caller ConfirmationSettings + SettingsPage updated); SettingsPage validations for transfer/deposit/reminder removed; settings-store.ts dropped transferTimeoutMinutes/depositEnabled/depositRule/depositValue/DepositRule and confirmation transferReminderAuto/Minutes from types+defaults; ShippingPolicies.tsx cod fee switch removed.
  - Create order: `use-order-payment.ts` askedPlan always allows deposit for a transfer method (no flow gate), exposes transferTimeoutMinutes from the chosen method's prepay, dropped flow/settingsStore; `OrderPaymentSteps.tsx` deposit option always shown, waiting-time note reads the method's timeout; `payment-options.ts` shippingQuote codFee now from the cod app's extraFee.
  - Order page new step: `lib/order-flow/rules.ts` + `steps.ts` request_prepay (label "تسجيل عربون", done "سُجّل العربون"), `actions/money-forms.tsx` RequestPrepayForm (amount, wallet chips from activeWallets, arrived yes/no, reference, sender number), wired in OrderActionDialog; `OrderMoneyPanel.tsx` shows transfer.senderPhone and reworded the failed-transfer note.
- 2026-12-02 step 5 (store + pay page) DONE and VERIFIED (apps/storefront deps installed, `tsc --noEmit` clean and `vite build` clean):
  - `koko/types.ts`: ApiPrepay + ApiPaymentMethod.prepay, ApiStoreConfig.deposit removed, TrackedOrder gained phone, transferState, transferBy.
  - `cart/use-checkout.ts`: depositEnabled now from the chosen method's prepay (mode choice and total >= depositMinOrder), planForMethod helper; `cart/PaymentStep.tsx` unchanged (reads checkout.depositEnabled).
  - `order/TransferBox.tsx`: sender number field, copy buttons on the accounts, "تأكيد التحويل", failed variant.
  - `order/OrderPage.tsx`: transfer orders show "باقي خطوة واحدة لتأكيد طلبك" (no done check), state-driven: awaiting/failed -> TransferBox, checking -> "جاري مراجعة التحويل", paid -> "تم تأكيد الدفع"; tracking by order number OR phone (trackByPhone lists orders to pick).
  - `services/orderService.ts`: sendTransferReference takes senderPhone, new trackByPhone.
  - pay page `services/api/internal/paypage/page.html`: sender number field added, posted with the reference (server /reference already takes senderPhone). API `go build ./...` clean.
- Next: step 6 (remaining). Dashboard, storefront and API all verified (tsc + vite build; go build). LEFT: run the FULL Go suite (needs the test DB: `bash tools/testdb.sh start`), docs (07, 04 payment+storefront routes, 11 payment part, 16 if a rule), then ONE pull request with everything incl. the deploy fix. A merge into main deploys by itself; never deploy by hand. PR only when the owner asks.

## Where things stand (2026-12-02, written for the next session)

- Branch: none yet, everything is uncommitted on `main` in `D:/koko` (see `git status`). Server
  steps 1 to 3 are done and their package tests pass (orders, pricing, storefront, integrations,
  paypage, auth) against the local test DB (`bash tools/testdb.sh start`; it may still be running).
- Also uncommitted and part of the same pull request: the deploy fix (`deploy/deploy-api.sh`,
  `.github/workflows/deploy.yml`, docs/10 "Deploys never collide"), docs/07 item 1, docs/10 release
  row 713eab8.
- NOT done yet (steps 4 to 6):
  - Dashboard (`apps/admin-dashboard/src`):
    - `lib/integrations-store.ts` IntegrationSettings: add `prepay?: { mode: 'full'|'deposit'|'choice';
      depositRule: 'shipping'|'fixed'|'percent'; depositValue?: number; depositPercent?: number;
      defaultChoice?: 'full'|'deposit'; depositMinOrder?: number; timeoutMinutes: number;
      reminderAuto: boolean; reminderMinutes: number }` (amounts in EGP, the API sends EGP).
    - `types/index.ts` TransferCheck: add `senderPhone?`, `startedAt?`, `timeoutMinutes?`, `remindAfter?`.
    - `components/payments/PaymentAppSettingsPage.tsx`: split into small files; wallets
      (vodafone_cash, instapay) get every field above plus discount, extra fee (hint: better 0),
      maximum order value, each with the agreed hint and example (texts in this plan's chat, kept
      short in neutral formal Arabic); cash on delivery gets its fee (hint compares 510 vs 500 for a
      500 order with fee 10) and maximum order value; a card at the top that explains, from the
      saved settings, what the store's customer sees (for example: "يحوّل عملاؤك مصاريف الشحن عربونًا
      ويدفعون الباقي عند الاستلام" with a worked example) and states that these rules apply in the
      store, and that orders made in the dashboard can choose freely.
    - Settings page: remove the transfer and deposit cards from `components/settings/OrderFlowSettings.tsx`
      (cards 1 and 2) and the transfer reminder fields from the confirmation settings
      (`transferReminderAuto`, `transferReminderMinutes`; also the check in SettingsPage.tsx line ~75);
      remove those fields from `lib/settings-store.ts` types and defaults.
    - `components/shipping/ShippingPolicies.tsx`: remove the cash on delivery fee switch (the field is gone on the server).
    - Create order page (`components/orders/use-order-payment.ts`, `OrderPaymentSteps.tsx`): stop reading
      `flow.depositEnabled` and `flow.transferTimeoutMinutes`; the merchant may always pick full or
      deposit; the waiting time text comes from the chosen method's prepay.
    - Order page: a window for the new step `request_prepay` (amount, wallet picked from installed
      transfer methods, arrived yes or no; when yes: transaction number and sender number) opened from
      the money actions bar (`components/orders/actions/`); show `transfer.senderPhone` in
      `OrderMoneyPanel.tsx`. Check `lib/order-flow/rules.ts` mirrors the server's ActionRules if it
      is still used for labels.
  - Store (`apps/storefront/src`): `Config.deposit` is gone; read `payments[].prepay` (mode, rule,
    default choice, minimum) in the checkout payment step; after a transfer order show
    "باقي خطوة واحدة لتأكيد طلبك" (no success check mark), the amount, the number to transfer to with
    copy, the deadline, the sender number field, the transaction number field, "تأكيد التحويل"
    (POST transfer-reference with `senderPhone`), then a waiting screen "جاري مراجعة التحويل، تأكد أنك
    حوّلت المبلغ" polling the order (`transferState`: checking, then paid or failed); tracking form
    takes the order number OR the phone (GET /storefront/orders?phone= lists orders).
    `components/order/OrderPage.tsx`, `TransferBox.tsx`, `services/orderService`.
  - Payment link page `services/api/internal/paypage/page.html`: the same steps (sender number field,
    waiting screen).
  - Then: full Go suite, dashboard and store builds, docs (07, 04 payment and storefront routes, 11
    payment part, 16 if a rule), one pull request with everything; a merge deploys by itself.
