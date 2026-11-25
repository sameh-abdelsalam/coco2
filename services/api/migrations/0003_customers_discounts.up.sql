CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    alt_phone TEXT NOT NULL DEFAULT '',
    has_whatsapp BOOLEAN NOT NULL DEFAULT true,
    governorate TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    delivered_orders INT NOT NULL DEFAULT 0,
    refused_orders INT NOT NULL DEFAULT 0,
    returned_orders INT NOT NULL DEFAULT 0,
    open_orders INT NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, phone)
);

CREATE TABLE IF NOT EXISTS discounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('percent', 'fixed')),
    value BIGINT NOT NULL,
    min_subtotal_piasters BIGINT,
    max_uses INT,
    used INT NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true,
    starts_at DATE,
    ends_at DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_customers ON customers;
CREATE POLICY tenant_isolation_customers ON customers
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE discounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_discounts ON discounts;
CREATE POLICY tenant_isolation_discounts ON discounts
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
