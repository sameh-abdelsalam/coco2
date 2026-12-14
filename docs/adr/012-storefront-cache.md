# ADR-012: Storefront cache keyed by the store change version

- **Status:** in force (live cache, owner, 2026-12-14).
- **Context:** every storefront browse read the store's whole catalog, settings and apps from
  PostgreSQL; a plain time cache either shows stale prices after a merchant edit or reads too
  often.
- **Decision:** each live event grows the store's change counter `sfv:{tid}` in Redis (7-day
  TTL, same slot as its event stream). The API keeps a store's public catalog copy in memory
  while that version is unchanged, at most 1 minute, and at most one re-read per 2 seconds in a
  burst; without a version answer it falls back to a 10-second TTL. Answers carry `no-cache`
  plus an ETag, so browsers revalidate cheaply. Cart pricing and checkout always read fresh
  data; the cache serves browsing only.
- **Consequences:** a merchant edit shows in the store within seconds, and a busy store reads
  the database about once per change instead of once per visitor. The 1-minute cap exists
  because a few changes carry no event (a discount reaching its end time), so staleness is
  bounded, never open-ended.
