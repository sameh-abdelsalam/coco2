# Architecture decisions

Short records of the big decisions already taken: what was decided, why, and what it costs. The first
six (backend in Go, dashboard stack, storefronts, ledger, stock, WhatsApp) are in
`../01_ARCHITECTURE.md` section 2 (ADR-001 to ADR-006); the ones below continue the numbering. A new
decision gets the next number and a file here.

- [ADR-007 Modular monolith](007-modular-monolith.md)
- [ADR-008 One order engine on the server](008-order-engine.md)
- [ADR-009 Money in integer piasters](009-money-in-piasters.md)
- [ADR-010 Deploy only through merged pull requests](010-deploy-by-merged-pr.md)
- [ADR-011 Live events through a Redis stream per store](011-live-events.md)
- [ADR-012 Storefront cache keyed by the store change version](012-storefront-cache.md)
- [ADR-013 Tenant isolation by forced row-level security](013-tenant-isolation-rls.md)
- [ADR-014 Worker queues in PostgreSQL, one runner per job](014-worker-queue-exclusive-jobs.md)
