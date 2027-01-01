-- Back, as they were at 0140 (empty).
CREATE TABLE IF NOT EXISTS pay_devices (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL DEFAULT '',
    secret_hash  BYTEA NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ,
    number       TEXT NOT NULL DEFAULT '',
    setup        JSONB NOT NULL DEFAULT '{}'::jsonb,
    health       JSONB NOT NULL DEFAULT '{}'::jsonb,
    health_at    TIMESTAMPTZ,
    setup_at     TIMESTAMPTZ,
    CONSTRAINT fk_pay_devices_user_id_tenant FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pay_devices_tenant ON pay_devices (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pay_devices_user ON pay_devices (tenant_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pay_devices_number ON pay_devices (tenant_id, number) WHERE number <> '';
ALTER TABLE pay_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE pay_devices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_pay_devices ON pay_devices;
CREATE POLICY tenant_isolation_pay_devices ON pay_devices
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DROP TRIGGER IF EXISTS number_pay_devices ON pay_devices;
CREATE TRIGGER number_pay_devices BEFORE INSERT ON pay_devices FOR EACH ROW EXECUTE FUNCTION assign_number('DV', '101');

CREATE TABLE IF NOT EXISTS incoming_transfers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    channel         TEXT NOT NULL,
    amount_piasters BIGINT NOT NULL,
    reference       TEXT NOT NULL,
    sender          TEXT NOT NULL DEFAULT '',
    received_at     TIMESTAMPTZ NOT NULL,
    order_id        UUID REFERENCES orders(id) ON DELETE SET NULL,
    sender_phone    TEXT NOT NULL DEFAULT '',
    number          TEXT NOT NULL DEFAULT '',
    suspect         BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (tenant_id, channel, reference),
    CONSTRAINT fk_incoming_transfers_order_id_tenant FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE SET NULL (order_id)
);
CREATE INDEX IF NOT EXISTS idx_incoming_sender_phone ON incoming_transfers (tenant_id, sender_phone) WHERE order_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_incoming_tenant_received ON incoming_transfers (tenant_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_incoming_transfers_order ON incoming_transfers (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS incoming_unused ON incoming_transfers (tenant_id) WHERE order_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_incoming_transfers_number ON incoming_transfers (tenant_id, number) WHERE number <> '';
ALTER TABLE incoming_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE incoming_transfers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_incoming_transfers ON incoming_transfers;
CREATE POLICY tenant_isolation_incoming_transfers ON incoming_transfers
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
