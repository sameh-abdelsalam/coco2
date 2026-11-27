-- Team management (owner, 2026-11-26). Each team member has a list of permissions (auth.Permissions);
-- the owner may do everything. Members that existed before keep what they could do (everything
-- except the store settings). team_activity records who did what to which order, for the team's
-- performance page; it starts now (older actions were not attributed).
ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions TEXT[] NOT NULL DEFAULT '{}';

DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        UPDATE users SET permissions = ARRAY['orders.view', 'orders.edit', 'orders.confirm', 'orders.fulfil', 'money.transfers',
            'money.collections', 'returns.view', 'returns.manage', 'catalog.view', 'catalog.manage', 'customers.view',
            'customers.manage', 'discounts.manage', 'carts.view']
        WHERE role = 'employee' AND permissions = '{}';
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;

CREATE TABLE IF NOT EXISTS team_activity (
    id BIGSERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    order_id UUID,
    at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_team_activity_user ON team_activity(tenant_id, user_id, at DESC);

ALTER TABLE team_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_activity FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_team_activity ON team_activity;
CREATE POLICY tenant_isolation_team_activity ON team_activity
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
