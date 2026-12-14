# 05. Security

> How CoCo Orders protects accounts, stores' data and secrets, as the code does it today (checked against
> the code 2026-12-07). Server setup details: `10_SERVER_ACCESS.md`. Settings: `09_ENVIRONMENT.md`.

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
- A carrier push older than the last recorded event of its shipment never moves the order back (`carriers/hooks.go`).
- A password change or reset records `users.password_changed_at` (migration 0053); every token
  issued before it is refused with 401 on admin routes, `/auth/me` and `/auth/refresh`; if that check itself fails, the token is refused too.
- CoCo Pay phones do not use the sign-in token: each phone gets its own device key (header
  `Authorization: Device <key>`, `internal/paydevices`); a stopped phone gets `401 device_revoked`. A device key of the owner acts with the owner's rights (owner's choice, 2026-12-07).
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

- Sign-up and password reset use a 6-digit email code kept hashed in Redis for 10 minutes, 5 tries; when a wrong try cannot be counted, the request is refused.

## 2. Who may do what

- Roles: the store owner and team members. Each admin route lists the permissions it needs
  (`RequiredPermissions` in `auth/permissions.go`); `RequirePermissions` refuses a member without them.
- Protected actions (refund, reopen, deletes) by a team member need a manager's authenticator code
  in `X-Manager-Code` (`internal/managerauth`, TOTP). The TOTP secret is encrypted (AES-256-GCM), each
  code works once, and every attempt is written to `manager_auth_audit` (never the code itself).
  Once an authenticator is linked, the owner too gives a code to link or unlink one and to add,
  change or remove a team member, so a stolen owner session cannot hand out rights.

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
- Device keys and AI tool keys are stored as hashes only.
- Any address a merchant types is reached through `webhooks.PublicTransport` too: webhook endpoints, asset links, and the Mylerz host (`carriers/mylerz`, 2026-12-13; before it an address could lead to the server's own services). The other carriers have fixed addresses.
- `coco-api` and `coco-worker` run with no Linux capabilities, no new privileges, a read-only system and closed kernel settings (`deploy/server-setup.sh`, 2026-12-13).
- `POST /admin/uploads/fetch` reads pictures through `webhooks.PublicTransport` (public addresses only, checked again on each redirect, ports 80 and 443), and answers only bytes that are a JPEG, PNG or WebP. Old links redirect only to the store's own pages (`oldlinks.Target`, and a check on the column).
- Each webhook endpoint has its own secret, kept encrypted (`webhook_endpoints.secret_sealed`, `webhooks/seal.go` on `platform/seal`, bound to store and endpoint); every delivery is signed with HMAC-SHA256 of it (`webhooks/webhooks.go`). Carrier credentials, domain keys, manager TOTP secrets and Meta tokens use the same `platform/seal`.

## 6. Web headers (nginx `coco-headers.conf`)

`Strict-Transport-Security` (one year, subdomains), `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`,
`Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'` (scripts are not
limited because stores load ad pixels and themes), and a `Permissions-Policy` that turns off camera,
microphone, location, payment and USB.

## 7. Checks that run on every pull request

CI (`.github/workflows/ci.yml`) runs `govulncheck` on the Go services and `npm audit` (high and above,
shipped packages) on the dashboard, the store and the intro site, each only when its part changed
(path filters; a workflow change runs every job). Only commits from a merged pull
request are deployed (`.github/workflows/deploy.yml`).

## 8. Platform admin panel (`internal/platformadmin`)

CoCo's own admins sign in apart from every store: `platform_admins` (email, bcrypt hash), the password is set with a 6-digit email code (5 tries), sessions (12 hours) sit in an `HttpOnly`, `SameSite=Strict`, `Secure` cookie limited to `/api/v1/platform`, and a password change ends older sessions. A missing admin costs the same bcrypt work as a wrong password.
