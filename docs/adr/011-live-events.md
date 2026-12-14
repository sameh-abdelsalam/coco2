# ADR-011: Live events through a Redis stream per store

- **Status:** in force (owner, 2026-12-10: every change reaches open pages without a reload).
- **Context:** dashboard pages used to poll or reload to see another member's or the worker's
  change; polling every page is wasteful and still late.
- **Decision:** a change is announced inside its transaction (`events.Notify`), by
  `events.AnnounceWrites` for dashboard writes (`<area>.changed`), or by `events.Publish` outside
  a transaction. After commit it is appended to the store's Redis stream `ev:{tid}` (about 2000
  entries, 24-hour TTL) and published to the API servers holding that store's dashboards, which
  stream it over SSE (`GET /api/v1/events`) filtered by the member's permissions. Reconnects
  replay from `Last-Event-ID`; a gap the stream no longer holds answers `reset` and the page
  reads again. Pages follow areas (`lib/live-areas.ts`, `lib/last-seen.ts`) and never poll for
  what an event tells.
- **Consequences:** only committed changes are announced; Redis down delays live updates but
  loses no data (pages read again on reset). Every new write path must announce its area, and
  every area needs a listener and a permission, or screens go stale silently.
