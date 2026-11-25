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

## 3. Current verification

- There are no automated tests yet.
- Every change is checked with `npx tsc --noEmit -p tsconfig.app.json` in `apps/admin-dashboard`; larger changes also with `npm run build`.
- Visual checks are done by the user in the running dashboard.
