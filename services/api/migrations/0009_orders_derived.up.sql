-- Fields the dashboard derives from each order (shown status, payment status, why it needs the
-- merchant). They are written by the API in the same transaction as every change to the order,
-- so lists, tabs and counters filter and count in SQL instead of loading every order.
ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS status_view TEXT NOT NULL DEFAULT 'new',
    ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid',
    ADD COLUMN IF NOT EXISTS paid_amount_piasters BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS needs_action_reason TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS waits_for_transfer BOOLEAN NOT NULL DEFAULT false,
    -- The customer's record when the order was placed, shown in the customer accordion.
    ADD COLUMN IF NOT EXISTS customer_delivered_orders INT,
    ADD COLUMN IF NOT EXISTS customer_refused_orders INT,
    ADD COLUMN IF NOT EXISTS customer_open_orders INT;

-- Keeps the products of an order in the order they were added.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS position INT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_orders_tenant_created ON orders(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_tenant_view ON orders(tenant_id, status_view);
CREATE INDEX IF NOT EXISTS idx_orders_tenant_needs_action ON orders(tenant_id) WHERE needs_action_reason <> '';
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
