-- Yearly subscription paid to CoCo through EasyKash (owner 2026-12-07: 10,000 EGP a year, fees on
-- CoCo). A store is subscribed while paid_until is in the future; each paid year adds one year from
-- the later of today and the current end.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS paid_until TIMESTAMPTZ;

-- One row per payment attempt. EasyKash's callback names it by customerReference
-- "<tenant id>.<payment id>", so the row is found under tenant row security.
CREATE TABLE IF NOT EXISTS subscription_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
    easykash_ref TEXT NOT NULL DEFAULT '',
    method TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_tenant ON subscription_payments (tenant_id, created_at DESC);
ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_payments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_subscription_payments ON subscription_payments;
CREATE POLICY tenant_isolation_subscription_payments ON subscription_payments
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
