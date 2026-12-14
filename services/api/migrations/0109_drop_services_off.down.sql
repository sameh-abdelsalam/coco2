ALTER TABLE tenants DROP COLUMN IF EXISTS period_kind;
-- Back: the table of services the platform turned off for one store.
CREATE TABLE IF NOT EXISTS store_services_off (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    service   TEXT NOT NULL CHECK (service IN ('whatsapp', 'payments', 'ai', 'shipping')),
    off_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, service)
);
