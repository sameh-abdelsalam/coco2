-- A shipment being created at a company, kept before the company is called. When its answer is lost
-- (a timeout, a restart) the row stays, so the order is never sent a second time, and billed twice,
-- without the merchant checking the company's panel first.
CREATE TABLE IF NOT EXISTS carrier_ship_attempts (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL,
    carrier TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, order_id)
);
ALTER TABLE carrier_ship_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE carrier_ship_attempts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_carrier_ship_attempts ON carrier_ship_attempts;
CREATE POLICY tenant_isolation_carrier_ship_attempts ON carrier_ship_attempts
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
