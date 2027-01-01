# 07. Current state

Checked against the code and the server on 2026-12-25. What each part does: `02_REQUIREMENTS.md`. The whole
project in one page: `PROJECT_MAP.md`. Rules: `CLAUDE.md`. Work in progress: `D:/koko/NOW.md` (outside git).
Server: `10_SERVER_ACCESS.md`. History of finished work: git log.

## 1. What is live now

| Address | What it serves | Built from |
| --- | --- | --- |
| `https://dashboard.cocoorders.com` | Merchant dashboard, on the API (`VITE_API_URL=/api/v1`) | `apps/admin-dashboard` |
| `https://cocoorders.com/` | Intro site (and `/privacy`, `/coco-pay-privacy`, `/terms`, `/refund`, `/data-deletion`, `/ai`) | `apps/landing-site` (files under `/store/_intro/`) |
| `https://<slug>.cocoorders.com/` or the store's own domain | The store, one build for every merchant | `apps/storefront` |
| `https://cocoorders.com/pay/<code>` | The customer's payment link; sends on to the page below | `services/api/internal/cocopay` |
| `https://pay.cocoorders.com` | CoCo Pay server: payment page and the phones' door | `github.com/sameh-abdelsalam/coco-pay`, set up by `deploy/ops/add-coco-pay.sh` |
| `/api/v1/*` on every host | Go API (`coco-api`, `coco-api-b`), the live stream `/api/v1/events` and `/healthz` | `services/api` |
| `staging.cocoorders.com` and its hosts | A closed copy for trying a release by hand (own database, no real messages) | `deploy/staging` |

Domain: `cocoorders.com` only, DNS and proxy on Cloudflare (`stores`, `mail`, MX and TXT are DNS only). Addresses
come from `BASE_DOMAIN`.

Also on the server: `coco-worker` and `coco-worker-b` (each job runs in one of them), PostgreSQL 18 (migrations to
`0140`), Redis 8, Postfix with DKIM for the platform's emails. Pictures are in Cloudflare R2. `coco-done` (WhatsApp
sessions) is parked since 2026-12-08: code kept, service stopped. `coco-pay` is the CoCo Pay
server (one copy, its own database `coco_pay`).

Operations: a merge into `main` deploys after CI, then the live check runs. The database is backed up every hour,
encrypted to R2, and a restore from that copy is tested every Friday. A monitor on the server looks every 5 minutes
and `uptime.yml` from outside every 15; both write to the owner on a failure.

The platform has no merchants of its own yet (2026-12-25): the stores on it are the owner's.

## 2. Run, check and deploy

- Local (optional): put the PostgreSQL 18 Windows binaries in `.tools/postgres` (removed from the owner's computer 2026-12-25), `bash tools/testdb.sh start` (PostgreSQL on 5433, Redis on 6380), then the launch configs in
  `.claude/launch.json`: `coco-api` (`tools/dev-api.sh`, port 8080), `admin-dashboard-api` (proxies `/api`),
  `storefront`, `landing-site`, `admin-dashboard-live` (local dashboard against the live API through `API_TARGET`).
  Test account in `.tools/dev-account.txt` (not in git). There is no sample mode.
- Tests, type checks and builds run on GitHub only (owner, 2026-12-09); what each workflow proves:
  `06_TESTING_AND_QUALITY.md`.
- Deploy: `deploy.yml` after CI on `main`. By hand, with the owner's yes: `deploy/deploy-api.sh`,
  `deploy/deploy-storefront.sh`, `deploy/deploy-coco-done.sh`. Going back: `12_TROUBLESHOOTING.md`.

## 3. Known gaps

- A flood of reports on stores of 200,000 orders waits its turn (`17_PRODUCTION_REVIEW.md`); the answer is a daily
  totals table, the owner's decision first.
- A store reads its whole product list when it opens: fine for hundreds of products, slow for many thousands.
- One server: a dead machine means a restore (`12_TROUBLESHOOTING.md` section 5).
- An order line whose product is not in the catalog (typed or imported) holds no stock, without a warning.
- Importing products was tried on staging with filled Excel files (2026-12-26: right, wrong and foreign files) and the
  link way read 26 real stores; never with a merchant's own filled file.
- Never tried with the real other side: Meta messages with a merchant's own number, comment replies, ad platforms
  with a merchant's keys, linked shipping companies, EasyKash with a real card, a real domain moved with its
  website. The code is tested against stand-ins.
- The CoCo Pay app has no release signing key; it was never tried on a real phone with a real transfer. Its old tables here
  (`incoming_transfers`, `pay_devices`) hold past data and are no longer written; dropping them needs the owner's yes.

## 4. Next steps

The one list. Long work may open a plan (`plans/handoffs/`); its open items come back here when it ends.

**Waiting on others**
- Meta App Review, WhatsApp first: the reviewer uses store fareda (owner 2026-12-20; the owner sets its temporary password), its WABA payment method added 2026-12-20; left: 3 videos, usage text in `docs/16`, find why fareda's 10/12 confirmation failed; then submit. The other 16 permissions after it (manage_events needs a live Click-to-WhatsApp ad).
- Meta 2,000 tier: sign-up code template on WhatsApp (`PLATFORM_WA_CODES=on`), username CoCo.Orders.
- Display-name-only account: plan templates in review; a test message, then `PLATFORM_WA_PHONE_ID` switched only with the owner's yes.
- Meta support case (id in `.access/IDS.md`).
- Template `cocoorders_theme_fallback` sent to Meta 2026-12-09 (not in code yet): once approved, build one WhatsApp note to the merchant when a live AI theme fails.
- Each merchant: a payment method in Meta for the messages the store starts.
- Real shipping prices and the real catalog (owner).

**Waiting on the owner's decision**
- The puzzle check at checkout has not been tried by a person yet.
- Should the return rate change the customer tier.
- A daily totals table for reports of very big stores.
- Second server (F-1136) and the Google Play release key and account (F-1016).
- fareda's reset dump on the server (`/var/lib/postgresql/coco-before-fareda-reset-2026-12-17.dump`): delete after filming.
- Single points of failure and what closing them costs (`10_SERVER_ACCESS.md`).

**Approved, postponed until the owner says (2026-12-13)**
- Move a store's products by its link, on the server, with a review before saving: Shopify, WooCommerce, Easy Orders, Zid,
  YouCan and Salla first; Wuilt, Odoo and Wix after; any other website by its search data (JSON-LD), else by file.

**Before going live**
- Two real shipments with a linked company, one paid in full and one paid short: when "delivered" and the amount the courier really took come back right, set `CARRIER_DELIVERS=on` (owner, 2026-12-25), so a delivered shipment moves its order by itself.
- Move a real domain with a working website (TXT certificate, then the switch).
- A real Embedded Signup with a merchant number; a real comment answered on a reconnected page.
- Ad tracking tried with a merchant's real keys.
- Store speed measured on a real phone.

**Speed**
- Live cache stage 3: the server sends the ids an order step touched, so only those records are read again.

**WhatsApp and messages** (`docs/15`)
- One thread per customer for every message (confirmation and recovery replies, inbox).
- Media in and out: images, voice, documents, location (to object storage), product cards.
- Number health: quality rating, messaging tier, display name status, alert on a drop.
- Chat linked to the customer: side panel with tier, orders, open order.
- AI fill for «إنشاء طلب» (the button is built); needs an AI key on the server.
- Send a product, cart or pay link from the chat.
- Quick replies, assign a chat to a team member, notes, labels.
- The ad behind a chat carried to the order and its result.
- AI answer for comments (AI key); a comment counted as the order's source.
- WhatsApp check to the customer after a refusal (optional per store, needs a template).
- Proving the number at checkout by a WhatsApp code (store setting, new or risky numbers only).

**Ads** (`docs/15`)
- Tracking health (Dataset Quality API); report per ad set, product and governorate with profit after shipping and returns; `net_revenue` on Purchase and ConfirmedOrder for cash on delivery; campaign checks; loss alert (no changes to campaigns); advice from delivered profit; Advantage+ catalog ads and catalog product cards in chats.

**Store and design**
- The store reads products page by page (F-916).
- Sold count on the product page.
- Importing a bought theme bundle (its images to R2 first).
- Customer accounts with a code; merchants' own payment gateways (later, a feature of their own).

**Orders, customers, shipping**
- Suspect orders: live since 2026-12-25 (docs/02 section 1.4b). Tune the limits from the merchants' own decisions once real orders come.

**Security**
- Sign-in protection part 2: an email code when wrong tries on one account come from many addresses.

**Quality and tests**
- Load: orders counters and search on big stores; database and API pool settings that follow the server size. Measured 2026-12-26: 3500 busy people at once on a 4-CPU test machine, 300 for 4 hours, no error (`docs/17`); tens of thousands at once need the real number measured on a bigger server or several, cost to the owner first.
- E2E still missing: a real domain move (the rest is in `e2e/tests/hard-days.spec.ts`).
- CI gate: required check, a flaky test fails, coverage floor per package.
- Server calculations (paused by the owner 2026-11-30, continue only when asked): every dashboard figure on the server, no whole-table reads, workers only on due work, retention on growing logs.

**Dropped** (owner 2026-12-07): courier app, voice-call confirmation, customer wallet, staff targets, marketplace, dropshipping. Customer reviews postponed.

**Postponed by the owner**: order assignment to team members, the other shipping companies (their API documents),
product reviews, wishlist, loyalty points, WooCommerce and Shopify plugins (dropped 2026-12-07).
