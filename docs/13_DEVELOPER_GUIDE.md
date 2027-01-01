# 13. Developer guide: connect any store to CoCo Orders

دليل المطور: ربط أي متجر بمنصة CoCo Orders. The Arabic part is first; the English part follows with the
same content. The full list of routes is `services/api/openapi.yaml` (OpenAPI 3.1: generate a
client in any language from it).

---

## بالعربية

### ما الذي تحصل عليه

أي موقع أو تطبيق، بأي لغة، يستطيع أن يعرض منتجات المتجر ويستقبل الطلبات عبر CoCo Orders، فتمر طلباته
بنفس التأكيد عبر واتساب، ومطابقة التحويلات، والشحن، والمرتجعات. الأسعار والإجماليات يحسبها
الخادم دائمًا، ولا يقبل سعرًا يرسله الموقع.

### المفاتيح

من لوحة التحكم: الإعدادات > ربط المتجر.

| المفتاح | أين يُستخدم | ماذا يفتح |
| --- | --- | --- |
| المفتاح العام `pk_live_...` | داخل المتصفح | عرض المنتجات، السلة، إتمام الطلب، تتبع الطلب. يعمل فقط من عناوين المتجر المسموح بها |
| المفتاح السري `sk_live_...` | على خادمك فقط | كل ما سبق من أي مكان. لا تضعه أبدًا في صفحة أو تطبيق |

يُرسل المفتاح في الترويسة `X-Store-Key`.

### أسهل طريقة: سطر واحد

```html
<script src="https://cocoorders.com/store/coco.js" data-key="pk_live_..." async></script>
```

يسجل مصدر الزيارة (حملات الإعلانات وأرقام النقر)، ويرسل أحداث المتجر لمنصات الإعلانات من خادم
CoCo Orders، ويعطيك السلة والطلب:

```js
await Coco.cart.add('PRODUCT_ID', 'VARIANT_ID', 1);
await Coco.cart.update({ governorate: 'القاهرة' });
const order = await Coco.cart.checkout({ customerName: 'منى علي', customerPhone: '01xxxxxxxxx', address: 'الدقي، شارع التحرير' });
// order.orderNumber = "OR-10401"، order.next = "confirmation" أو "transfer"
```

### طلب كامل في خمس خطوات (بدون coco.js)

1. `GET /api/v1/storefront/config`: المتجر، طرق الدفع، المحافظات وأسعار شحنها.
2. `GET /api/v1/storefront/products`: المنتجات (صفحة بعد صفحة).
3. `POST /api/v1/storefront/carts` بالمنتجات: سلة مسعّرة من الخادم.
4. `PATCH /api/v1/storefront/carts/{id}` بالمحافظة وطريقة الدفع: الإجمالي النهائي، و`problems`
   يقول ما يمنع الطلب الآن لكل خانة.
5. `POST /api/v1/storefront/carts/{id}/checkout` ببيانات العميل: رقم الطلب وما يدفعه العميل الآن
   وعند الاستلام. إعادة نفس الطلب ترجع نفس الطلب ولا تنشئ طلبًا ثانيًا.

### الأخطاء

كل رفض يرجع `{"error": "رسالة بالعربية", "code": "...", "fields": {"customerPhone": "..."}}`، فاعرض
رسالة كل خانة تحتها. رقم الهاتف المصري 11 رقمًا وأوله 010 أو 011 أو 012 أو 015.

### الحدود

إتمام الطلب 300 محاولة في الساعة لكل زائر (وما زاد عن 20 قد يُحفظ الطلب فيه للمراجعة)، والأحداث 600 كل 10 دقائق، وتتبع الطلب 60 كل دقيقة.
عند تجاوزها يرجع `429` ومعه `Retry-After`.

### إشعارات لأنظمتك (Webhooks)

من الإعدادات > ربط المتجر > إشعارات لأنظمتك: أضف عنوان `https` واختر الأحداث: طلب جديد
(`order.created`)، تغيّر حالة الطلب (`order.status_changed`)، اكتمال الدفع (`payment.confirmed`)،
تغيّر المخزون (`stock.changed`). يظهر المفتاح السري للعنوان مرة واحدة عند إضافته.

كل إشعار طلب `POST` بجسم `{id, event, createdAt, data}` وثلاث ترويسات: `X-Coco-Event`،
`X-Coco-Delivery`، و`X-Coco-Signature: t=<وقت>,v1=<توقيع>`. التوقيع هو HMAC-SHA256 للنص
`<وقت>.<الجسم>` بالمفتاح السري. أي رد 2xx نجاح، وغيره يُعاد بعد دقيقة، ثم 5 دقائق، ثم 30 دقيقة،
ثم ساعتين، ثم 6 ساعات. السجل في نفس الصفحة.

---

## In English

### What you get

Any website or app, in any language, can show the store's products and take orders through CoCo Orders;
its orders go through the same WhatsApp confirmation, transfer matching, shipping and returns.
Prices and totals are always computed by the server; a price sent by the website is never used.

### Keys

In the dashboard: Settings > ربط المتجر.

| Key | Where | What it opens |
| --- | --- | --- |
| Public `pk_live_...` | In the browser | Products, cart, checkout, order tracking; only from the store's allowed addresses |
| Secret `sk_live_...` | Your server only | The same from anywhere. Never put it in a page or an app |

Send the key in the `X-Store-Key` header.

### The easiest way: one line

```html
<script src="https://cocoorders.com/store/coco.js" data-key="pk_live_..." async></script>
```

It records where the visit came from (campaign fields and ad click ids), sends the store's events
to the ad platforms from CoCo Orders' server, and gives you the cart and the order (see the Arabic part
for the three calls).

### A full order in five calls

```bash
KEY=pk_live_...
API=https://cocoorders.com/api/v1/storefront
curl -s -H "X-Store-Key: $KEY" $API/config
curl -s -H "X-Store-Key: $KEY" "$API/products?limit=30"
CART=$(curl -s -H "X-Store-Key: $KEY" -H 'Content-Type: application/json' \
  -d '{"items":[{"productId":"PRODUCT_ID","quantity":1}]}' $API/carts | jq -r .id)
curl -s -X PATCH -H "X-Store-Key: $KEY" -H 'Content-Type: application/json' \
  -d '{"governorate":"القاهرة","payment":"cod"}' $API/carts/$CART
curl -s -H "X-Store-Key: $KEY" -H 'Content-Type: application/json' \
  -d '{"customerName":"منى علي","customerPhone":"01xxxxxxxxx","address":"الدقي"}' $API/carts/$CART/checkout
```

```js
const api = (path, body, method = body ? 'POST' : 'GET') =>
  fetch(`https://cocoorders.com/api/v1/storefront${path}`, {
    method,
    headers: { 'X-Store-Key': KEY, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  }).then(async (r) => (r.ok ? r.json() : Promise.reject(await r.json())));
```

```php
function cocoOrders($method, $path, $body = null) {
  $ch = curl_init("https://cocoorders.com/api/v1/storefront$path");
  curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => ['X-Store-Key: ' . getenv('COCO_SECRET_KEY'), 'Content-Type: application/json'],
    CURLOPT_POSTFIELDS => $body ? json_encode($body) : null]);
  return json_decode(curl_exec($ch), true);
}
```

### Errors

Every refusal is `{"error": "<Arabic message>", "code": "...", "fields": {"<field>": "<message>"}}`:
show each field's message under it. An Egyptian mobile is 11 digits starting with 010, 011, 012 or 015.

### Limits

Checkout 300 tries per hour per visitor (past 20 the order may be held for the merchant's review), events 600 per 10 minutes, order tracking 60 per minute.
Over a limit the API answers `429` with `Retry-After`.

### Webhooks

Settings > ربط المتجر > إشعارات لأنظمتك: add an `https` address and pick the events
(`order.created`, `order.status_changed`, `payment.confirmed`, `stock.changed`). The address's
secret is shown once, when it is added.

Each delivery is a `POST` with `{id, event, createdAt, data}` and the headers `X-Coco-Event`,
`X-Coco-Delivery` and `X-Coco-Signature: t=<unix>,v1=<hex>`, where the hex is HMAC-SHA256 of
`<unix>.<raw body>` with the secret. Verify it and reject timestamps older than 5 minutes:

```js
import crypto from 'node:crypto';
function verify(secret, header, rawBody) {
  const [, t, v1] = header.match(/^t=(\d+),v1=([0-9a-f]+)$/) || [];
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const want = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const got = Buffer.from(v1);
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(want), got);
}
```

Any 2xx answer is a success; anything else is retried after 1 minute, 5 minutes, 30 minutes,
2 hours and 6 hours, then marked failed. The delivery log is on the same page.

### MCP and AI design tools

A merchant can connect an AI tool to design the store («تصميم المتجر», `/design`): the dashboard
makes a token (`coco_ai_...`, shown once, kept hashed) for the MCP server at
`POST https://cocoorders.com/api/v1/mcp` (Streamable HTTP, JSON-RPC 2.0: `initialize`,
`tools/list`, `tools/call`, `Authorization: Bearer <token>`). The same 24 tools answer over plain
HTTP for tools without MCP: `GET /api/v1/ai/tools` lists them and `POST /api/v1/ai/tools/{name}`
calls one. The tools cover the theme contract, reading and saving a design draft with a preview
link, publishing and rollback, landing pages, assets, and read-only product/category lists; no
tool touches prices, stock, orders, customers or money. Limit: 120 calls a minute per store.
The public guide for the AI model itself is `GET /api/v1/ai/llms.txt` (readable at
`cocoorders.com/ai`).

---

## Working on this repo

One command per app. Tests run on GitHub, never on the owner's computer (owner, 2026-12-09):
push the branch and open a draft pull request; CI (`.github/workflows/ci.yml`, `e2e.yml`)
runs the checks in `06_TESTING_AND_QUALITY.md`. The commands below are what CI
runs, for a sandbox or a new developer machine.

| Part | Run | Test | Build |
| --- | --- | --- | --- |
| API + worker (`services/api`) | `bash tools/testdb.sh start`, then `bash tools/dev-api.sh` | `go test -count=1 -p 1 ./...` (needs `TEST_DATABASE_URL`, `TEST_REDIS_URL`) | `go build ./...` |
| CoCo Done (`services/coco-done`, parked) | only with `COCO_DONE=on` | `go test -count=1 ./...` | `go build ./...` |
| Dashboard (`apps/admin-dashboard`) | `npm run dev` | `npm test` | `npm run build` (panel: `npm run build:platform`) |
| Store (`apps/storefront`) | `npm run dev` | `npm test` | `npm run build` |
| Intro site (`apps/landing-site`) | `npm run dev` | no unit tests; `npx tsc --noEmit` | `npm run build` |
| CoCo Pay | its own repository `sameh-abdelsalam/coco-pay` (`docs/guide.md` there); a release here ships the commit in `deploy/coco-pay.version` | | |
| coco.js (`apps/coco-js`) | served with the store | `node --check apps/coco-js/coco.js` | none |
| E2E (`e2e/`) | CI only | `npx playwright test` (needs the full stack, see `e2e.yml`) | none |
| Docs | `node tools/docs-check.mjs` | `node tools/copy-rules.mjs` | none |

Start with `CLAUDE.md` (the rules), `PROJECT_MAP.md` (the map) and `07_CURRENT_STATE.md` (the
state). Merging into `main` deploys; never push to `main`.
