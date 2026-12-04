# Load test results

## 2026-12-04: run on main after the reports work

Load test run 47251774150 (same data and machine as below): green, the full-scan check passed. Still
slow, not fixed: the orders tab counters and orders search on a big store under load.

## 2026-12-03: on GitHub, before and after the fixes of quality P01

Run by `.github/workflows/loadtest.yml` (Actions, Load test, Run workflow) on a GitHub machine with
4 CPUs and 16 GB, where PostgreSQL, Redis, the API, the worker and the load tool share the CPUs, so
the numbers are lower than a real server. Data: 1,000 stores, 5 big ones with 200,000 orders,
40,000 customers and 10,000 products each, 995 small ones with 300 orders and 60 products (about
1.3 million orders, 260,000 customers, 110,000 products). Runs 47005441887 (before) and 47006840269
(after); the full files are in each run's "load-test" files for 14 days.

| Measure | Before | After |
| --- | --- | --- |
| Customers page of a big store, alone | 7,031 ms | 31 ms |
| Orders first page of a big store, alone | 225 ms | 149 ms |
| Dashboard and store together, 100 in flight: requests in 60 s | 659 (16 cart timeouts) | 2,331 (no error) |
| Same, middle answer time | 9,892 ms | 2,626 ms |
| Store visitors only, 100 in flight | 717 a second | 942 a second |

Causes found and fixed:
- Row-level security lets PostgreSQL use an index only for comparisons it knows leak nothing;
  `regexp_replace()` and `->>` are not such. Every comparison on a phone's digits and the worker's
  "anything to do" check read the whole store. Migration 0054 keeps `customer_phone_digits`,
  `customer_alt_phone_digits`, `phone_digits`, `alt_phone_digits` and `sweep_due` as stored
  columns with indexes; the queries and `customer_rating()` compare them with `=`.
- The database pool was pgx's default (one connection per CPU, at least 4), so a few slow requests
  held every connection. Now 4 per CPU, at least 10 (`internal/db.PoolSize`), and
  `deploy/server-setup.sh` sizes PostgreSQL from the machine's CPUs and memory.

Still slow on a big store under load (next work, not fixed yet):
- The orders tab counters count all 200,000 orders on every list request (736 ms on average under
  load, the largest total database time).
- Orders search (`lower(...) LIKE`) cannot use its trigram indexes under row-level security for the
  same reason as above (about 800 ms under load).
- Reports read every matching row: best sellers joins all order lines of the month (850 ms), the
  collections summary reads all of the store's collections (735 ms). These are the two full scans
  that still fail the run's check.

## 2026-11-30: the first load test

The first load test of koko. The owner approved it and stopped it part way, then asked for what was
found to be written down. It ran on a spare server that does not serve koko, against a throwaway
copy of koko, and was removed afterwards (see "Server"). The tools are in `tools/loadtest/` and
`services/api/cmd/loadtest`. The plan this belongs to: `plans/handoffs/PLAN_server_calculations_2026-11-30.md`
(phase 0).

### Setup

- Machine: 4 CPUs, 8 GB RAM, Ubuntu 24.04. The API, the worker, PostgreSQL 16, Redis and the load
  tool all ran on it, so the load tool took part of the CPU and the numbers are on the low side.
- koko: `origin/main` at 9299679 (#131), `APP_ENV=production`, the API pool at 50 connections.
  PostgreSQL: `shared_buffers` 2 GB, 300 connections, `pg_stat_statements`. The app connected as a
  role without superuser, so row security was on, as in production.
- Data (`tools/loadtest/seed.sql`, 5.5 minutes to load, 4.6 GB): 1,000 stores. 5 big stores with
  200,000 orders, 40,000 customers and 2,000 products each; 995 small stores with 1,000 orders, 200
  customers and 50 products each. In total 1,995,000 orders, 2,659,665 order lines, 399,000
  customers, 59,750 products, 159,600 return cases, plus money lines, history, collections, damaged
  goods, discounts and notifications.
- Traffic (`cmd/loadtest`): a fixed number of requests in flight at once for 60 seconds. Dashboard
  traffic went half to the 5 big stores and half to small ones. Store traffic went to the 40
  biggest stores, each request from its own visitor address. The worker ran during the tests.

### Results

#### Customer store pages: hold up

No errors at any level. The tool, not the API, was the ceiling at about 1,500 requests a second.

| In flight | Requests/s | p50 | p95 | p99 | New cart (a write) p50 |
| --- | --- | --- | --- | --- | --- |
| 50 | 1,507 | 17 ms | 146 ms | 213 ms | 141 ms |
| 200 | 1,517 | 61 ms | 710 ms | 888 ms | 689 ms |
| 500 | 1,556 | 121 ms | 1,994 ms | 2,462 ms | 1,960 ms |
| 1,000 | 1,499 | 302 ms | 3,879 ms | 4,638 ms | 3,807 ms |

Reading pages (home, product list, one product, search, categories) stayed under 1 s at p99 up to
1,000 in flight. Creating a cart is the slowest step: about 165 a second, and it waits the longest
as the load rises. CPU was about 57% user and 34% system with almost none idle.

#### Merchant dashboard: breaks with big stores

| In flight | Result |
| --- | --- |
| 1 | The orders list of a big store timed out (more than 30 s) 2 times out of 4; the needs action tab timed out. |
| 10 | 18 of 62 requests timed out (orders list, tabs, search, one order, customers). |
| 50 (with store traffic) | 88 of 376 requests timed out; 6 dashboard requests a second in total. |

Small stores answered: the attention counters in 34 to 437 ms, products 27 to 271 ms, returns,
collections and damaged goods under 1.8 s. The reports overview took 1.8 to 4.6 s for one request.

#### What took the database time (pg_stat_statements)

At 50 in flight, in order of total time:

1. The blocked-customer flag of the orders list (`orders/flags.go`): for each listed order it runs
   `customer_rating(...)` for every customer of the store through `EXISTS`, joined on a cleaned
   phone (`regexp_replace`). Mean 12 s, up to 28.6 s. Even on a store with 1,000 customers it took
   0.9 s (trial run). This is the main cause of the timeouts.
2. The duplicate-order flag (`orders/flags.go`): a self join of orders on `regexp_replace` of the
   phone. Mean 1.1 s, up to 3.7 s.
3. The customers list and its counters (`customers/pgstore.go`, `customers/rating.go`): `customer_rating` for every
   customer and a sum of their orders joined on a cleaned phone. 17.8 s per page on a big store; the
   tier counters 0.8 s to 13 s.
4. The worker sweep (`orders/sweep.go`): about 4,000 queries per round for 1,000 stores, 7,000 in
   90 s, most of them for stores with nothing due. With no other traffic the worker alone kept the
   CPU 30 to 40% busy.
5. The orders list count with a search (`lower(...) LIKE` over five columns): 1.7 s mean on a big
   store.
6. Reports (`reports/overview.go` and the money report): the money movements list 4.9 s, money by kind 3.1 s, "shipped today" from the history
   text (`LIKE` on `order_history`) 5.6 s, best sellers 0.7 s, on a big store.
7. Deep pages of a tab (page 1,000 and more) use `OFFSET`: 2.8 s for one request.

#### What breaks first

1. The dashboard of a big store (about 200,000 orders and 40,000 customers): the orders and
   customers screens stop answering even for one merchant, because of items 1 to 3 above.
2. Background work grows with the number of stores, idle or not (item 4).
3. The store's cart writes are the slowest store step under heavy load.

The store pages for visitors are not the first limit.

### Next steps (proposals, nothing changed yet)

- Blocked and duplicate flags: compare a stored normalized phone (an indexed column filled on
  write) instead of `regexp_replace` in the join, and read the rating only for the customers on
  the page, not for every customer of the store.
- Customers list: keep the tier and order totals on the customer row (updated by the order engine
  and the rating function), or rate only the 30 customers on the page; count tiers from that column.
- Worker: pick only stores with due work through indexes across all stores (plan phase 5).
- Reports: daily summaries; "shipped today" from an event kind, not text (AUDIT A64).
- Deep pages: keyset paging (after the last seen row) instead of `OFFSET`.
- Search: trigram indexes already exist for orders; check that the count with a search uses them.
- Run the test again after each fix on the same data, with the load tool on a separate machine.

### Server

The test ran on the spare server of the owner's other project (owner's approval, 2026-11-30;
that project was not live). koko used its own PostgreSQL cluster on another port, its own Redis,
and files only in `/opt/koko-loadtest`, all bound to 127.0.0.1. Afterwards the cluster, the Redis
instance, the transient services and the folder were removed. The server was compared with a record
taken before the test: the same database clusters, listening ports, running services, empty `/opt`
and `/srv`, and 13 GB used on disk. The only difference was `systemd-udevd`, a system service that
starts by itself; nothing of koko is left.

## 2026-12-03, strict run (PR #33)

2000 stores, 5 big ones with 300,000 orders and 20,000 products each, 300 requests in flight, on
one GitHub machine (4 cores). Runs 47019698288 (before) and 47021273978 (after).

| Measure | Before | After |
| --- | --- | --- |
| Orders first page, big store, alone | 290 ms | 19 ms |
| Orders search by phone, alone | 850 ms | 161 ms |
| Orders this month, alone | 286 ms | 18 ms |
| Dashboard and store together, requests in 60 s | 1,743 (54 timeouts) | 4,575 (0 errors) |
| Store visitors only, requests per second | 527 | 1,843 |
| Store new cart, p50 under store load | 3,612 ms | 1,048 ms |

What changed: tab counters kept by a trigger (`order_tab_counts`, migration 0055) and the list
total read from them; one stored search column; carts price only their own products; the variants
of one product use their own query plan; report and collections indexes.

Still to watch: reports overview about 0.6 s on a big store (it sums a month); the daily customer
tier pass takes about 30 s for a store of 300,000 orders (worker, in the background); a deep page
of a big tab about 0.25 s (offset); the return cases counters read the whole store's cases.
