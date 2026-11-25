CREATE TABLE IF NOT EXISTS incoming_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    channel TEXT NOT NULL,
    amount_piasters BIGINT NOT NULL,
    reference TEXT NOT NULL,
    sender TEXT NOT NULL DEFAULT '',
    received_at TIMESTAMPTZ NOT NULL,
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    UNIQUE (tenant_id, channel, reference)
);

ALTER TABLE incoming_transfers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_incoming_transfers ON incoming_transfers;
CREATE POLICY tenant_isolation_incoming_transfers ON incoming_transfers
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
