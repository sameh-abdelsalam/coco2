-- CoCo Pay phones (the payment confirmation app). A phone signs in once with the dashboard account
-- and gets its own device key, which does not expire like the 24-hour sign-in token, so the app keeps
-- running for good. Only the SHA-256 of the key's secret is stored; the owner can revoke a phone.
CREATE TABLE IF NOT EXISTS pay_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    secret_hash BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pay_devices_tenant ON pay_devices(tenant_id, created_at DESC);

ALTER TABLE pay_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE pay_devices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_pay_devices ON pay_devices;
CREATE POLICY tenant_isolation_pay_devices ON pay_devices
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
