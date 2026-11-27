# 06. Quality Engineering, Testing & Verification Standards

---

## 1. Quality Gates (Mandatory Before Production)

Every feature or engineering change must pass 6 automated gates:
1. **Gate 1: Static Type-Checking:** Zero TypeScript errors (`tsc -b` must exit with code 0).
2. **Gate 2: Code Linting & Formatting:** Zero fatal linter violations.
3. **Gate 3: Build Verification:** Production bundle compiles cleanly without warnings.
4. **Gate 4: Architectural Integrity:** No cross-tenant data leaks, no floating-point financial math, no undocumented external dependencies.
5. **Gate 5: Automated Testing:** Unit tests for calculations, state machines, and API handlers.
6. **Gate 6: Documentation:** `docs/07_CURRENT_STATE.md` and `CLAUDE.md` match the code.

---

## 2. Load & Concurrency Benchmark Standards

| Target Capability | Benchmark Standard | Test Tool |
| :--- | :--- | :--- |
| **Inventory Concurrency** | 10,000 simultaneous checkouts on 10 stock items. Must result in exactly 10 successes and 9,990 failures with ZERO overselling. | k6 / Go Bench |
| **Edge Storefront Reads** | 50,000 requests/sec with P95 latency ≤ 30ms. | k6 distributed |
| **Real-Time Connections** | 100,000 concurrent SSE subscribers per node without memory leaks. | Centrifugo benchmark |

---

## 3. Current verification (checked 2026-11-27)

- API: `go vet ./...` and `go test -count=1 -p 1 ./...` in `services/api`, with `TEST_DATABASE_URL` pointing at the local PostgreSQL (`bash tools/testdb.sh start`, use 127.0.0.1:5433). Tests that need the database are skipped without it. They cover the order engine against the 38-order parity fixture (`testdata/orders.json`, regenerated with `node scripts/export-order-fixtures.mjs` in `apps/admin-dashboard` when the sample orders or the engine change), stock, wallet transfers, refunds, bulk steps, returns, WhatsApp confirmation, manager approval, store keys and the storefront.
- Koko Done: `go build`, `go vet` and its tests in `services/koko-done`.
- Dashboard: `npx tsc --noEmit -p tsconfig.app.json` in `apps/admin-dashboard`, and `npm run build` for larger changes. No frontend unit tests.
- Store: `npx tsc --noEmit` and `npm run build` in `apps/storefront`.
- koko Pay: `flutter analyze` and `flutter test` in `apps/koko-pay` (Flutter is not installed on this machine now).
- GitHub Actions (`.github/workflows/ci.yml`) run the API checks on real PostgreSQL 18 and Redis 8, Koko Done build and vet, and the dashboard typecheck and build on every pull request.
- No linter is set up and no load tests have been run yet (section 2 lists targets). Visual checks are done by the owner.
