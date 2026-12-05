-- Customer lists pushed to the store's Meta ad account (plan A6): buyers who received an order (with
-- a 1% Egypt lookalike), customers who refuse orders (to exclude), cart leavers of the last 30 days.
-- Phones leave the server only as SHA-256 hashes. CoCo never creates or edits ads (owner 2026-12-05).
CREATE TABLE IF NOT EXISTS meta_audiences (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('buyers', 'refusers', 'carts')),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    audience_id TEXT NOT NULL DEFAULT '',
    lookalike_id TEXT NOT NULL DEFAULT '',
    people INTEGER NOT NULL DEFAULT 0,
    synced_at TIMESTAMPTZ,
    error TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (tenant_id, kind)
);
ALTER TABLE meta_audiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE meta_audiences FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_meta_audiences ON meta_audiences;
CREATE POLICY tenant_isolation_meta_audiences ON meta_audiences
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
