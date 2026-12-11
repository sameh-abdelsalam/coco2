-- The platform's log of what happened to a store (owner 2026-12-11): stops, ends, plans turned on,
-- blocks and unblocks from the platform panel, and paid subscriptions. A platform table, no tenant
-- rows security; it keeps no link to the store, so the log outlives a deleted store.
CREATE TABLE IF NOT EXISTS platform_actions (
    id         BIGSERIAL PRIMARY KEY,
    tenant_id  UUID NOT NULL,
    action     TEXT NOT NULL,
    detail     TEXT NOT NULL DEFAULT '',
    by_who     TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_platform_actions_tenant ON platform_actions (tenant_id, created_at DESC);
