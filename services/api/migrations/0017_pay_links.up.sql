-- The customer's payment page for an order that waits for a wallet transfer (owner, 2026-11-26).
-- The token is long and random, so no other order's page can be guessed; it starts with the store
-- id (encoded) because every table is behind tenant row security.
CREATE TABLE IF NOT EXISTS pay_links (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    token TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, order_id),
    UNIQUE (tenant_id, token)
);

ALTER TABLE pay_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE pay_links FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_pay_links ON pay_links;
CREATE POLICY tenant_isolation_pay_links ON pay_links
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
