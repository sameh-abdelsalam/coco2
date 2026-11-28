-- Movements on a store's account with each shipping company (owner, 2026-11-28): shipments taken
-- from a prepaid balance or a deposit, shipments added to what is owed, shipments paid on pickup,
-- top-ups, payments and corrections. The balance and the amount owed in integrations.settings
-- are kept in step with these rows by the server.
CREATE TABLE IF NOT EXISTS carrier_account_entries (
    id BIGSERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    integration_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('charge', 'paid', 'topup', 'payment', 'adjust')),
    amount BIGINT NOT NULL,
    amount_after BIGINT NOT NULL DEFAULT 0,
    channel TEXT NOT NULL DEFAULT '',
    reference TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS carrier_account_entries_by_app
    ON carrier_account_entries (tenant_id, integration_id, created_at DESC);
ALTER TABLE carrier_account_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE carrier_account_entries FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_carrier_account_entries ON carrier_account_entries;
CREATE POLICY tenant_isolation_carrier_account_entries ON carrier_account_entries
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
