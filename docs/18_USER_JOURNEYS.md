# 18. User journeys

What each kind of user does from start to end, as built (read from the code, 2026-12-25). Details: `02` (screens), `04` (routes), `05` (permissions), `11` (order statuses).

## 1. Customer (no account)

1. Opens the store at `<slug>.cocoorders.com` or the merchant's own domain. A store that is off says so; an unknown one is «not found».
2. Finds a product: home, sections, `/products`, `/category/<id>`, search (`/search?q=`), or a landing page from an ad. The ad source is kept for the order.
3. Adds it to the cart. The cart lives on the server; prices, stock and problems always come from it.
4. `/cart`, three steps: products, delivery (name, mobile, governorate, address), payment (cash on delivery, full transfer or a deposit, as the store allows).
5. Places the order. A pressed-twice button gives one order. A suspicious one asks for the picture puzzle first or is held for the merchant (`/suspect-orders`), and is never lost.
6. A transfer opens the payment page `/pay/<code>`, which says by itself when the amount arrives.
7. Gets the confirmation on WhatsApp when the store sends it, and confirms or cancels there.
8. Follows the order at `/track` with its number; the pay step also asks for the phone.

## 2. Merchant (store owner)

1. Signs up in steps: store, account, sign-in, then a 6-digit code. The store, its owner and its settings are made only after the right code. A free week starts.
2. Sets the store up: products (by hand or imported), shipping companies and prices, payment methods, WhatsApp and Meta channels, store look or own domain, team. Each page has its own settings tab with a save button per step.
3. Works the orders: confirm, prepare, ship, deliver, and refuse, return or exchange when needed. «يحتاج إجراء» gathers what waits, with what to do. Every step and amount goes through the server's order engine.
4. Follows the money: transfers (CoCo Pay confirms them from the phone), what carriers owe, returns, profit.
5. Reads reports, ads, abandoned carts and messages. Pages change by themselves when something happens.
6. Pays the subscription through EasyKash. When it ends the dashboard shows only the subscription page, the store closes, and a payment opens everything at once.

## 3. Team member

1. The owner adds them by mobile and picks a role or single permissions (table in `05` section 2).
2. Signs in by mobile. Pages without permission are hidden, and the server refuses them anyway.
3. A refund, a reopening or a delete asks for the manager's authenticator code.
4. Stopping a member signs them out at once.

## 4. Platform admin

1. Signs in on the platform panel, apart from every store; the password is set with an email code.
2. Sees the overview, the stores and their payments, and one store's team, devices, domains and action log.
3. May extend a trial, activate a plan by hand, refund a subscription payment, stop or block a store and undo it, delete a store for good, answer design requests, and set the platform's settings.
