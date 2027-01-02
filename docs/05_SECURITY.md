# 05. Security

> How CoCo Orders protects accounts, stores' data and secrets, as the code does it today (checked against
> the code 2026-12-25). Server setup details: `10_SERVER_ACCESS.md`. Settings: `09_ENVIRONMENT.md`.

## 1. Sign-in and sessions (`services/api/internal/auth`)

- Passwords are stored only as bcrypt hashes (`password.go`, default cost); 8 to 72 bytes, longer ones are refused before hashing.
- Sign-in limits (`handler.go`, `login_guard.go`): 20 tries a minute per address; 10 wrong passwords
  in 15 minutes lock that address on that account only (`429 login_locked`), so the owner signs in
  from any other device; a right password or a password reset from that address clears it.
- A sign-in gives a JWT signed with HS256 by `APP_SECRET`, valid `JWT_TTL` (30 days by default).
- The dashboard keeps the token in the cookie `coco_session` (`cookie.go`): `HttpOnly` (page scripts
  cannot read it), `SameSite=Strict`, `Secure` over HTTPS, path `/api/`. The dashboard holds the token
  only in memory and gets it again from the cookie on start; it renews it every 6 hours.
- Every write signed by the cookie must also carry the header `X-Coco-Client` (`middleware.go`):
  another site cannot add a custom header, so a forged form or link never acts as the merchant.
  The platform admin pages need it too on every write (`platformadmin/auth.go`, review 2026-12-08).
- A CSV export prefixes a cell that starts with = + - @ or a tab with an apostrophe (`escapeCell`), so a spreadsheet never runs it as a formula.
- A carrier push older than the last recorded event of its shipment never moves the shipment back (`carriers/hooks.go`).
- A password change or reset records `users.password_changed_at` (migration 0053); every token
  issued before it is refused with 401 on admin routes, `/auth/me` and `/auth/refresh`; if that check itself fails, the token is refused too.
- CoCo Pay phones never reach this API: each has its own key on the CoCo Pay server (`pay.<BASE_DOMAIN>`), which opens only
  sending its own transfers and report, and stops when the phone is removed. The server keeps its data in its own database and role;
  its admin key (`COCO_PAY_ADMIN_KEY`) is used on 127.0.0.1 only and nginx refuses `/v1/stores` from outside. A message from it is
  never believed by itself: the payment is read again from the server (`internal/cocopay`).
```mermaid
sequenceDiagram
    participant D as Dashboard
    participant A as coco-api
    participant P as PostgreSQL
    D->>A: POST /auth/login (phone, password)
    A->>P: user row, bcrypt check
    A-->>D: coco_session cookie (HttpOnly, Strict) + token in memory
    D->>A: admin call (cookie, X-Coco-Client on writes)
    A->>A: verify JWT, refuse if older than password_changed_at
    A->>A: RequirePermissions for the route
    A->>P: WithTenantTx (app.current_tenant_id), row-level security
    P-->>A: only this store's rows
    A-->>D: answer
```

- Sign-up and password reset use a 6-digit code (email, or WhatsApp from the platform number with `PLATFORM_WA_CODES=on`) kept hashed in Redis for 10 minutes, 5 tries; when a wrong try cannot be counted, the request is refused. The last dashboard sign-in is recorded (`users.signed_in_at`) and a newer sign-in ends the older dashboard session.

## 2. Who may do what

- Roles: the store owner and team members. Each admin route lists the permissions it needs
  (`RequiredPermissions` in `auth/permissions.go`); `RequirePermissions` refuses a member without them.
- Protected actions (refund, reopen, deletes) by a team member need a manager's authenticator code
  in `X-Manager-Code` (`internal/managerauth`, TOTP). The TOTP secret is encrypted (AES-256-GCM), each
  code works once, and every attempt is written to `manager_auth_audit` (never the code itself).
  Once an authenticator is linked, the owner too gives a code to link or unlink one and to add,
  change or remove a team member, so a stolen owner session cannot hand out rights.

### Who may do what, one table (from `auth/permissions.go`, 2026-12-25)

The owner may do everything. A member has only the permissions the owner ticked; the ready roles tick these:

| Permission | Opens | Support | Warehouse | Accounting | Supervisor |
| --- | --- | --- | --- | --- | --- |
| `orders.view` | orders, their pay link, shipments | yes | yes | yes | yes |
| `orders.edit` | create, edit and delete an order, send a lost order again | yes | | | yes |
| `orders.confirm` | send the confirmation message, confirm, cancel, reopen, release or refuse a suspect order | yes | | | yes |
| `orders.fulfil` | prepare, ship, deliver, refuse, return, exchange, lost, send a lost order again | | yes | | yes |
| `money.transfers` | confirm a transfer by hand, switch to cash on delivery, refund, compensation | | | yes | yes |
| `money.collections` | carriers' collections and remittances | | | yes | yes |
| `returns.view` | returns and damaged goods | | yes | yes | yes |
| `returns.manage` | register and receive returns and damaged goods, correct a refusal | | yes | | yes |
| `catalog.view` | products, categories, stock | yes | yes | | yes |
| `catalog.manage` | add and edit products, categories, pictures, old links | | yes | | yes |
| `customers.view` | customers | yes | | yes | yes |
| `customers.manage` | add, edit and delete customers | yes | | | yes |
| `discounts.manage` | discount codes | | | | yes |
| `carts.view` | abandoned carts | yes | | | yes |
| `ads.manage` | the ads page: performance, typed spend, campaign links, events log (the platforms' settings are the owner's) | | | | yes |
| `reports.view` | reports and the home page's numbers | | | | yes |
| `inbox.reply` | read and answer messages | yes | | | yes |
| `settings.manage` | payment and shipping methods, pictures, old links; saving the store settings is the owner's only | | | | |

- `orders.view` is saved with every permission that acts on an order. A member changed, stopped or removed: every open dashboard of the store reconnects its live stream at once, with the new rights.
- A new member with no role starts with `orders.view`, `orders.edit`, `orders.confirm`, `orders.fulfil`, `catalog.view`, `customers.view` (`DefaultMemberPermissions`).
- Open to every signed-in member: settings and theme (read), the counters, notifications, the list of payment and shipping methods (read), import templates, the CoCo Pay phones (read), the manager's code.
- A route no rule names is closed to every member. `auth/routes_test.go` fails when an admin route is neither in a rule nor in its list of owner-only routes.
- A manager's code is asked on top of the permission for refunds, reopening, deletes, unlinking WhatsApp and team changes (list: `04` section 2).
- The platform admins' panel is apart: a store account opens nothing in it (section 8).
- A visitor of a store needs no account: the store's public key opens only `/storefront/*`, and an order's page needs its number: it shows no name or address, masks the phone, and gives the pay link only when the order's phone was typed.

## 3. Keeping stores apart (tenant isolation)

- Every store table carries `tenant_id`, and PostgreSQL row-level security is forced on them: a query
  sees only the rows of the store set in `app.current_tenant_id`.
- Every store query runs inside `db.WithTenantTx`, which sets that value for the transaction.
- The few lookups made before the store is known (short payment codes, ad link codes, AI tool keys,
  store keys) are separate small tables without row security that only point to the store.
- The database role `coco` is an ordinary login role (made in `deploy/server-setup.sh`), not a
  superuser, so row-level security applies to it.

## 4. Stores' own sites and visitors

- Another site calls the storefront API with a store key in `X-Store-Key` (`internal/storekeys`);
  from a browser only the store's allowed addresses are accepted.
- Rate limits in Redis (`platform/ratelimit`; counted in memory while Redis is down): sign-up and
  code tries, store lookup (120 a minute per address), each store visitor and each store per minute,
  the payment page; 30 wrong store keys a minute stop that address before the database is asked;
  120 AI tool (`/mcp`) calls a minute per store. nginx also limits the API to 100 requests a second
  per address.
- Script orders: tries past the checkout's soft limits, waves of alike orders and weak signs only hold an order (`orders/review.go`); our own picture check (`internal/captcha`) keeps the right place on the server, one use, tied to the store and cart. Calls with a store's secret key are its own server: never counted by address. Known limit: a bot written for these pictures can solve them.
- The visitor's address (`httpx.RealIP`): only `X-Real-IP` written by nginx, trusted only on a
  request from the machine itself; `X-Forwarded-For` and `True-Client-IP` are ignored, so a forged
  address cannot escape a limit (2026-12-07).

## 5. Secrets

- Server secrets live only in `/etc/coco/coco.env` on the server (root:coco, 640), never in git.
- Saved third-party keys (shipping company accounts, custom domain certificates' keys) are encrypted
  with AES-256-GCM using a key derived from `APP_SECRET` by HKDF-SHA256, one label per use
  (`carriers/credentials.go`, `domains/seal.go`). Without `APP_SECRET` a restored database cannot
  open them, so the backup keeps the settings file only in the encrypted off-server copy.
- Meta tokens (channels and ads) are sealed the same way (`metachannels/seal.go`, label `koko/metachannels/token/v1`).
- Device keys and AI tool keys are stored as hashes only. An AI key stops after 90 days without use, 10 at most per store, and may be limited to drafts (`can_publish`): then publishing, rolling back and deleting are only from the dashboard.
- Any address a merchant types is reached through `webhooks.PublicTransport` too: webhook endpoints, asset links, and the Mylerz host (`carriers/mylerz`, 2026-12-13; before it an address could lead to the server's own services). The other carriers have fixed addresses.
- `coco-api` and `coco-worker` run with no Linux capabilities, no new privileges, a read-only system and closed kernel settings (`deploy/server-setup.sh`, 2026-12-13).
- `POST /admin/uploads/fetch` reads pictures through `webhooks.PublicTransport` (public addresses only, checked again on each redirect, ports 80 and 443), and answers only bytes that are a JPEG, PNG, WebP, AVIF or GIF. Old links redirect only to the store's own pages (`oldlinks.Target`, and a check on the column).
- `POST /admin/store-import` reads a merchant's previous store the same way: public addresses only (each redirect checked), 5 MB an answer, 20 seconds a request, 50 a task, 8 tasks at once a server; links found in a page are followed only on the same website. It says who it is in its User-Agent and never passes a bot check.
- Each webhook endpoint has its own secret, kept encrypted (`webhook_endpoints.secret_sealed`, `webhooks/seal.go` on `platform/seal`, bound to store and endpoint); every delivery is signed with HMAC-SHA256 of it (`webhooks/webhooks.go`). Carrier credentials, domain keys, manager TOTP secrets and Meta tokens use the same `platform/seal`.

## 6. Web headers (nginx `coco-headers.conf`)

`Strict-Transport-Security` (one year, subdomains), `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`,
`Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'` (scripts are not
limited because stores load ad pixels and themes; the dashboard's pages also send
`script-src 'self' https://static.cloudflareinsights.com; worker-src 'self' blob:`, so only its own files and Cloudflare's visitor counter run there, 2026-12-25), and a `Permissions-Policy` that turns off camera,
location, payment and USB, and the microphone except on `dashboard.*` (voice messages in the chats, `$coco_microphone` in `coco-http.conf`, 2026-12-26).

## 7. Checks in CI (path-filtered, not every job on every pull request)

CI (`.github/workflows/ci.yml`) runs `govulncheck` on the Go services and `npm audit` (high and above,
shipped packages) on the dashboard, the store and the intro site, each only when its part changed
(path filters; a workflow change runs every job). Only commits from a merged pull
request are deployed (`.github/workflows/deploy.yml`).

## 8. Platform admin panel (`internal/platformadmin`)

CoCo's own admins sign in apart from every store: `platform_admins` (email, bcrypt hash), the password is set with a 6-digit email code (5 tries), sessions (12 hours) sit in an `HttpOnly`, `SameSite=Strict`, `Secure` cookie limited to `/api/v1/platform`, and a password change ends older sessions. A missing admin costs the same bcrypt work as a wrong password.

## 9. Threat model (STRIDE, short)

Assets: each store's orders, customers and amounts; sign-in and device keys; saved third-party
secrets (Meta, carrier, domain, webhook); the platform admin panel; subscription state.
Trust boundaries: browser/store visitor -> nginx -> API; store key and AI token holders -> API;
Meta, carriers and EasyKash webhooks -> API; API/worker -> PostgreSQL, Redis, R2 and vendors;
the single server itself (API, worker, PostgreSQL, Redis, nginx and Postfix share it, so a server
compromise is a platform compromise; Cloudflare's proxy stands in front of the site, the dashboard and the stores; merchants' own domains reach the server directly).

| Threat | Main answers in the code |
| --- | --- |
| Spoofing | Mobile + bcrypt password, sign-in guard (10 wrong in 15 minutes per account and address), code sign-up/reset, manager TOTP for protected actions, platform panel apart with its own code-set password, signed webhooks (Meta, EasyKash, carrier secret), store/AI/device keys hashed at rest |
| Tampering | Order engine as the only writer of status and amounts, ledger append-only, idempotency keys, composite tenant references, CHECK constraints, sealed secrets bound to store and purpose, public-address-only fetching (`webhooks.PublicTransport`) |
| Repudiation | Audit coverage below; request ids in logs; order history and ledger lines carry the actor where the engine records it |
| Information disclosure | Forced row security per store, permissions per route, live events filtered by permission, masked secrets on read, no customer details on the pay page, security headers, `X-Coco-Client` on cookie writes |
| Denial of service | nginx and Redis rate limits, `BusyGuard` 503 with `Retry-After`, per-store fair-share caps on heavy routes, bounded bodies, webhook body cap and worker-side processing, stream caps per user and server |
| Elevation of privilege | Owner-only groups, permission list with unlisted routes owner-only, manager approval that a stolen member session cannot skip, subscription lock, platform admins listed by email in the environment |

Known limits, stated plainly: one server is a single point of failure; card data never touches
the platform (EasyKash hosts payment); personal-data ledgers (`phone_outcomes`, `phone_blocks`)
have no retention bound yet.

## 10. Audit coverage (what is actually recorded)

- `manager_auth_audit`: every manager code attempt and link/unlink, in the same transaction,
  never the code or secret.
- `platform_actions`: platform actions on a store (paid, activated, stopped, blocked, unblocked,
  status changes, refunded, deleted) with who did it (platform email, EasyKash or system).
- `order_history` and `order_money_ledger`: every engine step and amount movement of an order.
- `team_activity`: order actions by team members (feeds the performance report); it is not a
  general audit log of settings, catalog or team changes.
- `webhook_deliveries`, `whatsapp_outbox`, `meta_inbound` (7 days) and `tracking_events`: delivery
  and sending records with errors.
- Not recorded as audit: ordinary dashboard reads, most settings/catalog edits (only the live
  area event, which is not kept as an audit trail), and platform panel reads.
