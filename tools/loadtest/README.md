# Load test tools

For a throwaway copy of koko only (owner, 2026-11-30). Never run these against the live platform
or a database with real stores: `seed.sql` writes fake stores and `cmd/loadtest` signs owner tokens
with the test server's `APP_SECRET`. Results and the method: `docs/PERFORMANCE_LOAD_TEST.md`.

- `seed.sql`: fills an empty, migrated database with fake stores, customers, products, orders and
  their items, money lines, history, return cases, collections, damaged goods, discounts and
  notifications. Sizes are psql variables (`stores`, `big`, `big_orders`, `small_orders`).
- `reset.sh`: empties the test database and starts the API again so it applies the migrations.
- `services/api/cmd/loadtest`: sends requests to the dashboard and store endpoints at a chosen
  concurrency and prints count, errors, requests a second and p50/p95/p99 per endpoint.

Run on the test machine (PostgreSQL superuser on 127.0.0.1, the API on 127.0.0.1:8095):

```bash
bash reset.sh
sudo -u postgres psql -p 5440 -d koko_load -v stores=1000 -v big=5 -v big_orders=200000 -v small_orders=1000 -f seed.sql
set -a; . ./env; set +a
./koko-loadtest -c 200 -d 60s            # dashboard and store together
./koko-loadtest -c 200 -d 60s -mix store # store visitors only
```
