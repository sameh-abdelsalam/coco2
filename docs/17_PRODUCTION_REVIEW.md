# 17. Production review and stress test (2026-12-09)

Branch `claude/review-production-5078f6`. Everything ran on the server only: a separate PostgreSQL 18
cluster `load` on port 5440 (database `coco_load`, stopped after the run), the API of this branch
on 127.0.0.1:8095 from `/opt/coco-loadtest` (Redis database 9), built there with Go 1.27.4 kept in
`/opt/coco-loadtest/go`. The live database was only read.

## What was tested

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

- Dashboard under 200 at once on stores of 400,000 orders: p50 2.4 s. The pool waits behind the
  heavy reports (profit 13.7 s, overview 7 s p50, insights, ad sources) and the orders search
  (`search_text LIKE`, no index possible under row security, 0055). The same as the load test of
  2026-12-08 at this size; next step when real stores grow: keep report totals per day in a table
  (one row per store and day) instead of summing orders on each call.
- Checkout p95 14 s in the mixed run (the store phase alone was 1.4 s on 2026-12-08): it waits for
  the same pool. Same next step.
- `store: home` 404 in the load tool: the route had moved to `/storefront/page?name=home`; the tool now calls it.
- `order: send confirmation` 422 in the load tool: no WhatsApp number on test stores; expected.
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
