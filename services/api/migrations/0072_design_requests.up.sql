-- «تصميم متجرك» (owner 2026-12-07): a subscribed store asks the platform team to design its store
-- like one it likes; the team answers from the platform admin panel.

CREATE TABLE IF NOT EXISTS design_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    link TEXT NOT NULL,
    images TEXT[] NOT NULL DEFAULT '{}',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'done', 'rejected')),
    reply TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_design_requests_tenant ON design_requests (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_design_requests_created ON design_requests (created_at DESC);
ALTER TABLE design_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_design_requests ON design_requests;
CREATE POLICY tenant_isolation_design_requests ON design_requests
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DROP POLICY IF EXISTS platform_read_design_requests ON design_requests;
CREATE POLICY platform_read_design_requests ON design_requests FOR SELECT
    USING (current_setting('app.platform_read', true) = 'on');

-- EasyKash is asked about a payment at most once a minute, whoever opens the page (billing.Pending).
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS checked_at TIMESTAMPTZ;
