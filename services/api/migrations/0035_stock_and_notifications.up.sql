-- Stock movement log and the notifications center (owner, 2026-11-29).

-- Every change of a variant's stock: orders taking or giving back pieces, returns arriving, and the
-- merchant's own edits. change is signed; stock_after is the stock right after the change.
CREATE TABLE IF NOT EXISTS stock_movements (
    id BIGSERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    product_id UUID,
    variant_id UUID,
    product_name TEXT NOT NULL,
    variant_name TEXT NOT NULL DEFAULT '',
    change INT NOT NULL,
    stock_after INT NOT NULL,
    -- order: an order took the pieces; release: an order gave them back (cancelled, edited);
    -- return: returned pieces arrived; edit: the merchant changed the stock; initial: a new product.
    reason TEXT NOT NULL CHECK (reason IN ('order', 'release', 'return', 'edit', 'initial')),
    reference TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS stock_movements_by_product ON stock_movements (tenant_id, product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS stock_movements_by_time ON stock_movements (tenant_id, created_at DESC);
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_stock_movements ON stock_movements;
CREATE POLICY tenant_isolation_stock_movements ON stock_movements
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- What the bell shows: low and finished stock, new store orders. link opens the record.
CREATE TABLE IF NOT EXISTS notifications (
    id BIGSERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    link TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS notifications_by_time ON notifications (tenant_id, created_at DESC);
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_notifications ON notifications;
CREATE POLICY tenant_isolation_notifications ON notifications
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
