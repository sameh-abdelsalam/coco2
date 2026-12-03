# ADR-007: Modular monolith

- **Status:** in force (since 2026-11-24, scale principle in `../01_ARCHITECTURE.md`).
- **Decision:** the backend is one Go module (`services/api`) built into two programs, `koko-api`
  (HTTP) and `koko-worker` (timers, outboxes, matching), plus the separate WhatsApp service
  `koko-done`. Each business area is its own package under `services/api/internal/` (orders, catalog,
  customers, carriers, webhooks...) and talks to the others through small interfaces.
- **Why:** one team, one server today. One build and one deploy are simple and fast, while clear
  package boundaries and stateless programs keep the way open to more servers or to moving one busy
  area out later without a rewrite.
- **Cost:** a bad release of one area restarts the whole API; areas share one database, so a heavy
  query in one can slow the others (watched by indexes and load tests, `../PERFORMANCE_LOAD_TEST.md`).
