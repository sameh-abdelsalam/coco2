-- Checkouts the store refused (a blocked number, or an address far past its limit), so the merchant
-- can see and save a real sale (owner 2026-12-25). One row a day for a phone, kept 30 days.
CREATE TABLE IF NOT EXISTS refused_checkouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    phone TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    products TEXT NOT NULL,
    value_piasters BIGINT NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('blocked', 'busy')),
    tries INT NOT NULL DEFAULT 1,
    last_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, day, phone)
);
CREATE INDEX IF NOT EXISTS idx_refused_checkouts_last ON refused_checkouts (tenant_id, last_at DESC);
ALTER TABLE refused_checkouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE refused_checkouts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_refused_checkouts ON refused_checkouts;
CREATE POLICY tenant_isolation_refused_checkouts ON refused_checkouts
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
