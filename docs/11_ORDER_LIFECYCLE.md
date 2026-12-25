# Order lifecycle (agreed with the owner, 2026-11-25)

The order lifecycle as built (checked against the code 2026-12-07): statuses, payment and the money
windows. The server's order engine (`services/api/internal/orders`) runs every step and every amount; the
dashboard shows only the allowed next steps and the server's answer.

## 1. Three separate things per order

1. **Order status**: where the order is.
2. **Payment status**: never picked by hand. It is computed from the order's money ledger.
3. **Money ledger**: one line for every amount in or out (transfer, deposit, collected by the carrier, remitted, refund, fees, compensation, surcharge).

## 2. Order statuses

Inside the code "confirmed" and "cancelled before shipping" are one status each, with a field `by: 'manual' | 'auto'`.
The table, the tabs and the filters show them as separate statuses.

| Shown status | Set by | Notes |
| --- | --- | --- |
| جديد | system | Order came from the store, or was created by hand in the dashboard |
| قيد المراجعة | system | A store order held as suspect before its confirmation (`review.go`, stored as `new`); ends by a decision on `/suspect-orders` or by itself after the review time |
| تم التأكيد يدويًا | dashboard user | Records who and when |
| تم التأكيد تلقائيًا | system | The customer replied to the WhatsApp message with the confirm number |
| يحتاج إجراء | system | Any problem that waits for the merchant (owner 2026-12-17), shown over the order's own status with the problem and what to do (`internal/orders/action_need.go`): no reply within the reply window (default 6 hours); a WhatsApp message refused or failed by Meta (its reason; a "failed" webhook after "sent" finds the outbox row by `wamid`); a call needed (order at or above the call amount, or a risky customer, by the rules «رسالة واتساب ثم مكالمة» / «مكالمة فقط» / «رسالة واتساب فقط»); the customer wrote a text instead of a button; the customer's WhatsApp confirm or cancel could not be applied; a wallet transfer that did not arrive in time (actions: remind, switch to cash on delivery, confirm by hand, cancel); money owed to the customer; a lost shipment awaiting the carrier's compensation |
| ملغي يدويًا | dashboard user | Asks for the reason |
| ملغي تلقائيًا | system | The customer replied with the cancel number, or the merchant's auto-cancel rule closed it |
| قيد التجهيز | dashboard user | Packing. Stock is held from confirmation |
| تم الشحن | dashboard user (later the carrier) | Handed to a carrier: one order, or many selected orders at once from the floating action bar. Asks for the carrier and the tracking number; the amount to collect is computed |
| تم التوصيل | dashboard user (later the carrier) | Payment status follows section 3 |
| تم الرفض | dashboard user (later the carrier) | Refusal window |
| مرتجع كامل / مرتجع جزئي | dashboard user | Return window |
| تم الاستبدال | dashboard user | Exchange window |
| شحنة مفقودة أو تالفة | dashboard user (later the carrier) | Loss window |

Removed: "مؤجل" (postponed) and "تعذّر التسليم" (failed attempt).

**Carrier integration point:** shipped, delivered, refused and lost are the statuses a linked
carrier will set later through its webhook or tracking API. The engine action is the same whether a person or
the carrier triggers it, and the activity log records who did it.

**Order source:** two fields. The channel (store or manual from the dashboard) and the ad source used by ad
tracking (Meta, TikTok, Google, Snapchat, WhatsApp, direct). Store orders get it automatically from the store's
tracking (ad click ids and UTM of the visit that led to the order); for manual orders the user picks it. The
source column and ad tracking read the same fields. CoCo Orders is a full ad-tracking platform for merchants (every
platform's features, results by source, help improving them), not only an order system.

**The store:** every merchant has a store on coco. There are no ready-made or automatic themes: a store's style is
made by hand by the CoCo Orders team on the merchant's request.

## 3. Payment

Methods: cash on delivery, electronic transfer (full), partial payment (part transferred, the rest on delivery).
The order accordion always shows the payment method.

| Method | At delivery | After the carrier remits |
| --- | --- | --- |
| Cash on delivery | Money with the carrier | Paid in full |
| Partial | Part paid, the rest with the carrier | Paid in full |
| Electronic transfer | Paid in full | Nothing to remit |

A transfer is paid only when the server matches the transaction number and the exact amount (by the
transaction number + amount, else the sender number + amount, else the order's own phone + amount).
The customer gives the number they transferred from on the store, the payment page and the dashboard.

**Payment rules per method (2026-12-02, owner):** every payment
rule lives on its payment method in Payment management, not in Settings. Each transfer method (Vodafone
Cash, InstaPay) sets, as `settings.prepay` (`orders.PrepaySettings`): what the customer pays ahead
(`mode`: full, deposit, or the customer's choice), how the deposit is worked out (`depositRule`:
shipping price, fixed amount or percent), the first-shown choice and a minimum order for the deposit,
the transfer waiting time and the automatic reminder, plus a prepaid discount, an extra fee and a
maximum order value. Cash on delivery sets only its own fee (moved here from the shipping policy) and a
maximum order value. The store enforces the method's mode; an order created in the dashboard may choose
freely, and the merchant can register a deposit on a cash-on-delivery order before shipping with the
`request_prepay` step ("تسجيل عربون").

## 4. Carrier pricing and billing

Per shipping company, in its settings:
- **Prices** per governorate and per area inside a governorate (many Egyptian carriers price by area); an area price overrides its governorate price.
  Delivery, return and exchange prices come from here automatically in every window.
- **How the company is paid**, one of:
  1. Deducted from collections: the company takes its fees from the cash it collected and remits the rest.
  2. Prepaid balance: the merchant tops up an amount (for example 5,000 ج.م) and each shipment is deducted from it.
     The collections page shows the remaining balance and warns when it is low.
  3. Monthly invoice: the fees are owed and settled at the end of the month.
- Some of these settings already exist on the shipping management page (return and exchange prices and who-pays
  policies per shipping method); the rest is added there, never in a second place.
- **Extra fees**: pickup fee (per pickup visit or per shipment, or none), cash-on-delivery fee, exchange fee,
  return fee. Every fee becomes a ledger line on the order or on the carrier account, so the real cost is known.

## 5. The windows

Shipping costs in every window come from the carrier's prices for the order's governorate or area.
"Who pays" always offers: the store, the customer, half each, or a set amount.

**Refusal:** shows the shipping cost and asks who pays. If the customer paid in advance (deposit or shipping) it
says so clearly and offers: deduct the shipping and refund the rest, keep the payment, or refund it all. Each piece
is marked good (back to stock) or damaged (to the damaged goods page).

**Full and partial return:** the same window; full selects every piece, partial lets the user pick pieces and
quantities. Each piece good (stock) or damaged (damaged goods page). Return shipping and who pays. It shows the
refund clearly (pieces value minus the customer's shipping share). Refund: done now (method, amount sent,
transaction number optional) or owed to the customer until paid. Everything goes to the ledger and the log.

**Exchange** (built: `orders/exchange.go`, `returns/money.go`): pick the pieces coming back and the new piece for each (any product and variant, from
stock). Exchange shipping and who pays. Price difference: the customer pays it (added to the replacement's amount
to collect) or is refunded. State of the returned piece: good (stock), damaged by shipping (damaged goods page),
damaged by the customer (damaged goods page, and the user may add a surcharge to the customer). Saving creates a
replacement order linked to the original in both logs.

**Lost or damaged shipment:** what happened, goods value at purchase price, shipping cost, who bears it (the carrier:
a compensation claim "قيد المطالبة" then "تم التعويض"; the store: a loss; or split). It is recorded as a loss
in the loss reports. If the customer paid in advance: resend (a new piece from stock in a linked replacement
shipment) or refund.
