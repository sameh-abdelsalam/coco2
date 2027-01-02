# 09. Environment variables

> Every setting the services read, from the code (`services/api/internal/config/config.go`,
> `services/coco-done/config.go`, the apps' `import.meta.env` and Vite configs), checked 2026-12-14. On the server they
> live in `/etc/coco/coco.env` (`10_SERVER_ACCESS.md`). A value that cannot be read (a word where a
> number belongs) stops the API at start, together with the missing required ones.

## API and worker (`coco-api`, `coco-worker`)

| Name | Required | Default | What it is |
| --- | --- | --- | --- |
| `APP_SECRET` | yes | none | Signs sign-in tokens and is the root of the keys that encrypt saved secrets (`05_SECURITY.md`). At least 32 characters outside development. Losing it makes saved secrets unreadable |
| `DATABASE_URL` | yes | none | PostgreSQL connection |
| `REDIS_URL` | yes | none | Redis connection |
| `APP_ENV` | no | `development` | `production` on the server |
| `APP_ADDR` | no | `127.0.0.1:8080` | Where the API listens |
| `PROFILE_ADDR` | no | empty (off) | Load tests only: a local address that answers what the processor is busy with. Never set on the server |
| `BASE_DOMAIN` | no | `cocoorders.com` | CoCo Orders' domain; the addresses below default from it |
| `PUBLIC_URL` | no | `https://dashboard.<BASE_DOMAIN>` | The dashboard address (used by emails) |
| `PAY_URL` | no | `https://<BASE_DOMAIN>/pay/` | Where customers open their payment link |
| `COCO_PAY_URL` | no | empty (CoCo Pay off) | The CoCo Pay server, on this machine: `http://127.0.0.1:8110` (nginx, to whichever of its two copies answers) |
| `COCO_PAY_ADMIN_KEY` | with `COCO_PAY_URL` | none | Its `ADMIN_KEY`. Its own settings are in `/etc/coco/coco-pay.env` (made by `deploy/ops/add-coco-pay.sh`) |
| `STORE_HOST` | no | `<BASE_DOMAIN>` | Every store opens at `<slug>.<STORE_HOST>` |
| `STORE_INDEX_FILE` | no | `/var/www/coco/web/store/index.html` | The built store page `GET /seo/page` fills with each page's head |
| `DOMAIN_TARGET` | no | `stores.<BASE_DOMAIN>` | Host a merchant's own domain points at; kept out of the Cloudflare proxy (DNS only) |
| `JWT_TTL` | no | `720h` | How long a sign-in lasts (a Go duration) |
| `SMTP_HOST`, `SMTP_PORT` | no | `127.0.0.1`, `25` | Mail server (the server's Postfix) |
| `MAIL_FROM`, `MAIL_FROM_NAME` | no | `no-reply@<BASE_DOMAIN>`, `CoCo Orders` | Sender of the code emails |
| `WA_ADDR`, `WA_TOKEN` | no | `127.0.0.1:8090`, empty | Address and shared key of CoCo Done (WhatsApp) |
| `COCO_DONE` | no | empty (off) | `on` turns CoCo Done back on (quick link, sending, its events); off since 2026-12-08: official Meta only |
| `CARRIER_DELIVERS` | no | empty (off) | `on` (API and worker): a linked shipping company's "delivered" with the exact amount due moves the order by itself; on only after a real shipment proved the amounts (owner 2026-12-25) |
| `META_APP_SECRET`, `META_VERIFY_TOKEN` | no | empty | Meta app secret (checks `X-Hub-Signature-256` on `/api/v1/webhooks/meta`) and the subscription token set in the Meta app; empty refuses every Meta call |
| `META_APP_ID`, `META_CONFIG_PAGES`, `META_CONFIG_WHATSAPP`, `META_CONFIG_ADS` | no | empty | Meta app id and its three Facebook Login for Business configuration ids (pages + Instagram; WhatsApp Embedded Signup; ads) for the «ربط» buttons in «الرسائل»; any empty one answers "not available" |
| `META_SYSTEM_TOKEN`, `META_SYSTEM_USER_ID` | no | empty | CoCo's permanent Meta system user token and its id: sends WhatsApp for connected numbers (`metachannels/send.go`); empty stops WhatsApp sending on the official way |
| `PLATFORM_WA_PHONE_ID` | no | empty | Phone number id of CoCo's own WhatsApp number (docs/15 "Platform WhatsApp number"), with `META_SYSTEM_TOKEN`: sign-up and reset codes and subscription messages; empty turns them off (sign-up then answers `code_failed`) |
| `PLATFORM_WA_CODES` | no | off | `on`: sign-up and reset codes on WhatsApp (`cocoorders_signup_code`); off: by email (owner 2026-12-08, until Meta approves that template). Turn on only after approval |
| `PLATFORM_WA_GRAPH_URL` | no | Meta's | Tests only: the E2E run and the load test point the platform number and the stores' WhatsApp numbers at `e2e/fake-graph.mjs` |
| `EASYKASH_API_KEY`, `EASYKASH_HMAC_SECRET` | no | empty | EasyKash API key and HMAC secret (integration settings at `easykash.net/seller/cash-api`) for the subscription plans; Callback URL there: `https://<BASE_DOMAIN>/api/v1/webhooks/easykash`; paying answers "not available" while either is empty |
| `SUBSCRIPTION_PRICE_EGP` | no | `10000` | 9-month plan price in EGP while none is set in the platform admin panel |
| `PLATFORM_ADMIN_EMAILS` | no | empty | Comma-separated emails that may sign in to the platform admin panel (`internal/platformadmin`); empty lets nobody in |
| `CERT_DIR` | no | `/var/lib/coco/certs` | Where the worker writes custom domains' certificates for nginx |
| `ACME_DIRECTORY`, `ACME_EMAIL` | no | Let's Encrypt, empty | Certificate authority and its contact email for custom domains |
| `R2_ENDPOINT`, `R2_IMAGES_ACCESS_KEY_ID`, `R2_IMAGES_SECRET_ACCESS_KEY`, `R2_IMAGES_BUCKET`, `R2_IMAGES_PUBLIC_URL` | no | empty | Cloudflare R2 bucket for product and category images; uploads answer "not set up" until all five are set; live `R2_IMAGES_PUBLIC_URL` is `https://images.cocoorders.com` (R2 custom domain, Cloudflare cache) |

Tests only: `TEST_DATABASE_URL`, `TEST_REDIS_URL` (the database tests skip without them; CI sets them).

## CoCo Done (`services/coco-done`)

`WA_ADDR` (default `127.0.0.1:8090`, loopback only), `WA_TOKEN` (at least 32 characters),
`DATABASE_URL`, `REDIS_URL`, `WA_EVENTS_STREAM` (default `coco:whatsapp:events`) and
`WA_MIN_GAP_SECONDS`/`WA_MAX_GAP_SECONDS` (defaults 4 and 12, the pause between two messages of
one number). `deploy/deploy-coco-done.sh` adds `WA_TOKEN` and `WA_ADDR` to the settings file when
they are missing.

## Web apps (build time)

| App | Name | What it is |
| --- | --- | --- |
| Dashboard | `VITE_API_URL` | API address (`/api/v1` in production) |
| Store | `VITE_COCO_API_URL` | API address (`/api/v1` in production) |
| Store | `COCO_STORE_BASE` | Path the store is served under (`/store/`) |
| Store | `VITE_COCO_STORE_KEY` | Local work only: a store key, so the store opens without a link name |
| Dashboard | `API_TARGET` | Local work only (`vite.config.ts`): the dev proxy target for `/api`, for example the live dashboard address; unset means the local API on `127.0.0.1:8080` |
| Store | `DISABLE_HMR` | Local work only (`vite.config.ts`): `true` turns off hot reload and file watching |
| Dashboard | `VITE_BUILD_ID` | Set by the Vite config at build time (one id per build); not set by hand |

## Server extras (`deploy/ops`)

`/etc/coco/ops.env` holds `ALERT_EMAIL`, where the monitor sends its alerts.

Not read by any code in this repo (checked 2026-12-14): `PLATFORM_WA_WABA_ID` and
`PLATFORM_WA_PIN`. If they sit in the server settings file they are reference only; removing them
changes nothing in the code.
