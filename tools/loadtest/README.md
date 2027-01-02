# Load test tools

For a throwaway copy of coco only (owner, 2026-11-30). Never run these against the live platform
or a database with real stores: `seed.sql` writes fake stores and `cmd/loadtest` signs owner tokens
with the test server's `APP_SECRET`.

- `seed.sql`: fills an empty, migrated database with fake stores, customers, products, orders and
  their items, money lines, history, return cases, collections, damaged goods, discounts and
  notifications. Sizes are psql variables (`stores`, `big`, `big_orders`, `small_orders`).
- `services/api/cmd/loadtest`: sends requests to the dashboard and store endpoints at a chosen
  concurrency and prints count, errors, requests a second and p50/p95/p99 per endpoint.

Run on the test machine (PostgreSQL superuser on 127.0.0.1, the API on 127.0.0.1:8095):

```bash
sudo -u postgres psql -p 5440 -d coco_load -v stores=1000 -v big=5 -v big_orders=200000 -v small_orders=1000 -f seed.sql
set -a; . ./env; set +a
./coco-loadtest -c 200 -d 60s            # dashboard and store together
./coco-loadtest -c 200 -d 60s -mix store # store visitors only
```

On the real server (owner, 2027-01-02): `on-server.sh` starts the copy, runs each test and removes it; its head says how.

`-life 200:2m,1000:5m` plays people instead of raw requests, `faults.sh` breaks parts of the copy meanwhile and
`watch.sh` records memory; all three are run by `.github/workflows/real-life.yml`.
