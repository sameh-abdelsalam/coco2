# Load test results (2026-11-30)

The first load test of koko. The owner approved it and stopped it part way, then asked for what was
found to be written down. It ran on a spare server that does not serve koko, against a throwaway
copy of koko, and was removed afterwards (see "Server"). The tools are in `tools/loadtest/` and
`services/api/cmd/loadtest`. The plan this belongs to: `plans/handoffs/PLAN_server_calculations_2026-11-30.md`
(phase 0).

## Setup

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

## Results

### Customer store pages: hold up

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

### Merchant dashboard: breaks with big stores

| In flight | Result |
| --- | --- |
| 1 | The orders list of a big store timed out (more than 30 s) 2 times out of 4; the needs action tab timed out. |
| 10 | 18 of 62 requests timed out (orders list, tabs, search, one order, customers). |
| 50 (with store traffic) | 88 of 376 requests timed out; 6 dashboard requests a second in total. |

Small stores answered: the attention counters in 34 to 437 ms, products 27 to 271 ms, returns,
collections and damaged goods under 1.8 s. The reports overview took 1.8 to 4.6 s for one request.

### What took the database time (pg_stat_statements)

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

### What breaks first

1. The dashboard of a big store (about 200,000 orders and 40,000 customers): the orders and
   customers screens stop answering even for one merchant, because of items 1 to 3 above.
2. Background work grows with the number of stores, idle or not (item 4).
3. The store's cart writes are the slowest store step under heavy load.

The store pages for visitors are not the first limit.

## Next steps (proposals, nothing changed yet)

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

## Server

The test ran on the spare server of the owner's other project (owner's approval, 2026-11-30;
that project was not live). koko used its own PostgreSQL cluster on another port, its own Redis,
and files only in `/opt/koko-loadtest`, all bound to 127.0.0.1. Afterwards the cluster, the Redis
instance, the transient services and the folder were removed. The server was compared with a record
taken before the test: the same database clusters, listening ports, running services, empty `/opt`
and `/srv`, and 13 GB used on disk. The only difference was `systemd-udevd`, a system service that
starts by itself; nothing of koko is left.
