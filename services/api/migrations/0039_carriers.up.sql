-- Shipping company integrations (plan PLAN_platform_fixes_2026-11-29 step 16, spec
-- REF_shipping_integrations_2026-11-29.md section 1). Each merchant connects a company with their
-- own account; the credentials are kept sealed (AES-256-GCM, bound to the store, company and
-- environment) and never leave the server.

CREATE TABLE IF NOT EXISTS merchant_carrier_credentials (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    carrier TEXT NOT NULL,
    environment TEXT NOT NULL CHECK (environment IN ('test', 'prod')),
    encrypted_blob BYTEA NOT NULL,
    key_version INT NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'reconnect_required')),
    last_health_check_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, carrier, environment)
);
ALTER TABLE merchant_carrier_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE merchant_carrier_credentials FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_merchant_carrier_credentials ON merchant_carrier_credentials;
CREATE POLICY tenant_isolation_merchant_carrier_credentials ON merchant_carrier_credentials
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- One shipment created at a company for an order: its tracking number, canonical status, the
-- company's raw answer (for disputes), the label and the status history.
CREATE TABLE IF NOT EXISTS carrier_shipments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL,
    carrier TEXT NOT NULL,
    tracking_number TEXT NOT NULL,
    status TEXT NOT NULL,
    raw JSONB,
    cod_piasters BIGINT NOT NULL DEFAULT 0,
    cost_piasters BIGINT,
    label BYTEA,
    label_format TEXT,
    attempts INT NOT NULL DEFAULT 0,
    exception_reason TEXT,
    events JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, carrier, tracking_number)
);
CREATE INDEX IF NOT EXISTS carrier_shipments_open ON carrier_shipments (tenant_id, status)
    WHERE status NOT IN ('delivered', 'returned', 'cancelled', 'lost_or_damaged');
ALTER TABLE carrier_shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE carrier_shipments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_carrier_shipments ON carrier_shipments;
CREATE POLICY tenant_isolation_carrier_shipments ON carrier_shipments
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Cash on delivery per shipment: expected at creation, collected from the company's delivered
-- event, remitted only from the company's report or the merchant's CSV import. An order is never
-- marked paid on "delivered" alone.
CREATE TABLE IF NOT EXISTS cod_receivables (
    shipment_id UUID PRIMARY KEY REFERENCES carrier_shipments(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL,
    expected_cod_piasters BIGINT NOT NULL,
    collected_piasters BIGINT,
    collected_at TIMESTAMPTZ,
    remitted_piasters BIGINT,
    remittance_ref TEXT,
    fees_piasters BIGINT,
    status TEXT NOT NULL DEFAULT 'expected' CHECK (status IN ('expected', 'collected', 'remitted', 'discrepancy'))
);
ALTER TABLE cod_receivables ENABLE ROW LEVEL SECURITY;
ALTER TABLE cod_receivables FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_cod_receivables ON cod_receivables;
CREATE POLICY tenant_isolation_cod_receivables ON cod_receivables
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
